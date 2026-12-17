/**
 * Application Paie & RH — rubriques (primes, avantages en nature), congés,
 * et éléments variables automatiques issus des autres applications (synchronisation).
 */
import { and, asc, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import type { DB } from "@/db";
import { employees, expenses, leaveRequests, organizations, payRubrics, timeEntries } from "@/db/schema";
import { round2, round3 } from "@/lib/money";
import type { PayItem } from "@/lib/tax/payroll";
import { AppError, addDays, assertCan, audit, notFound, type Ctx } from "./core";
import { logSync, syncEnabled } from "./actuals";

/* ───────────── Rubriques : primes, indemnités, avantages en nature ───────────── */

export async function listRubrics(db: DB, ctx: Ctx, kind?: "prime" | "indemnite" | "avantage") {
  const conds = [eq(payRubrics.orgId, ctx.orgId)];
  if (kind) conds.push(eq(payRubrics.kind, kind));
  return db.select().from(payRubrics).where(and(...conds)).orderBy(asc(payRubrics.code));
}

export async function createRubric(
  db: DB,
  ctx: Ctx,
  input: { code?: string; label: string; kind: "prime" | "indemnite" | "avantage"; cnss: boolean; taxable: boolean; defaultAmount?: number },
) {
  assertCan(ctx, "payroll");
  if (!input.label?.trim()) throw new AppError("Libellé obligatoire");
  // Un avantage en nature est un élément de rémunération : soumis CNSS et IRPP.
  const isBenefit = input.kind === "avantage";
  const existing = await listRubrics(db, ctx);
  const code = input.code?.trim() || `${isBenefit ? "AN" : "PR"}${String(existing.length + 1).padStart(3, "0")}`;
  const [r] = await db
    .insert(payRubrics)
    .values({
      orgId: ctx.orgId,
      code,
      label: input.label.trim(),
      kind: input.kind,
      cnss: isBenefit ? true : input.cnss,
      taxable: isBenefit ? true : input.taxable,
      defaultAmount: round3(input.defaultAmount ?? 0),
    })
    .returning();
  return r;
}

export async function toggleRubric(db: DB, ctx: Ctx, id: string, active: boolean) {
  assertCan(ctx, "payroll");
  await db.update(payRubrics).set({ active }).where(and(eq(payRubrics.id, id), eq(payRubrics.orgId, ctx.orgId)));
}

/* ───────────── Congés ───────────── */

/** Jours de congé décomptés : du lundi au samedi (le dimanche est le repos hebdomadaire). */
export function leaveDays(start: string, end: string): number {
  if (end < start) throw new AppError("La date de fin doit être postérieure à la date de début");
  let n = 0;
  let d = start;
  while (d <= end) {
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) n++;
    d = addDays(d, 1);
  }
  return n;
}

export async function requestLeave(
  db: DB,
  ctx: Ctx,
  input: { employeeId: string; kind: "annual" | "sick" | "unpaid" | "exceptional" | "maternity"; startDate: string; endDate: string; reason?: string },
) {
  assertCan(ctx, "time");
  const [e] = await db.select().from(employees).where(and(eq(employees.id, input.employeeId), eq(employees.orgId, ctx.orgId)));
  if (!e) throw notFound("Salarié");
  const days = leaveDays(input.startDate, input.endDate);
  const overlap = await db
    .select({ id: leaveRequests.id })
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.employeeId, input.employeeId),
        inArray(leaveRequests.status, ["pending", "approved"]),
        lte(leaveRequests.startDate, input.endDate),
        gte(leaveRequests.endDate, input.startDate),
      ),
    );
  if (overlap.length) throw new AppError("Une demande de congé existe déjà sur cette période");
  if (input.kind === "annual") {
    const bal = await leaveBalance(db, ctx, input.employeeId, Number(input.startDate.slice(0, 4)));
    if (days > bal.balance + 0.001) throw new AppError(`Solde de congé insuffisant (${bal.balance} j disponibles)`);
  }
  const [l] = await db.insert(leaveRequests).values({ orgId: ctx.orgId, ...input, days, reason: input.reason ?? null }).returning();
  return l;
}

export async function setLeaveStatus(db: DB, ctx: Ctx, id: string, status: "approved" | "rejected") {
  assertCan(ctx, "payroll");
  const [l] = await db.select().from(leaveRequests).where(and(eq(leaveRequests.id, id), eq(leaveRequests.orgId, ctx.orgId)));
  if (!l) throw notFound("Demande de congé");
  if (l.status !== "pending") throw new AppError("Demande déjà traitée");
  await db.update(leaveRequests).set({ status }).where(eq(leaveRequests.id, id));
  await audit(db, ctx, status, "leave", id);
}

/**
 * Solde de congé annuel : solde initial + droits acquis (1 jour par mois de service effectif
 * — art. 113 du Code du travail, paramétrable) − congés annuels pris (approuvés) dans l'année.
 */
export async function leaveBalance(db: DB, ctx: Ctx, employeeId: string, year: number, asOf?: string) {
  const [e] = await db.select().from(employees).where(and(eq(employees.id, employeeId), eq(employees.orgId, ctx.orgId)));
  if (!e) throw notFound("Salarié");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const perMonth = Number(org.payrollSettings?.leaveDaysPerMonth ?? 1);
  const ref = asOf ?? new Date().toISOString().slice(0, 10);
  const endMonth = ref.slice(0, 4) === String(year) ? Number(ref.slice(5, 7)) : ref.slice(0, 4) > String(year) ? 12 : 0;
  const hire = e.hireDate ?? `${year}-01-01`;
  let months = 0;
  for (let m = 1; m <= endMonth; m++) {
    const monthEnd = new Date(Date.UTC(year, m, 0)).toISOString().slice(0, 10);
    if (hire <= monthEnd) months++;
  }
  const acquired = round2(months * perMonth);
  const taken = (
    await db
      .select({ days: leaveRequests.days })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, employeeId),
          eq(leaveRequests.kind, "annual"),
          eq(leaveRequests.status, "approved"),
          gte(leaveRequests.startDate, `${year}-01-01`),
          lte(leaveRequests.startDate, `${year}-12-31`),
        ),
      )
  ).reduce((a, r) => a + r.days, 0);
  const initial = e.leaveInitialBalance;
  return { initial, acquired, taken: round2(taken), balance: round2(initial + acquired - taken) };
}

export async function leaveStatement(db: DB, ctx: Ctx, year: number) {
  const emps = await db.select().from(employees).where(and(eq(employees.orgId, ctx.orgId), eq(employees.active, true))).orderBy(asc(employees.lastName));
  const out = [];
  for (const e of emps) out.push({ employee: e, ...(await leaveBalance(db, ctx, e.id, year)) });
  return out;
}

export async function listLeaves(db: DB, ctx: Ctx) {
  return db
    .select({ l: leaveRequests, firstName: employees.firstName, lastName: employees.lastName, matricule: employees.matricule })
    .from(leaveRequests)
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .where(eq(leaveRequests.orgId, ctx.orgId))
    .orderBy(desc(leaveRequests.startDate));
}

/* ───────────── Éléments variables automatiques (synchronisation) ───────────── */

function overlapDays(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  const s = aStart > bStart ? aStart : bStart;
  const e = aEnd < bEnd ? aEnd : bEnd;
  return e < s ? 0 : leaveDays(s, e);
}

export interface AutoVariables {
  absenceDays: number;
  overtimeHours: number;
  reimbursement: number;
  expenseIds: string[];
  timeEntryIds: string[];
  notes: string[];
}

/**
 * Pré-remplit le bulletin d'un salarié pour un mois :
 *  - congés sans solde approuvés → jours d'absence (Paie ← RH)
 *  - heures approuvées des feuilles de temps au-delà de l'horaire mensuel → heures sup. (Paie ← Projets)
 *  - notes de frais remboursables approuvées → remboursement non imposable (Paie ← Projets)
 */
export async function autoVariables(db: DB, ctx: Ctx, employeeId: string, year: number, month: number): Promise<AutoVariables> {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const out: AutoVariables = { absenceDays: 0, overtimeHours: 0, reimbursement: 0, expenseIds: [], timeEntryIds: [], notes: [] };
  const [e] = await db.select().from(employees).where(eq(employees.id, employeeId));

  if (await syncEnabled(db, ctx.orgId, "leavesToPayroll")) {
    const unpaid = await db
      .select()
      .from(leaveRequests)
      .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.kind, "unpaid"), eq(leaveRequests.status, "approved"), lte(leaveRequests.startDate, end), gte(leaveRequests.endDate, start)));
    out.absenceDays = Math.min(26, unpaid.reduce((a, l) => a + overlapDays(l.startDate, l.endDate, start, end), 0));
    if (out.absenceDays) out.notes.push(`${out.absenceDays} j de congé sans solde`);
  }

  if (await syncEnabled(db, ctx.orgId, "overtimeToPayroll")) {
    const entries = await db
      .select()
      .from(timeEntries)
      .where(and(eq(timeEntries.employeeId, employeeId), eq(timeEntries.status, "approved"), eq(timeEntries.overtimeSynced, false), gte(timeEntries.date, start), lte(timeEntries.date, end)));
    const hours = entries.reduce((a, t) => a + t.hours, 0);
    const monthly = ((e?.weeklyHours ?? 48) * 52) / 12;
    const extra = round2(Math.max(0, hours - monthly));
    if (extra > 0) {
      out.overtimeHours = extra;
      out.timeEntryIds = entries.map((t) => t.id);
      out.notes.push(`${extra} h sup. issues des feuilles de temps`);
    }
  }

  if (await syncEnabled(db, ctx.orgId, "expensesToPayroll")) {
    const exps = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.employeeId, employeeId), eq(expenses.reimbursable, true), eq(expenses.status, "approved"), isNull(expenses.reimbursedPayslipId), lte(expenses.date, end)));
    out.reimbursement = round3(exps.reduce((a, x) => a + x.amount, 0));
    out.expenseIds = exps.map((x) => x.id);
    if (out.reimbursement) out.notes.push(`${exps.length} note(s) de frais remboursée(s)`);
  }
  return out;
}

/** Marque les éléments repris dans la paie et journalise la synchronisation. */
export async function markAutoVariablesUsed(db: DB, ctx: Ctx, payslipId: string, v: AutoVariables) {
  if (v.expenseIds.length) await db.update(expenses).set({ reimbursedPayslipId: payslipId }).where(inArray(expenses.id, v.expenseIds));
  if (v.timeEntryIds.length) await db.update(timeEntries).set({ overtimeSynced: true }).where(inArray(timeEntries.id, v.timeEntryIds));
}

export function reimbursementItem(amount: number): PayItem[] {
  return amount > 0 ? [{ label: "Remboursement de frais professionnels", amount, cnss: false, taxable: false }] : [];
}

export async function logPayrollSync(db: DB, ctx: Ctx, counts: { leaves: number; overtime: number; expenses: number }, period: string) {
  if (counts.leaves) await logSync(db, ctx.orgId, { link: "leavesToPayroll", source: "paie", target: "paie", message: `Congés sans solde repris dans la paie ${period}`, count: counts.leaves });
  if (counts.overtime) await logSync(db, ctx.orgId, { link: "overtimeToPayroll", source: "projets", target: "paie", message: `Heures supplémentaires des feuilles de temps reprises dans la paie ${period}`, count: counts.overtime });
  if (counts.expenses) await logSync(db, ctx.orgId, { link: "expensesToPayroll", source: "projets", target: "paie", message: `Notes de frais remboursées sur la paie ${period}`, count: counts.expenses });
}
