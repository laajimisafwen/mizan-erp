import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { employeePayItems, employees, organizations, payrollRuns, payslips, type Employee } from "@/db/schema";
import {
  computePayslip,
  defaultPayrollParams,
  type PayItem,
  type PayrollParams,
  type PayslipResult,
} from "@/lib/tax/payroll";
import { round3 } from "@/lib/money";
import { AppError, assertCan, audit, nextSequence, notFound, type Ctx } from "./core";
import { autoVariables, logPayrollSync, markAutoVariablesUsed, reimbursementItem } from "./hr";
import { allocatePayrollToProjects, syncPayrollCostRates } from "./sync";

/* ───────────── Salariés ───────────── */

export interface EmployeeInput {
  firstName: string;
  lastName: string;
  email?: string | null;
  cin?: string | null;
  cnssNumber?: string | null;
  position?: string | null;
  department?: string | null;
  hireDate?: string | null;
  contractType?: "CDI" | "CDD" | "SIVP" | "KARAMA" | "STAGE";
  baseSalary: number;
  weeklyHours?: number;
  headOfFamily?: boolean;
  children?: number;
  studentChildren?: number;
  disabledChildren?: number;
  dependentParents?: number;
  bankRib?: string | null;
  costRate?: number;
  billRate?: number;
  active?: boolean;
  paymentMode?: "transfer" | "cash" | "check";
  maritalStatus?: number;
  address?: string | null;
  endDate?: string | null;
  leaveInitialBalance?: number;
  roleId?: string | null;
  capacityHours?: number;
}

function validateEmployee(e: EmployeeInput) {
  if (!e.firstName?.trim() || !e.lastName?.trim()) throw new AppError("Nom et prénom obligatoires");
  if (!(e.baseSalary >= 0)) throw new AppError("Salaire de base invalide");
  if (e.cin && !/^\d{8}$/.test(e.cin)) throw new AppError("Le numéro CIN doit comporter 8 chiffres");
  if (e.bankRib && !/^\d{20}$/.test(e.bankRib.replace(/\s/g, ""))) throw new AppError("Le RIB doit comporter 20 chiffres");
  if (e.weeklyHours && ![40, 48].includes(e.weeklyHours)) throw new AppError("Régime horaire : 40 h ou 48 h");
  if (e.endDate && e.hireDate && e.endDate < e.hireDate) throw new AppError("La date de fin de contrat précède l'embauche");
  if (e.maritalStatus !== undefined && ![1, 2, 3, 4].includes(e.maritalStatus)) throw new AppError("Situation familiale invalide");
  for (const k of ["children", "studentChildren", "disabledChildren", "dependentParents"] as const) {
    if ((e[k] ?? 0) < 0) throw new AppError("Situation familiale invalide");
  }
}

export async function createEmployee(db: DB, ctx: Ctx, input: EmployeeInput, items: Omit<PayItem, never>[] = []) {
  assertCan(ctx, "payroll");
  validateEmployee(input);
  const seq = await nextSequence(db, ctx.orgId, "employee");
  return db.transaction(async (tx) => {
    const [emp] = await tx
      .insert(employees)
      .values({ ...input, bankRib: input.bankRib?.replace(/\s/g, "") || null, orgId: ctx.orgId, matricule: `EMP-${String(seq).padStart(4, "0")}` })
      .returning();
    if (items.length) await tx.insert(employeePayItems).values(items.map((i) => ({ ...i, employeeId: emp.id })));
    await audit(tx as unknown as DB, ctx, "create", "employee", emp.id);
    return emp;
  });
}

export async function updateEmployee(db: DB, ctx: Ctx, id: string, input: EmployeeInput, items?: PayItem[]) {
  assertCan(ctx, "payroll");
  validateEmployee(input);
  return db.transaction(async (tx) => {
    const [emp] = await tx
      .update(employees)
      .set({ ...input, bankRib: input.bankRib?.replace(/\s/g, "") || null })
      .where(and(eq(employees.id, id), eq(employees.orgId, ctx.orgId)))
      .returning();
    if (!emp) throw notFound("Salarié");
    if (items) {
      await tx.delete(employeePayItems).where(eq(employeePayItems.employeeId, id));
      if (items.length) await tx.insert(employeePayItems).values(items.map((i) => ({ ...i, employeeId: id })));
    }
    return emp;
  });
}

export async function listEmployees(db: DB, ctx: Ctx, activeOnly = false) {
  const where = activeOnly
    ? and(eq(employees.orgId, ctx.orgId), eq(employees.active, true))
    : eq(employees.orgId, ctx.orgId);
  return db.select().from(employees).where(where).orderBy(asc(employees.lastName), asc(employees.firstName));
}

export async function getEmployee(db: DB, ctx: Ctx, id: string) {
  const [emp] = await db.select().from(employees).where(and(eq(employees.id, id), eq(employees.orgId, ctx.orgId)));
  if (!emp) throw notFound("Salarié");
  const items = await db.select().from(employeePayItems).where(eq(employeePayItems.employeeId, id));
  return { employee: emp, items };
}

/* ───────────── Paramètres ───────────── */

export async function payrollParamsFor(db: DB, ctx: Ctx, year: number): Promise<PayrollParams> {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  return { ...defaultPayrollParams(year), ...(org?.payrollSettings ?? {}) } as PayrollParams;
}

/* ───────────── Périodes de paie ───────────── */

export interface PayslipVariables {
  absenceDays?: number;
  overtimeHours?: number;
  advance?: number;
  otherDeductions?: number;
  extraItems?: PayItem[];
  /** Remboursement de notes de frais (non soumis, non imposable) */
  reimbursement?: number;
  /** Origine des éléments pré-remplis par la synchronisation */
  autoNotes?: string[];
}

function buildInput(emp: Employee, items: PayItem[], v: PayslipVariables) {
  return {
    baseSalary: emp.baseSalary,
    weeklyHours: emp.weeklyHours,
    absenceDays: v.absenceDays ?? 0,
    overtimeHours: v.overtimeHours ?? 0,
    advance: v.advance ?? 0,
    otherDeductions: v.otherDeductions ?? 0,
    items: [...items, ...(v.extraItems ?? []), ...reimbursementItem(v.reimbursement ?? 0)],
    family: {
      headOfFamily: emp.headOfFamily,
      children: emp.children,
      studentChildren: emp.studentChildren,
      disabledChildren: emp.disabledChildren,
      dependentParents: emp.dependentParents,
    },
  };
}

function slipColumns(r: PayslipResult) {
  return {
    grossSalary: r.grossSalary,
    netSalary: r.netSalary,
    cnssEmployee: r.cnssEmployee,
    cnssEmployer: r.cnssEmployer,
    irpp: r.irppMonthly,
    css: r.cssMonthly,
    employerCost: r.employerCost,
  };
}

async function refreshRunTotals(db: DB, runId: string) {
  const slips = await db.select().from(payslips).where(eq(payslips.runId, runId));
  const s = (k: keyof (typeof slips)[number]) => round3(slips.reduce((a, x) => a + Number(x[k]), 0));
  await db
    .update(payrollRuns)
    .set({
      totalGross: s("grossSalary"),
      totalNet: s("netSalary"),
      totalCnssEmployee: s("cnssEmployee"),
      totalCnssEmployer: s("cnssEmployer"),
      totalIrpp: s("irpp"),
      totalCss: s("css"),
      totalEmployerCost: s("employerCost"),
    })
    .where(eq(payrollRuns.id, runId));
}

/** Crée la paie du mois : un bulletin par salarié actif (embauché avant la fin du mois). */
export async function createPayrollRun(db: DB, ctx: Ctx, year: number, month: number) {
  assertCan(ctx, "payroll");
  if (month < 1 || month > 12) throw new AppError("Mois invalide");
  const exists = await db
    .select({ id: payrollRuns.id })
    .from(payrollRuns)
    .where(and(eq(payrollRuns.orgId, ctx.orgId), eq(payrollRuns.year, year), eq(payrollRuns.month, month)));
  if (exists.length) throw new AppError("La paie de cette période existe déjà", "CONFLICT");

  const params = await payrollParamsFor(db, ctx, year);
  const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const emps = (await listEmployees(db, ctx, true)).filter((e) => !e.hireDate || e.hireDate <= lastDay);
  if (!emps.length) throw new AppError("Aucun salarié actif pour cette période");
  const allItems = await db
    .select()
    .from(employeePayItems)
    .where(inArray(employeePayItems.employeeId, emps.map((e) => e.id)));

  return db.transaction(async (tx) => {
    const [run] = await tx
      .insert(payrollRuns)
      .values({ orgId: ctx.orgId, year, month, params: params as unknown as Record<string, unknown> })
      .returning();
    const counts = { leaves: 0, overtime: 0, expenses: 0 };
    for (const emp of emps) {
      const items = allItems.filter((i) => i.employeeId === emp.id).map(({ label, amount, cnss, taxable, inKind }) => ({ label, amount, cnss, taxable, inKind }));
      const auto = await autoVariables(tx as unknown as DB, ctx, emp.id, year, month);
      const variables: PayslipVariables = {
        absenceDays: auto.absenceDays,
        overtimeHours: auto.overtimeHours,
        reimbursement: auto.reimbursement,
        autoNotes: auto.notes,
      };
      const input = buildInput(emp, items, variables);
      const result = computePayslip(input, params);
      const [slip] = await tx
        .insert(payslips)
        .values({
          orgId: ctx.orgId,
          runId: run.id,
          employeeId: emp.id,
          inputs: { ...input, variables } as unknown as Record<string, unknown>,
          result: result as unknown as Record<string, number>,
          ...slipColumns(result),
        })
        .returning();
      await markAutoVariablesUsed(tx as unknown as DB, ctx, slip.id, auto);
      if (auto.absenceDays) counts.leaves++;
      if (auto.overtimeHours) counts.overtime++;
      if (auto.reimbursement) counts.expenses++;
    }
    await refreshRunTotals(tx as unknown as DB, run.id);
    await logPayrollSync(tx as unknown as DB, ctx, counts, `${String(month).padStart(2, "0")}/${year}`);
    await audit(tx as unknown as DB, ctx, "create", "payroll_run", run.id, { year, month });
    return run;
  });
}

async function getRunRow(db: DB, ctx: Ctx, runId: string) {
  const [run] = await db
    .select()
    .from(payrollRuns)
    .where(and(eq(payrollRuns.id, runId), eq(payrollRuns.orgId, ctx.orgId)));
  if (!run) throw notFound("Période de paie");
  return run;
}

/** Saisie des éléments variables d'un bulletin (absences, heures sup, primes ponctuelles, avances). */
export async function updatePayslipVariables(db: DB, ctx: Ctx, payslipId: string, v: PayslipVariables) {
  assertCan(ctx, "payroll");
  const [slip] = await db
    .select()
    .from(payslips)
    .where(and(eq(payslips.id, payslipId), eq(payslips.orgId, ctx.orgId)));
  if (!slip) throw notFound("Bulletin");
  const run = await getRunRow(db, ctx, slip.runId);
  if (run.status !== "draft") throw new AppError("La paie est validée : le bulletin n'est plus modifiable");
  const { employee, items } = await getEmployee(db, ctx, slip.employeeId);
  const previous = ((slip.inputs as Record<string, unknown>).variables ?? {}) as PayslipVariables;
  // Les remboursements de frais issus de la synchronisation sont conservés.
  v = { reimbursement: previous.reimbursement, autoNotes: previous.autoNotes, ...v };
  const input = buildInput(
    employee,
    items.map(({ label, amount, cnss, taxable, inKind }) => ({ label, amount, cnss, taxable, inKind })),
    v,
  );
  const result = computePayslip(input, run.params as unknown as PayrollParams);
  await db
    .update(payslips)
    .set({
      inputs: { ...input, variables: v } as unknown as Record<string, unknown>,
      result: result as unknown as Record<string, number>,
      ...slipColumns(result),
    })
    .where(eq(payslips.id, payslipId));
  await refreshRunTotals(db, run.id);
  return result;
}

export async function setPayrollRunStatus(db: DB, ctx: Ctx, runId: string, status: "validated" | "paid") {
  assertCan(ctx, "payroll");
  const run = await getRunRow(db, ctx, runId);
  const allowed = { draft: ["validated"], validated: ["paid"], paid: [] } as Record<string, string[]>;
  if (!allowed[run.status].includes(status)) throw new AppError(`Transition impossible : ${run.status} → ${status}`);
  const [u] = await db
    .update(payrollRuns)
    .set({ status, validatedAt: status === "validated" ? new Date() : run.validatedAt })
    .where(eq(payrollRuns.id, runId))
    .returning();
  await audit(db, ctx, status, "payroll_run", runId);
  if (status === "validated") {
    // Synchronisation Paie → Projets : coût horaire réel et imputation du coût réel aux projets.
    await syncPayrollCostRates(db, ctx);
    await allocatePayrollToProjects(db, ctx, runId);
  }
  return u;
}

export async function deletePayrollRun(db: DB, ctx: Ctx, runId: string) {
  assertCan(ctx, "payroll");
  const run = await getRunRow(db, ctx, runId);
  if (run.status !== "draft") throw new AppError("Une paie validée ne peut pas être supprimée");
  await db.delete(payrollRuns).where(eq(payrollRuns.id, runId));
}

export async function listPayrollRuns(db: DB, ctx: Ctx) {
  return db
    .select()
    .from(payrollRuns)
    .where(eq(payrollRuns.orgId, ctx.orgId))
    .orderBy(desc(payrollRuns.year), desc(payrollRuns.month));
}

export async function getPayrollRun(db: DB, ctx: Ctx, runId: string) {
  const run = await getRunRow(db, ctx, runId);
  const slips = await db
    .select({
      slip: payslips,
      firstName: employees.firstName,
      lastName: employees.lastName,
      matricule: employees.matricule,
      position: employees.position,
      bankRib: employees.bankRib,
      paymentMode: employees.paymentMode,
      cin: employees.cin,
      cnssNumber: employees.cnssNumber,
    })
    .from(payslips)
    .innerJoin(employees, eq(employees.id, payslips.employeeId))
    .where(eq(payslips.runId, runId))
    .orderBy(asc(employees.lastName));
  return { run, slips };
}

export async function getPayslip(db: DB, ctx: Ctx, payslipId: string) {
  const [slip] = await db
    .select()
    .from(payslips)
    .where(and(eq(payslips.id, payslipId), eq(payslips.orgId, ctx.orgId)));
  if (!slip) throw notFound("Bulletin");
  const run = await getRunRow(db, ctx, slip.runId);
  const { employee } = await getEmployee(db, ctx, slip.employeeId);
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  return { slip, run, employee, org, result: slip.result as unknown as PayslipResult };
}

/* ───────────── Déclarations ───────────── */

/** Déclaration trimestrielle des salaires CNSS (paies validées ou payées). */
export async function cnssQuarterlyDeclaration(db: DB, ctx: Ctx, year: number, quarter: number) {
  assertCan(ctx, "payroll");
  const months = [1, 2, 3].map((i) => (quarter - 1) * 3 + i);
  const runs = (await listPayrollRuns(db, ctx)).filter(
    (r) => r.year === year && months.includes(r.month) && r.status !== "draft",
  );
  const rows = new Map<
    string,
    { matricule: string; name: string; cnssNumber: string | null; cin: string | null; months: number[]; total: number; employee: number; employer: number }
  >();
  for (const run of runs) {
    const { slips } = await getPayrollRun(db, ctx, run.id);
    const emps = await db
      .select()
      .from(employees)
      .where(inArray(employees.id, slips.map((s) => s.slip.employeeId)));
    for (const s of slips) {
      const emp = emps.find((e) => e.id === s.slip.employeeId)!;
      const r = rows.get(emp.id) ?? {
        matricule: emp.matricule,
        name: `${emp.lastName} ${emp.firstName}`,
        cnssNumber: emp.cnssNumber,
        cin: emp.cin,
        months: [0, 0, 0],
        total: 0,
        employee: 0,
        employer: 0,
      };
      const base = Number((s.slip.result as Record<string, number>).cnssBase ?? s.slip.grossSalary);
      r.months[months.indexOf(run.month)] = round3(base);
      r.total = round3(r.total + base);
      r.employee = round3(r.employee + s.slip.cnssEmployee);
      r.employer = round3(r.employer + s.slip.cnssEmployer);
      rows.set(emp.id, r);
    }
  }
  const lines = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  return {
    year,
    quarter,
    lines,
    totals: {
      base: round3(lines.reduce((a, l) => a + l.total, 0)),
      employee: round3(lines.reduce((a, l) => a + l.employee, 0)),
      employer: round3(lines.reduce((a, l) => a + l.employer, 0)),
    },
  };
}

/** État annuel des retenues IRPP / CSS par salarié (base du certificat de retenue). */
export async function annualTaxReport(db: DB, ctx: Ctx, year: number) {
  assertCan(ctx, "payroll");
  const runs = (await listPayrollRuns(db, ctx)).filter((r) => r.year === year && r.status !== "draft");
  const map = new Map<string, { name: string; matricule: string; gross: number; cnss: number; taxable: number; irpp: number; css: number; net: number; months: number }>();
  for (const run of runs) {
    const { slips } = await getPayrollRun(db, ctx, run.id);
    for (const s of slips) {
      const res = s.slip.result as Record<string, number>;
      const r = map.get(s.slip.employeeId) ?? {
        name: `${s.lastName} ${s.firstName}`,
        matricule: s.matricule,
        gross: 0,
        cnss: 0,
        taxable: 0,
        irpp: 0,
        css: 0,
        net: 0,
        months: 0,
      };
      r.gross = round3(r.gross + s.slip.grossSalary);
      r.cnss = round3(r.cnss + s.slip.cnssEmployee);
      r.taxable = round3(r.taxable + (res.taxableMonthly ?? 0));
      r.irpp = round3(r.irpp + s.slip.irpp);
      r.css = round3(r.css + s.slip.css);
      r.net = round3(r.net + s.slip.netSalary);
      r.months += 1;
      map.set(s.slip.employeeId, r);
    }
  }
  const lines = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  return {
    year,
    lines,
    totals: {
      gross: round3(lines.reduce((a, l) => a + l.gross, 0)),
      irpp: round3(lines.reduce((a, l) => a + l.irpp, 0)),
      css: round3(lines.reduce((a, l) => a + l.css, 0)),
      net: round3(lines.reduce((a, l) => a + l.net, 0)),
    },
  };
}
