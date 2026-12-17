import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, documents, employees, leaveRequests, payments, payrollRuns, products, projects } from "@/db/schema";
import { round2, round3 } from "@/lib/money";
import type { Ctx } from "./core";
import { getProject } from "./projects";
import { vatSummary } from "./sales";
import { pipeline } from "./po-sales";
import { utilizationBoard } from "./resources";
import { unbilledActuals } from "./actuals";

const MONTHS = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];
const SALES_TYPES = ["invoice", "fee_note", "credit_note"] as const;

/** Tableau de bord Facturation. */
export async function factureDashboard(db: DB, ctx: Ctx, year: number, asOf: string) {
  const docs = await db
    .select({ d: documents, customerName: customers.name })
    .from(documents)
    .leftJoin(customers, eq(customers.id, documents.customerId))
    .where(and(eq(documents.orgId, ctx.orgId), eq(documents.status, "validated"), inArray(documents.type, [...SALES_TYPES])));
  const inYear = docs.filter(({ d }) => d.issueDate.startsWith(String(year)));
  const sign = (t: string) => (t === "credit_note" ? -1 : 1);
  const revenueHT = round3(inYear.reduce((a, { d }) => a + sign(d.type) * d.totalHT, 0));
  const payables = docs.filter(({ d }) => d.type !== "credit_note");
  const receivables = round3(payables.reduce((a, { d }) => a + Math.max(0, d.netToPay - d.paidAmount), 0));
  const overdue = payables
    .filter(({ d }) => d.dueDate && d.dueDate < asOf && d.netToPay - d.paidAmount > 0.0005)
    .map(({ d, customerName }) => ({ id: d.id, number: d.number, customerName: customerName ?? "—", dueDate: d.dueDate, balance: round3(d.netToPay - d.paidAmount) }));
  const pays = await db.select().from(payments).where(eq(payments.orgId, ctx.orgId));
  const cashIn = round3(pays.filter((p) => p.date.startsWith(String(year))).reduce((a, p) => a + p.amount, 0));
  const monthly = MONTHS.map((label, i) => {
    const m = `${year}-${String(i + 1).padStart(2, "0")}`;
    return {
      label,
      revenue: round3(inYear.filter(({ d }) => d.issueDate.startsWith(m)).reduce((a, { d }) => a + sign(d.type) * d.totalHT, 0)),
      cash: round3(pays.filter((p) => p.date.startsWith(m)).reduce((a, p) => a + p.amount, 0)),
      payroll: 0,
    };
  });
  const byCustomer = new Map<string, { name: string; revenue: number }>();
  for (const { d, customerName } of inYear) {
    const c = byCustomer.get(d.customerId ?? "-") ?? { name: customerName ?? "—", revenue: 0 };
    c.revenue = round3(c.revenue + sign(d.type) * d.totalHT);
    byCustomer.set(d.customerId ?? "-", c);
  }
  const vat = await vatSummary(db, ctx, `${year}-01-01`, `${year}-12-31`);
  const stock = await db.select().from(products).where(and(eq(products.orgId, ctx.orgId), eq(products.trackStock, true)));
  return {
    year,
    revenueHT,
    receivables,
    cashIn,
    overdue,
    overdueTotal: round3(overdue.reduce((a, o) => a + o.balance, 0)),
    monthly,
    topCustomers: [...byCustomer.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    vat,
    stockValue: round3(stock.reduce((a, p) => a + p.stockQty * p.purchasePrice, 0)),
    lowStock: stock.filter((p) => p.stockQty <= p.minStock).map((p) => ({ id: p.id, name: p.name, qty: p.stockQty, min: p.minStock, unit: p.unit })),
  };
}

/** Tableau de bord Paie & RH. */
export async function paieDashboard(db: DB, ctx: Ctx, year: number, asOf: string) {
  const runs = await db.select().from(payrollRuns).where(and(eq(payrollRuns.orgId, ctx.orgId), eq(payrollRuns.year, year)));
  const emps = await db.select().from(employees).where(eq(employees.orgId, ctx.orgId));
  const active = emps.filter((e) => e.active);
  const monthly = MONTHS.map((label, i) => {
    const r = runs.find((x) => x.month === i + 1);
    return { label, gross: r?.totalGross ?? 0, net: r?.totalNet ?? 0, cost: r?.totalEmployerCost ?? 0 };
  });
  const leaves = await db.select().from(leaveRequests).where(eq(leaveRequests.orgId, ctx.orgId));
  const onLeave = leaves.filter((l) => l.status === "approved" && l.startDate <= asOf && l.endDate >= asOf).length;
  const byContract = Object.entries(
    active.reduce<Record<string, number>>((a, e) => ({ ...a, [e.contractType]: (a[e.contractType] ?? 0) + 1 }), {}),
  ).map(([k, v]) => ({ type: k, count: v }));
  return {
    year,
    headcount: active.length,
    byContract,
    totalGross: round3(runs.reduce((a, r) => a + r.totalGross, 0)),
    totalNet: round3(runs.reduce((a, r) => a + r.totalNet, 0)),
    totalCost: round3(runs.reduce((a, r) => a + r.totalEmployerCost, 0)),
    totalIrpp: round3(runs.reduce((a, r) => a + r.totalIrpp + r.totalCss, 0)),
    totalCnss: round3(runs.reduce((a, r) => a + r.totalCnssEmployee + r.totalCnssEmployer, 0)),
    monthly,
    runs: runs.sort((a, b) => b.month - a.month),
    onLeave,
    pendingLeaves: leaves.filter((l) => l.status === "pending").length,
    averageGross: active.length ? round3(active.reduce((a, e) => a + e.baseSalary, 0) / active.length) : 0,
  };
}

/** Tableau de bord Projets (Project Operations). */
export async function projetsDashboard(db: DB, ctx: Ctx, asOf: string) {
  const list = await db.select().from(projects).where(eq(projects.orgId, ctx.orgId));
  const active = list.filter((p) => p.status === "active");
  const kpis = [];
  for (const p of active) {
    const { financials, actuals } = await getProject(db, ctx, p.id);
    kpis.push({
      id: p.id,
      code: p.code,
      name: p.name,
      health: financials.health,
      progressPct: financials.progressPct,
      budgetConsumedPct: financials.budgetConsumedPct,
      marginPct: financials.marginPct,
      grossMargin: financials.grossMargin,
      unbilled: actuals.unbilled,
      billed: actuals.billed,
      cost: actuals.cost,
    });
  }
  const unbilled = await unbilledActuals(db, ctx);
  const util = await utilizationBoard(db, ctx, asOf, 4);
  const avgUtil = util.rows.length
    ? round2(util.rows.reduce((a, r) => a + r.cells.reduce((x, c) => x + c.pct, 0) / r.cells.length, 0) / util.rows.length)
    : 0;
  return {
    activeProjects: active.length,
    totalProjects: list.length,
    kpis,
    pipeline: await pipeline(db, ctx),
    unbilledTotal: round3(unbilled.reduce((a, u) => a + u.a.amount, 0)),
    billedTotal: round3(kpis.reduce((a, k) => a + k.billed, 0)),
    costTotal: round3(kpis.reduce((a, k) => a + k.cost, 0)),
    avgUtilization: avgUtil,
    utilization: util,
  };
}

/** Compatibilité : tableau de bord global (lanceur). */
export async function getDashboard(db: DB, ctx: Ctx, year: number, asOf: string) {
  const f = await factureDashboard(db, ctx, year, asOf);
  const p = await paieDashboard(db, ctx, year, asOf);
  const pr = await projetsDashboard(db, ctx, asOf);
  const monthly = f.monthly.map((m, i) => ({ ...m, payroll: p.monthly[i].cost }));
  return {
    year,
    revenueHT: f.revenueHT,
    vatCollected: f.vat.collected,
    receivables: f.receivables,
    cashIn: f.cashIn,
    overdue: f.overdue,
    overdueTotal: f.overdueTotal,
    monthly,
    payrollCost: p.totalCost,
    payrollNet: p.totalNet,
    topCustomers: f.topCustomers,
    activeProjects: pr.activeProjects,
    projectKpis: pr.kpis,
    unbilledTotal: pr.unbilledTotal,
  };
}
