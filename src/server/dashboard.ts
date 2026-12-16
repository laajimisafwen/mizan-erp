import { and, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, documents, payments, payrollRuns, projects } from "@/db/schema";
import { round3 } from "@/lib/money";
import type { Ctx } from "./core";
import { getProject } from "./projects";

const MONTHS = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];

/** Indicateurs de pilotage (équivalent des tableaux Power BI de Project Operations). */
export async function getDashboard(db: DB, ctx: Ctx, year: number, asOf: string) {
  const docs = await db
    .select({
      id: documents.id,
      type: documents.type,
      status: documents.status,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      totalHT: documents.totalHT,
      totalTTC: documents.totalTTC,
      netToPay: documents.netToPay,
      paidAmount: documents.paidAmount,
      totalVat: documents.totalVat,
      customerId: documents.customerId,
      customerName: customers.name,
    })
    .from(documents)
    .innerJoin(customers, eq(customers.id, documents.customerId))
    .where(and(eq(documents.orgId, ctx.orgId), eq(documents.status, "validated")));

  const inYear = docs.filter((d) => d.issueDate.startsWith(String(year)));
  const sign = (t: string) => (t === "credit_note" ? -1 : 1);
  const revenueHT = round3(inYear.reduce((a, d) => a + sign(d.type) * d.totalHT, 0));
  const vatCollected = round3(inYear.reduce((a, d) => a + sign(d.type) * d.totalVat, 0));

  const invoices = docs.filter((d) => d.type === "invoice");
  const receivables = round3(invoices.reduce((a, d) => a + Math.max(0, d.netToPay - d.paidAmount), 0));
  const overdue = invoices
    .filter((d) => d.dueDate && d.dueDate < asOf && d.netToPay - d.paidAmount > 0.0005)
    .map((d) => ({ ...d, balance: round3(d.netToPay - d.paidAmount) }));

  const pays = await db.select().from(payments).where(eq(payments.orgId, ctx.orgId));
  const cashIn = round3(pays.filter((p) => p.date.startsWith(String(year))).reduce((a, p) => a + p.amount, 0));

  const monthly = MONTHS.map((label, i) => {
    const m = `${year}-${String(i + 1).padStart(2, "0")}`;
    return {
      label,
      revenue: round3(inYear.filter((d) => d.issueDate.startsWith(m)).reduce((a, d) => a + sign(d.type) * d.totalHT, 0)),
      cash: round3(pays.filter((p) => p.date.startsWith(m)).reduce((a, p) => a + p.amount, 0)),
      payroll: 0,
    };
  });

  const runs = await db.select().from(payrollRuns).where(and(eq(payrollRuns.orgId, ctx.orgId), eq(payrollRuns.year, year)));
  for (const r of runs) monthly[r.month - 1].payroll = r.totalEmployerCost;
  const payrollCost = round3(runs.reduce((a, r) => a + r.totalEmployerCost, 0));
  const payrollNet = round3(runs.reduce((a, r) => a + r.totalNet, 0));

  const byCustomer = new Map<string, { name: string; revenue: number }>();
  for (const d of inYear) {
    const c = byCustomer.get(d.customerId) ?? { name: d.customerName, revenue: 0 };
    c.revenue = round3(c.revenue + sign(d.type) * d.totalHT);
    byCustomer.set(d.customerId, c);
  }
  const topCustomers = [...byCustomer.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);

  const projectRows = await db.select().from(projects).where(eq(projects.orgId, ctx.orgId));
  const active = projectRows.filter((p) => p.status === "active");
  const projectKpis = [];
  for (const p of active.slice(0, 8)) {
    const { financials } = await getProject(db, ctx, p.id);
    projectKpis.push({
      id: p.id,
      code: p.code,
      name: p.name,
      health: financials.health,
      progressPct: financials.progressPct,
      budgetConsumedPct: financials.budgetConsumedPct,
      marginPct: financials.marginPct,
      grossMargin: financials.grossMargin,
      unbilled: financials.unbilledRevenue,
    });
  }

  return {
    year,
    revenueHT,
    vatCollected,
    receivables,
    cashIn,
    overdue,
    overdueTotal: round3(overdue.reduce((a, d) => a + d.balance, 0)),
    monthly,
    payrollCost,
    payrollNet,
    topCustomers,
    activeProjects: active.length,
    projectKpis,
    unbilledTotal: round3(projectKpis.reduce((a, p) => a + p.unbilled, 0)),
  };
}
