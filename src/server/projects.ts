import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { DB } from "@/db";
import {
  customers,
  documents,
  employees,
  expenses,
  projectBudgetLines,
  projectMembers,
  projectMilestones,
  projectTasks,
  projects,
  timeEntries,
  type Project,
} from "@/db/schema";
import {
  canTransition,
  computeProjectFinancials,
  ENTRY_TRANSITIONS,
  type BudgetCategory,
} from "@/lib/project/profitability";
import { round2, round3 } from "@/lib/money";
import { AppError, assertCan, audit, nextSequence, notFound, type Ctx } from "./core";
import { createDocument, type DocLineInput } from "./sales";

export interface ProjectInput {
  name: string;
  customerId?: string | null;
  managerId?: string | null;
  description?: string | null;
  billingMethod: "time_materials" | "fixed_price";
  contractValue?: number;
  startDate?: string | null;
  endDate?: string | null;
}

function validateProject(p: ProjectInput) {
  if (!p.name?.trim()) throw new AppError("Le nom du projet est obligatoire");
  if (p.startDate && p.endDate && p.endDate < p.startDate)
    throw new AppError("La date de fin doit être postérieure à la date de début");
  if ((p.contractValue ?? 0) < 0) throw new AppError("Montant du contrat invalide");
  if (p.billingMethod === "fixed_price" && !(p.contractValue && p.contractValue > 0))
    throw new AppError("Un projet au forfait doit avoir un montant de contrat");
}

export async function createProject(db: DB, ctx: Ctx, input: ProjectInput) {
  assertCan(ctx, "projects");
  validateProject(input);
  const seq = await nextSequence(db, ctx.orgId, "project");
  const year = (input.startDate ?? new Date().toISOString()).slice(0, 4);
  const [p] = await db
    .insert(projects)
    .values({ ...input, name: input.name.trim(), orgId: ctx.orgId, code: `PRJ-${year}-${String(seq).padStart(3, "0")}` })
    .returning();
  await audit(db, ctx, "create", "project", p.id);
  return p;
}

export async function updateProject(db: DB, ctx: Ctx, id: string, input: ProjectInput) {
  assertCan(ctx, "projects");
  validateProject(input);
  const p = await getProjectRow(db, ctx, id);
  if (["closed", "cancelled"].includes(p.status)) throw new AppError("Projet clôturé : modification impossible");
  const [u] = await db.update(projects).set(input).where(eq(projects.id, id)).returning();
  return u;
}

async function getProjectRow(db: DB, ctx: Ctx, id: string): Promise<Project> {
  const [p] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.orgId, ctx.orgId)));
  if (!p) throw notFound("Projet");
  return p;
}

export async function setProjectStatus(db: DB, ctx: Ctx, id: string, to: Project["status"]) {
  assertCan(ctx, "projects");
  const p = await getProjectRow(db, ctx, id);
  if (!canTransition(p.status, to)) throw new AppError(`Transition impossible : ${p.status} → ${to}`);
  if (to === "closed") {
    const pending = await db
      .select({ id: timeEntries.id })
      .from(timeEntries)
      .where(and(eq(timeEntries.projectId, id), eq(timeEntries.status, "submitted")));
    if (pending.length) throw new AppError("Des temps sont en attente d'approbation : clôture impossible");
  }
  const [u] = await db.update(projects).set({ status: to }).where(eq(projects.id, id)).returning();
  await audit(db, ctx, "status", "project", id, { from: p.status, to });
  return u;
}

function assertOpen(p: Project) {
  if (!["draft", "active", "on_hold"].includes(p.status))
    throw new AppError("Le projet n'est pas ouvert (statut : " + p.status + ")");
}

/* ───────────── Tâches (WBS), budget, équipe, jalons ───────────── */

export async function addTask(
  db: DB,
  ctx: Ctx,
  projectId: string,
  input: { name: string; plannedHours?: number; assigneeId?: string | null; startDate?: string | null; endDate?: string | null; wbs?: string },
) {
  assertCan(ctx, "projects");
  const p = await getProjectRow(db, ctx, projectId);
  assertOpen(p);
  if (!input.name?.trim()) throw new AppError("Nom de tâche obligatoire");
  const count = await db.select({ id: projectTasks.id }).from(projectTasks).where(eq(projectTasks.projectId, projectId));
  const [t] = await db
    .insert(projectTasks)
    .values({
      projectId,
      wbs: input.wbs || String(count.length + 1),
      name: input.name.trim(),
      plannedHours: input.plannedHours ?? 0,
      assigneeId: input.assigneeId ?? null,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
    })
    .returning();
  return t;
}

export async function updateTaskProgress(db: DB, ctx: Ctx, taskId: string, progressPct: number) {
  assertCan(ctx, "projects");
  if (progressPct < 0 || progressPct > 100) throw new AppError("L'avancement doit être compris entre 0 et 100 %");
  const [task] = await db.select().from(projectTasks).where(eq(projectTasks.id, taskId));
  if (!task) throw notFound("Tâche");
  await getProjectRow(db, ctx, task.projectId);
  const status = progressPct >= 100 ? "done" : progressPct > 0 ? "in_progress" : "todo";
  const [u] = await db.update(projectTasks).set({ progressPct, status }).where(eq(projectTasks.id, taskId)).returning();
  return u;
}

export async function addBudgetLine(
  db: DB,
  ctx: Ctx,
  projectId: string,
  input: { category: BudgetCategory; description: string; plannedCost: number; plannedRevenue?: number },
) {
  assertCan(ctx, "projects");
  assertOpen(await getProjectRow(db, ctx, projectId));
  if (!(input.plannedCost >= 0) || (input.plannedRevenue ?? 0) < 0) throw new AppError("Montants budgétaires invalides");
  const [b] = await db
    .insert(projectBudgetLines)
    .values({ projectId, ...input, plannedRevenue: input.plannedRevenue ?? 0 })
    .returning();
  return b;
}

export async function deleteBudgetLine(db: DB, ctx: Ctx, lineId: string) {
  assertCan(ctx, "projects");
  const [b] = await db.select().from(projectBudgetLines).where(eq(projectBudgetLines.id, lineId));
  if (!b) throw notFound("Ligne budgétaire");
  assertOpen(await getProjectRow(db, ctx, b.projectId));
  await db.delete(projectBudgetLines).where(eq(projectBudgetLines.id, lineId));
}

export async function addMember(
  db: DB,
  ctx: Ctx,
  projectId: string,
  input: { employeeId: string; role?: string; costRate?: number; billRate?: number },
) {
  assertCan(ctx, "projects");
  assertOpen(await getProjectRow(db, ctx, projectId));
  const [emp] = await db
    .select()
    .from(employees)
    .where(and(eq(employees.id, input.employeeId), eq(employees.orgId, ctx.orgId)));
  if (!emp) throw notFound("Salarié");
  const values = {
    projectId,
    employeeId: emp.id,
    role: input.role || emp.position || "Consultant",
    costRate: input.costRate ?? emp.costRate,
    billRate: input.billRate ?? emp.billRate,
  };
  await db
    .insert(projectMembers)
    .values(values)
    .onConflictDoUpdate({
      target: [projectMembers.projectId, projectMembers.employeeId],
      set: { role: values.role, costRate: values.costRate, billRate: values.billRate },
    });
  return values;
}

export async function addMilestone(
  db: DB,
  ctx: Ctx,
  projectId: string,
  input: { name: string; amount: number; dueDate?: string | null },
) {
  assertCan(ctx, "projects");
  const p = await getProjectRow(db, ctx, projectId);
  assertOpen(p);
  if (!(input.amount > 0)) throw new AppError("Le montant du jalon doit être positif");
  const existing = await db.select().from(projectMilestones).where(eq(projectMilestones.projectId, projectId));
  const total = round3(existing.reduce((a, m) => a + m.amount, 0) + input.amount);
  if (p.billingMethod === "fixed_price" && total > p.contractValue + 0.0005)
    throw new AppError("Le total des jalons dépasse le montant du contrat");
  const [m] = await db.insert(projectMilestones).values({ projectId, ...input }).returning();
  return m;
}

export async function setMilestoneReady(db: DB, ctx: Ctx, milestoneId: string) {
  assertCan(ctx, "projects");
  const [m] = await db.select().from(projectMilestones).where(eq(projectMilestones.id, milestoneId));
  if (!m) throw notFound("Jalon");
  await getProjectRow(db, ctx, m.projectId);
  if (m.status !== "pending") throw new AppError("Ce jalon n'est plus en attente");
  const [u] = await db.update(projectMilestones).set({ status: "ready" }).where(eq(projectMilestones.id, milestoneId)).returning();
  return u;
}

/* ───────────── Temps & dépenses ───────────── */

export async function logTime(
  db: DB,
  ctx: Ctx,
  input: { projectId: string; employeeId: string; taskId?: string | null; date: string; hours: number; description?: string; billable?: boolean },
) {
  assertCan(ctx, "time");
  const p = await getProjectRow(db, ctx, input.projectId);
  if (p.status !== "active") throw new AppError("Les temps ne peuvent être saisis que sur un projet actif");
  if (!(input.hours > 0 && input.hours <= 24)) throw new AppError("Le nombre d'heures doit être compris entre 0 et 24");
  const [member] = await db
    .select()
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, input.projectId), eq(projectMembers.employeeId, input.employeeId)));
  if (!member) throw new AppError("Le collaborateur n'est pas affecté à ce projet");
  // Contrôle : pas plus de 24 h saisies par jour et par collaborateur.
  const sameDay = await db
    .select({ hours: timeEntries.hours })
    .from(timeEntries)
    .where(and(eq(timeEntries.employeeId, input.employeeId), eq(timeEntries.date, input.date)));
  if (sameDay.reduce((a, r) => a + r.hours, 0) + input.hours > 24)
    throw new AppError("Plus de 24 heures saisies sur cette journée");
  const [t] = await db
    .insert(timeEntries)
    .values({
      orgId: ctx.orgId,
      projectId: input.projectId,
      employeeId: input.employeeId,
      taskId: input.taskId ?? null,
      date: input.date,
      hours: round2(input.hours),
      description: input.description ?? null,
      billable: input.billable ?? true,
      costRate: member.costRate,
      billRate: member.billRate,
    })
    .returning();
  return t;
}

export async function logExpense(
  db: DB,
  ctx: Ctx,
  input: {
    projectId: string;
    employeeId?: string | null;
    date: string;
    category: "expense" | "material" | "subcontract";
    description: string;
    amount: number;
    billable?: boolean;
    markupPct?: number;
  },
) {
  assertCan(ctx, "time");
  const p = await getProjectRow(db, ctx, input.projectId);
  if (p.status !== "active") throw new AppError("Les dépenses ne peuvent être saisies que sur un projet actif");
  if (!(input.amount > 0)) throw new AppError("Le montant de la dépense doit être positif");
  if (!input.description?.trim()) throw new AppError("Description obligatoire");
  const [e] = await db
    .insert(expenses)
    .values({ ...input, orgId: ctx.orgId, billable: input.billable ?? true, markupPct: input.markupPct ?? 0 })
    .returning();
  return e;
}

type EntryStatus = "draft" | "submitted" | "approved" | "rejected";

async function transitionEntries(
  db: DB,
  ctx: Ctx,
  table: typeof timeEntries | typeof expenses,
  ids: string[],
  to: EntryStatus,
) {
  if (to === "approved" || to === "rejected") assertCan(ctx, "approve");
  else assertCan(ctx, "time");
  if (!ids.length) return 0;
  const rows = await db
    .select({ id: table.id, status: table.status, invoiceId: table.invoiceId })
    .from(table)
    .where(and(eq(table.orgId, ctx.orgId), inArray(table.id, ids)));
  if (rows.length !== ids.length) throw notFound("Saisie");
  for (const r of rows) {
    if (!ENTRY_TRANSITIONS[r.status].includes(to)) throw new AppError(`Transition impossible : ${r.status} → ${to}`);
  }
  const set: Record<string, unknown> = { status: to };
  if (table === timeEntries && to === "approved") Object.assign(set, { approvedBy: ctx.userId, approvedAt: new Date() });
  await db.update(table).set(set).where(inArray(table.id, ids));
  return rows.length;
}

export const submitTime = (db: DB, ctx: Ctx, ids: string[]) => transitionEntries(db, ctx, timeEntries, ids, "submitted");
export const approveTime = (db: DB, ctx: Ctx, ids: string[]) => transitionEntries(db, ctx, timeEntries, ids, "approved");
export const rejectTime = (db: DB, ctx: Ctx, ids: string[]) => transitionEntries(db, ctx, timeEntries, ids, "rejected");
export const submitExpenses = (db: DB, ctx: Ctx, ids: string[]) => transitionEntries(db, ctx, expenses, ids, "submitted");
export const approveExpenses = (db: DB, ctx: Ctx, ids: string[]) => transitionEntries(db, ctx, expenses, ids, "approved");
export const rejectExpenses = (db: DB, ctx: Ctx, ids: string[]) => transitionEntries(db, ctx, expenses, ids, "rejected");

/* ───────────── Lecture & indicateurs ───────────── */

export async function listProjects(db: DB, ctx: Ctx) {
  return db
    .select({ project: projects, customerName: customers.name })
    .from(projects)
    .leftJoin(customers, eq(customers.id, projects.customerId))
    .where(eq(projects.orgId, ctx.orgId))
    .orderBy(desc(projects.createdAt));
}

export async function getProject(db: DB, ctx: Ctx, id: string) {
  const project = await getProjectRow(db, ctx, id);
  const [customer] = project.customerId
    ? await db.select().from(customers).where(eq(customers.id, project.customerId))
    : [null];
  const tasks = await db.select().from(projectTasks).where(eq(projectTasks.projectId, id)).orderBy(asc(projectTasks.wbs));
  const budget = await db.select().from(projectBudgetLines).where(eq(projectBudgetLines.projectId, id));
  const members = await db
    .select({ member: projectMembers, firstName: employees.firstName, lastName: employees.lastName })
    .from(projectMembers)
    .innerJoin(employees, eq(employees.id, projectMembers.employeeId))
    .where(eq(projectMembers.projectId, id));
  const times = await db
    .select({ entry: timeEntries, firstName: employees.firstName, lastName: employees.lastName })
    .from(timeEntries)
    .innerJoin(employees, eq(employees.id, timeEntries.employeeId))
    .where(eq(timeEntries.projectId, id))
    .orderBy(desc(timeEntries.date));
  const exps = await db.select().from(expenses).where(eq(expenses.projectId, id)).orderBy(desc(expenses.date));
  const milestones = await db.select().from(projectMilestones).where(eq(projectMilestones.projectId, id)).orderBy(asc(projectMilestones.dueDate));
  const invoices = await db
    .select()
    .from(documents)
    .where(and(eq(documents.projectId, id), eq(documents.orgId, ctx.orgId)))
    .orderBy(desc(documents.issueDate));

  const invoicedHT = round3(
    invoices
      .filter((d) => d.status === "validated")
      .reduce((a, d) => a + (d.type === "credit_note" ? -d.totalHT : d.type === "invoice" ? d.totalHT : 0), 0),
  );

  const financials = computeProjectFinancials({
    billingMethod: project.billingMethod,
    contractValue: project.contractValue,
    budget: budget.map((b) => ({ category: b.category, plannedCost: b.plannedCost, plannedRevenue: b.plannedRevenue })),
    times: times.map(({ entry }) => ({
      hours: entry.hours,
      costRate: entry.costRate,
      billRate: entry.billRate,
      billable: entry.billable,
      status: entry.status,
      invoiced: !!entry.invoiceId,
    })),
    expenses: exps.map((e) => ({
      amount: e.amount,
      billable: e.billable,
      markupPct: e.markupPct,
      status: e.status,
      category: e.category,
      invoiced: !!e.invoiceId,
    })),
    tasks: tasks.map((t) => ({ plannedHours: t.plannedHours, progressPct: t.progressPct })),
    invoicedHT,
    startDate: project.startDate,
    endDate: project.endDate,
  });

  return { project, customer, tasks, budget, members, times, expenses: exps, milestones, invoices, financials };
}

/* ───────────── Facturation projet ───────────── */

/**
 * Régie (T&M) : génère une facture brouillon à partir des temps et dépenses approuvés,
 * facturables et non encore facturés (jusqu'à la date indiquée). Les saisies sont liées à la facture.
 */
export async function invoiceProjectTimeAndMaterials(db: DB, ctx: Ctx, projectId: string, upTo: string, vatRate = 19) {
  assertCan(ctx, "sales");
  const project = await getProjectRow(db, ctx, projectId);
  if (project.billingMethod !== "time_materials") throw new AppError("Ce projet est facturé au forfait (utilisez les jalons)");
  if (!project.customerId) throw new AppError("Le projet n'a pas de client");

  const times = await db
    .select({ entry: timeEntries, firstName: employees.firstName, lastName: employees.lastName, role: projectMembers.role })
    .from(timeEntries)
    .innerJoin(employees, eq(employees.id, timeEntries.employeeId))
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.projectId, timeEntries.projectId), eq(projectMembers.employeeId, timeEntries.employeeId)),
    )
    .where(
      and(
        eq(timeEntries.projectId, projectId),
        eq(timeEntries.status, "approved"),
        eq(timeEntries.billable, true),
        isNull(timeEntries.invoiceId),
      ),
    );
  const billableTimes = times.filter((t) => t.entry.date <= upTo);
  const exps = (
    await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.projectId, projectId), eq(expenses.status, "approved"), eq(expenses.billable, true), isNull(expenses.invoiceId)))
  ).filter((e) => e.date <= upTo);

  if (!billableTimes.length && !exps.length) throw new AppError("Aucun temps ni dépense facturable à facturer");

  // Regroupement des temps par collaborateur et taux horaire.
  const groups = new Map<string, { label: string; hours: number; rate: number }>();
  for (const t of billableTimes) {
    const key = `${t.entry.employeeId}|${t.entry.billRate}`;
    const g = groups.get(key) ?? { label: `${t.role ?? "Prestation"} — ${t.firstName} ${t.lastName}`, hours: 0, rate: t.entry.billRate };
    g.hours = round2(g.hours + t.entry.hours);
    groups.set(key, g);
  }
  const lines: DocLineInput[] = [...groups.values()].map((g) => ({
    description: `${g.label} (${project.code})`,
    quantity: g.hours,
    unit: "H",
    unitPrice: g.rate,
    vatRate,
  }));
  for (const e of exps) {
    lines.push({
      description: `Refacturation : ${e.description}`,
      quantity: 1,
      unit: "F",
      unitPrice: round3(e.amount * (1 + e.markupPct / 100)),
      vatRate,
    });
  }

  const invoice = await createDocument(db, ctx, {
    type: "invoice",
    customerId: project.customerId,
    issueDate: upTo,
    projectId,
    notes: `Projet ${project.code} — ${project.name} : prestations jusqu'au ${upTo}`,
    lines,
  });
  if (billableTimes.length)
    await db.update(timeEntries).set({ invoiceId: invoice.id }).where(inArray(timeEntries.id, billableTimes.map((t) => t.entry.id)));
  if (exps.length) await db.update(expenses).set({ invoiceId: invoice.id }).where(inArray(expenses.id, exps.map((e) => e.id)));
  await audit(db, ctx, "invoice_tm", "project", projectId, { invoiceId: invoice.id });
  return invoice;
}

/** Forfait : facture brouillon d'un jalon prêt à facturer. */
export async function invoiceMilestone(db: DB, ctx: Ctx, milestoneId: string, issueDate: string, vatRate = 19) {
  assertCan(ctx, "sales");
  const [m] = await db.select().from(projectMilestones).where(eq(projectMilestones.id, milestoneId));
  if (!m) throw notFound("Jalon");
  const project = await getProjectRow(db, ctx, m.projectId);
  if (m.status !== "ready") throw new AppError("Le jalon doit être « prêt à facturer »");
  if (!project.customerId) throw new AppError("Le projet n'a pas de client");
  const invoice = await createDocument(db, ctx, {
    type: "invoice",
    customerId: project.customerId,
    issueDate,
    projectId: project.id,
    notes: `Projet ${project.code} — jalon « ${m.name} »`,
    lines: [{ description: `${project.name} — ${m.name}`, quantity: 1, unit: "F", unitPrice: m.amount, vatRate }],
  });
  await db.update(projectMilestones).set({ status: "invoiced", invoiceId: invoice.id }).where(eq(projectMilestones.id, m.id));
  return invoice;
}

/** Temps en attente d'approbation (toutes affaires). */
export async function pendingApprovals(db: DB, ctx: Ctx) {
  const times = await db
    .select({ entry: timeEntries, firstName: employees.firstName, lastName: employees.lastName, projectCode: projects.code, projectName: projects.name })
    .from(timeEntries)
    .innerJoin(employees, eq(employees.id, timeEntries.employeeId))
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(and(eq(timeEntries.orgId, ctx.orgId), eq(timeEntries.status, "submitted")))
    .orderBy(asc(timeEntries.date));
  const exps = await db
    .select({ expense: expenses, projectCode: projects.code })
    .from(expenses)
    .innerJoin(projects, eq(projects.id, expenses.projectId))
    .where(and(eq(expenses.orgId, ctx.orgId), eq(expenses.status, "submitted")));
  return { times, expenses: exps };
}

export async function listTimeEntries(db: DB, ctx: Ctx, from: string, to: string) {
  const rows = await db
    .select({ entry: timeEntries, firstName: employees.firstName, lastName: employees.lastName, projectCode: projects.code, projectName: projects.name })
    .from(timeEntries)
    .innerJoin(employees, eq(employees.id, timeEntries.employeeId))
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(eq(timeEntries.orgId, ctx.orgId))
    .orderBy(desc(timeEntries.date));
  return rows.filter((r) => r.entry.date >= from && r.entry.date <= to);
}
