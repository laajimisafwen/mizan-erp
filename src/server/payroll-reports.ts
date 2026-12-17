/**
 * États et déclarations de paie : journaux, virements, état de caisse, déclaration CNSS (+ fichier),
 * certificats de retenue, déclaration d'employeur (Annexe I + fichiers DGI), export des salariés.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { employees, organizations, payrollRuns, payslips } from "@/db/schema";
import { round3 } from "@/lib/money";
import type { PayslipResult } from "@/lib/tax/payroll";
import { buildAnnexOne, buildCnssFile, buildDecemp, type AnnexOneBeneficiary } from "@/lib/declarations";
import { AppError, assertCan, notFound, type Ctx } from "./core";
import { cnssQuarterlyDeclaration, getPayrollRun, listPayrollRuns } from "./payroll";

type Res = PayslipResult & Record<string, number>;

/** Journal de paie d'une période : une ligne par salarié, toutes les rubriques. */
export async function payrollJournal(db: DB, ctx: Ctx, runId: string) {
  assertCan(ctx, "payroll");
  const { run, slips } = await getPayrollRun(db, ctx, runId);
  const lines = slips.map((s) => {
    const r = s.slip.result as unknown as Res;
    return {
      matricule: s.matricule,
      name: `${s.lastName} ${s.firstName}`,
      base: r.baseSalary,
      absence: r.absenceDeduction,
      overtime: r.overtimeAmount,
      items: r.itemsTotal,
      gross: r.grossSalary,
      cnss: r.cnssEmployee,
      taxable: r.taxableMonthly,
      irpp: r.irppMonthly,
      css: r.cssMonthly,
      advance: r.advance + r.otherDeductions,
      net: r.netSalary,
      employerCnss: r.cnssEmployer,
      employerOther: round3(r.workAccident + r.tfp + r.foprolos),
      cost: r.employerCost,
    };
  });
  const keys = ["base", "absence", "overtime", "items", "gross", "cnss", "taxable", "irpp", "css", "advance", "net", "employerCnss", "employerOther", "cost"] as const;
  const totals = Object.fromEntries(keys.map((k) => [k, round3(lines.reduce((a, l) => a + l[k], 0))])) as Record<(typeof keys)[number], number>;
  return { run, lines, totals };
}

/** Journal de paie avancé : cumul par salarié sur une plage de mois, avec ventilation par rubrique. */
export async function advancedJournal(db: DB, ctx: Ctx, year: number, fromMonth: number, toMonth: number) {
  assertCan(ctx, "payroll");
  const runs = (await listPayrollRuns(db, ctx)).filter((r) => r.year === year && r.month >= fromMonth && r.month <= toMonth);
  const map = new Map<string, { matricule: string; name: string; months: number; rubrics: Record<string, number>; gross: number; cnss: number; irpp: number; css: number; net: number; cost: number }>();
  const rubricNames = new Set<string>();
  for (const run of runs) {
    const { slips } = await getPayrollRun(db, ctx, run.id);
    for (const s of slips) {
      const r = s.slip.result as unknown as Res;
      const inputs = s.slip.inputs as { items?: { label: string; amount: number }[] };
      const row = map.get(s.slip.employeeId) ?? { matricule: s.matricule, name: `${s.lastName} ${s.firstName}`, months: 0, rubrics: {}, gross: 0, cnss: 0, irpp: 0, css: 0, net: 0, cost: 0 };
      row.months++;
      row.rubrics["Salaire de base"] = round3((row.rubrics["Salaire de base"] ?? 0) + r.baseSalary - r.absenceDeduction);
      rubricNames.add("Salaire de base");
      if (r.overtimeAmount) {
        row.rubrics["Heures supplémentaires"] = round3((row.rubrics["Heures supplémentaires"] ?? 0) + r.overtimeAmount);
        rubricNames.add("Heures supplémentaires");
      }
      for (const it of inputs.items ?? []) {
        row.rubrics[it.label] = round3((row.rubrics[it.label] ?? 0) + it.amount);
        rubricNames.add(it.label);
      }
      row.gross = round3(row.gross + r.grossSalary);
      row.cnss = round3(row.cnss + r.cnssEmployee);
      row.irpp = round3(row.irpp + r.irppMonthly);
      row.css = round3(row.css + r.cssMonthly);
      row.net = round3(row.net + r.netSalary);
      row.cost = round3(row.cost + r.employerCost);
      map.set(s.slip.employeeId, row);
    }
  }
  const lines = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { year, fromMonth, toMonth, runs: runs.length, rubrics: [...rubricNames], lines };
}

/** Virements bancaires (salariés payés par virement) d'une période. */
export async function bankTransfers(db: DB, ctx: Ctx, runId: string) {
  const { run, slips } = await getPayrollRun(db, ctx, runId);
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const lines = slips
    .filter((s) => s.paymentMode === "transfer")
    .map((s) => ({ matricule: s.matricule, name: `${s.lastName} ${s.firstName}`, rib: s.bankRib, amount: s.slip.netSalary }));
  const missingRib = lines.filter((l) => !l.rib).length;
  return { run, org, lines, total: round3(lines.reduce((a, l) => a + l.amount, 0)), missingRib };
}

/** État de caisse : salariés payés en espèces ou par chèque (émargement). */
export async function cashStatement(db: DB, ctx: Ctx, runId: string) {
  const { run, slips } = await getPayrollRun(db, ctx, runId);
  const lines = slips
    .filter((s) => s.paymentMode !== "transfer")
    .map((s) => ({ matricule: s.matricule, name: `${s.lastName} ${s.firstName}`, mode: s.paymentMode, amount: s.slip.netSalary }));
  return { run, lines, total: round3(lines.reduce((a, l) => a + l.amount, 0)) };
}

/** Fichier de télédéclaration CNSS du trimestre. */
export async function cnssFile(db: DB, ctx: Ctx, year: number, quarter: number) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const decl = await cnssQuarterlyDeclaration(db, ctx, year, quarter);
  if (!decl.lines.length) throw new AppError("Aucune paie validée sur ce trimestre");
  const content = buildCnssFile(org.cnssEmployerNumber, year, quarter, decl.lines.map((l) => ({ cnssNumber: l.cnssNumber, name: l.name, cin: l.cin, months: l.months })));
  return { filename: `DS${(org.cnssEmployerNumber ?? "").replace(/\D/g, "")}_${quarter}${year}.txt`, content };
}

/** Données annuelles par salarié (certificat de retenue / Annexe I). */
export async function annualEmployeeData(db: DB, ctx: Ctx, year: number) {
  assertCan(ctx, "payroll");
  const runs = (await listPayrollRuns(db, ctx)).filter((r) => r.year === year && r.status !== "draft");
  if (!runs.length) return [];
  const slips = await db.select().from(payslips).where(inArray(payslips.runId, runs.map((r) => r.id)));
  const emps = await db.select().from(employees).where(inArray(employees.id, [...new Set(slips.map((s) => s.employeeId))])).orderBy(asc(employees.lastName));
  return emps.map((e) => {
    const mine = slips.filter((s) => s.employeeId === e.id);
    const res = mine.map((s) => s.result as unknown as Res);
    const months = mine.map((s) => runs.find((r) => r.id === s.runId)!.month).sort((a, b) => a - b);
    const sum = (k: keyof PayslipResult) => round3(res.reduce((a, r) => a + Number(r[k] ?? 0), 0));
    const first = months[0];
    const last = months[months.length - 1];
    const start = `${year}-${String(first).padStart(2, "0")}-01`;
    const end = new Date(Date.UTC(year, last, 0)).toISOString().slice(0, 10);
    return {
      employee: e,
      months: months.length,
      periodStart: e.hireDate && e.hireDate > start ? e.hireDate : start,
      periodEnd: e.endDate && e.endDate < end ? e.endDate : end,
      gross: sum("grossSalary"),
      cnss: sum("cnssEmployee"),
      inKind: sum("inKindTotal"),
      taxable: sum("taxableMonthly"),
      irpp: sum("irppMonthly"),
      css: sum("cssMonthly"),
      net: sum("netSalary"),
    };
  });
}

export async function withholdingCertificate(db: DB, ctx: Ctx, employeeId: string, year: number) {
  const data = (await annualEmployeeData(db, ctx, year)).find((d) => d.employee.id === employeeId);
  if (!data) throw notFound("Données de paie validées pour ce salarié");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  return { ...data, org, year };
}

function beneficiaries(data: Awaited<ReturnType<typeof annualEmployeeData>>): AnnexOneBeneficiary[] {
  return data.map((d) => {
    const days = Math.max(1, Math.round((Date.parse(d.periodEnd) - Date.parse(d.periodStart)) / 86400000) + 1);
    return {
      idType: 2,
      idNumber: d.employee.cin ?? "",
      name: `${d.employee.lastName} ${d.employee.firstName}`,
      job: d.employee.position,
      address: d.employee.address,
      maritalStatus: d.employee.maritalStatus,
      children: d.employee.children + d.employee.studentChildren + d.employee.disabledChildren,
      periodStart: d.periodStart,
      periodEnd: d.periodEnd,
      days,
      taxableIncome: d.taxable,
      benefitsInKind: d.inKind,
      grossTaxable: round3(d.gross),
      reinvested: 0,
      withholding: d.irpp,
      withholdingForeign: 0,
      css: d.css,
      netPaid: d.net,
    };
  });
}

/** Déclaration d'employeur : Annexe I (fichier 399 car.) + récapitulatif DECEMP (38 car.). */
export async function employerDeclarationFiles(db: DB, ctx: Ctx, year: number) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const data = await annualEmployeeData(db, ctx, year);
  if (!data.length) throw new AppError(`Aucune paie validée sur ${year}`);
  const missing = data.filter((d) => !d.employee.cin).map((d) => `${d.employee.lastName} ${d.employee.firstName}`);
  if (missing.length) throw new AppError(`CIN manquant pour : ${missing.join(", ")}`);
  const employer = { taxId: org.taxId, name: org.name, activity: org.activity, city: org.city, address: org.address, postalCode: org.postalCode };
  const benef = beneficiaries(data);
  const yy = String(year).slice(-2);
  const annex = buildAnnexOne(employer, year, benef);
  const recap = buildDecemp(employer, year, {
    base: round3(benef.reduce((a, b) => a + b.taxableIncome, 0)),
    withheld: round3(benef.reduce((a, b) => a + b.withholding, 0)),
  });
  return {
    annex: { filename: `ANXEMP_1_${yy}_1`, content: annex },
    recap: { filename: `DECEMP_${yy}`, content: recap },
    beneficiaries: benef,
  };
}

export async function employeesExport(db: DB, ctx: Ctx) {
  assertCan(ctx, "payroll");
  return db.select().from(employees).where(eq(employees.orgId, ctx.orgId)).orderBy(asc(employees.matricule));
}

export async function payrollRunsForYear(db: DB, ctx: Ctx, year: number) {
  return db.select().from(payrollRuns).where(and(eq(payrollRuns.orgId, ctx.orgId), eq(payrollRuns.year, year))).orderBy(asc(payrollRuns.month));
}
