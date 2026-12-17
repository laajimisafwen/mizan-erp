import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import type { DB } from "@/db";
import {
  bookings,
  customers,
  documents,
  employees,
  expenseCategories,
  expenses,
  projectBudgetLines,
  projectMembers,
  projectMilestones,
  projectTasks,
  projects,
  resourceRequests,
  roles,
  timeEntries,
  type Project,
} from "@/db/schema";
import { canTransition, computeProjectFinancials, ENTRY_TRANSITIONS, type BudgetCategory } from "@/lib/project/profitability";
import { round2, round3 } from "@/lib/money";
import { AppError, addDays, assertCan, audit, nextSequence, notFound, type Ctx } from "./core";
import { createDocument, type DocLineInput } from "./sales";
import {
  actualsSummary,
  attachActualsToInvoice,
  postExpenseApproval,
  postMilestoneReady,
  postTimeApproval,
  unbilledActuals,
} from "./actuals";
import { defaultPriceList, rolePrice } from "./pricing";

export interface ProjectInput {
  name: string;
  customerId?: string | null;
  managerId?: string | null;
  description?: string | null;
  billingMethod: "time_materials" | "fixed_price";
  contractValue?: number;
  contractId?: string | null;
  costPriceListId?: string | null;
  salesPriceListId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

function validateProject(p: ProjectInput) {
  if (!p.name?.trim()) throw new AppError("Le nom du projet est obligatoire");
  if (p.startDate && p.endDate && p.endDate < p.startDate) throw new AppError("La date de fin doit être postérieure à la date de début");
  if ((p.contractValue ?? 0) < 0) throw new AppError("Montant du contrat invalide");
  if (p.billingMethod === "fixed_price" && !(p.contractValue && p.contractValue > 0))
    throw new AppError("Un projet au forfait doit avoir un montant de contrat");
}

export async function createProject(db: DB, ctx: Ctx, input: ProjectInput) {
  assertCan(ctx, "projects");
  validateProject(input);
  const seq = await nextSequence(db, ctx.orgId, "project");
  const year = (input.startDate ?? new Date().toISOString()).slice(0, 4);
  const costList = input.costPriceListId ?? (await defaultPriceList(db, ctx, "cost"))?.id ?? null;
  const salesList = input.salesPriceListId ?? (await defaultPriceList(db, ctx, "sales"))?.id ?? null;
  const [p] = await db
    .insert(projects)
    .values({
      ...input,
      costPriceListId: costList,
      salesPriceListId: salesList,
      name: input.name.trim(),
      orgId: ctx.orgId,
      code: `PRJ-${year}-${String(seq).padStart(3, "0")}`,
    })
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

export async function getProjectRow(db: DB, ctx: Ctx, id: string): Promise<Project> {
  const [p] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.orgId, ctx.orgId)));
  if (!p) throw notFound("Projet");
  return p;
}

export async function setProjectStatus(db: DB, ctx: Ctx, id: string, to: Project["status"]) {
  assertCan(ctx, "projects");
  const p = await getProjectRow(db, ctx, id);
  if (!canTransition(p.status, to)) throw new AppError(`Transition impossible : ${p.status} → ${to}`);
  if (to === "closed") {
    const pending = await db.select({ id: timeEntries.id }).from(timeEntries).where(and(eq(timeEntries.projectId, id), eq(timeEntries.status, "submitted")));
    if (pending.length) throw new AppError("Des temps sont en attente d'approbation : clôture impossible");
  }
  const [u] = await db.update(projects).set({ status: to }).where(eq(projects.id, id)).returning();
  await audit(db, ctx, "status", "project", id, { from: p.status, to });
  return u;
}

function assertOpen(p: Project) {
  if (!["draft", "active", "on_hold"].includes(p.status)) throw new AppError("Le projet n'est pas ouvert (statut : " + p.status + ")");
}

/* ───────────── WBS / planification ───────────── */

export async function addTask(
  db: DB,
  ctx: Ctx,
  projectId: string,
  input: {
    name: string;
    plannedHours?: number;
    assigneeId?: string | null;
    roleId?: string | null;
    predecessorId?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    wbs?: string;
  },
) {
  assertCan(ctx, "projects");
  const p = await getProjectRow(db, ctx, projectId);
  assertOpen(p);
  if (!input.name?.trim()) throw new AppError("Nom de tâche obligatoire");
  if (input.startDate && input.endDate && input.endDate < input.startDate) throw new AppError("Dates de tâche incohérentes");
  let start = input.startDate ?? null;
  let end = input.endDate ?? null;
  if (input.predecessorId) {
    const [pred] = await db.select().from(projectTasks).where(and(eq(projectTasks.id, input.predecessorId), eq(projectTasks.projectId, projectId)));
    if (!pred) throw notFound("Tâche prédécesseur");
    // Dépendance fin → début : la tâche démarre le lendemain de la fin du prédécesseur.
    if (pred.endDate && (!start || start <= pred.endDate)) {
      const duration = start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 86400000) : 0;
      start = addDays(pred.endDate, 1);
      end = end ? addDays(start, duration) : null;
    }
  }
  const count = await db.select({ id: projectTasks.id }).from(projectTasks).where(eq(projectTasks.projectId, projectId));
  const [t] = await db
    .insert(projectTasks)
    .values({
      projectId,
      wbs: input.wbs || String(count.length + 1),
      name: input.name.trim(),
      plannedHours: input.plannedHours ?? 0,
      assigneeId: input.assigneeId ?? null,
      roleId: input.roleId ?? null,
      predecessorId: input.predecessorId ?? null,
      startDate: start,
      endDate: end,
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

/* ───────────── Budget ───────────── */

export async function addBudgetLine(
  db: DB,
  ctx: Ctx,
  projectId: string,
  input: { category: BudgetCategory; description: string; plannedCost: number; plannedRevenue?: number },
) {
  assertCan(ctx, "projects");
  assertOpen(await getProjectRow(db, ctx, projectId));
  if (!(input.plannedCost >= 0) || (input.plannedRevenue ?? 0) < 0) throw new AppError("Montants budgétaires invalides");
  const [b] = await db.insert(projectBudgetLines).values({ projectId, ...input, plannedRevenue: input.plannedRevenue ?? 0 }).returning();
  return b;
}

export async function deleteBudgetLine(db: DB, ctx: Ctx, lineId: string) {
  assertCan(ctx, "projects");
  const [b] = await db.select().from(projectBudgetLines).where(eq(projectBudgetLines.id, lineId));
  if (!b) throw notFound("Ligne budgétaire");
  assertOpen(await getProjectRow(db, ctx, b.projectId));
  await db.delete(projectBudgetLines).where(eq(projectBudgetLines.id, lineId));
}

/* ───────────── Équipe ───────────── */

/**
 * Affecte une ressource. Taux : saisis > liste de prix du projet (par rôle) > fiche salarié
 * (le coût horaire de la fiche est synchronisé depuis la paie).
 */
export async function addMember(
  db: DB,
  ctx: Ctx,
  projectId: string,
  input: { employeeId: string; role?: string; roleId?: string | null; costRate?: number; billRate?: number },
) {
  assertCan(ctx, "projects");
  const p = await getProjectRow(db, ctx, projectId);
  assertOpen(p);
  const [emp] = await db.select().from(employees).where(and(eq(employees.id, input.employeeId), eq(employees.orgId, ctx.orgId)));
  if (!emp) throw notFound("Salarié");
  const roleId = input.roleId ?? emp.roleId ?? null;
  const [role] = roleId ? await db.select().from(roles).where(eq(roles.id, roleId)) : [null];
  const costFromList = await rolePrice(db, ctx, "cost", roleId, p.costPriceListId);
  const salesFromList = await rolePrice(db, ctx, "sales", roleId, p.salesPriceListId);
  const values = {
    projectId,
    employeeId: emp.id,
    roleId,
    role: input.role || role?.name || emp.position || "Consultant",
    costRate: input.costRate ?? (emp.costRate > 0 ? emp.costRate : costFromList ?? 0),
    billRate: input.billRate ?? salesFromList ?? emp.billRate,
  };
  await db
    .insert(projectMembers)
    .values(values)
    .onConflictDoUpdate({
      target: [projectMembers.projectId, projectMembers.employeeId],
      set: { role: values.role, roleId: values.roleId, costRate: values.costRate, billRate: values.billRate },
    });
  return values;
}

/* ───────────── Jalons ───────────── */

export async function addMilestone(db: DB, ctx: Ctx, projectId: string, input: { name: string; amount: number; dueDate?: string | null }) {
  assertCan(ctx, "projects");
  const p = await getProjectRow(db, ctx, projectId);
  assertOpen(p);
  if (!(input.amount > 0)) throw new AppError("Le montant du jalon doit être positif");
  const existing = await db.select().from(projectMilestones).where(eq(projectMilestones.projectId, projectId));
  const total = round3(existing.reduce((a, m) => a + m.amount, 0) + input.amount);
  if (p.billingMethod === "fixed_price" && total > p.contractValue + 0.0005) throw new AppError("Le total des jalons dépasse le montant du contrat");
  const [m] = await db.insert(projectMilestones).values({ projectId, ...input }).returning();
  return m;
}

/** Jalon prêt à facturer → vente non facturée dans les réels. */
export async function setMilestoneReady(db: DB, ctx: Ctx, milestoneId: string, date = new Date().toISOString().slice(0, 10)) {
  assertCan(ctx, "projects");
  const [m] = await db.select().from(projectMilestones).where(eq(projectMilestones.id, milestoneId));
  if (!m) throw notFound("Jalon");
  await getProjectRow(db, ctx, m.projectId);
  if (m.status !== "pending") throw new AppError("Ce jalon n'est plus en attente");
  const [u] = await db.update(projectMilestones).set({ status: "ready" }).where(eq(projectMilestones.id, milestoneId)).returning();
  await postMilestoneReady(db, ctx, milestoneId, date);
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
  const sameDay = await db
    .select({ hours: timeEntries.hours })
    .from(timeEntries)
    .where(and(eq(timeEntries.employeeId, input.employeeId), eq(timeEntries.date, input.date)));
  if (sameDay.reduce((a, r) => a + r.hours, 0) + input.hours > 24) throw new AppError("Plus de 24 heures saisies sur cette journée");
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

/**
 * Feuille de temps hebdomadaire : une ligne (projet, tâche) × 7 jours.
 * Les saisies existantes en brouillon de la semaine sont remplacées ; les soumises/approuvées sont conservées.
 */
export async function saveWeeklyTimesheet(
  db: DB,
  ctx: Ctx,
  input: { employeeId: string; weekStart: string; rows: { projectId: string; taskId?: string | null; hours: number[]; billable?: boolean }[]; submit?: boolean },
) {
  assertCan(ctx, "time");
  const days = Array.from({ length: 7 }, (_, i) => addDays(input.weekStart, i));
  const existing = await db
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.orgId, ctx.orgId), eq(timeEntries.employeeId, input.employeeId), gte(timeEntries.date, days[0]), lte(timeEntries.date, days[6])));
  const drafts = existing.filter((e) => e.status === "draft" || e.status === "rejected");
  if (drafts.length) await db.delete(timeEntries).where(inArray(timeEntries.id, drafts.map((d) => d.id)));
  const created: string[] = [];
  for (const row of input.rows) {
    for (let i = 0; i < 7; i++) {
      const h = row.hours[i] ?? 0;
      if (h > 0) {
        const t = await logTime(db, ctx, { projectId: row.projectId, employeeId: input.employeeId, taskId: row.taskId ?? null, date: days[i], hours: h, billable: row.billable ?? true });
        created.push(t.id);
      }
    }
  }
  if (input.submit && created.length) await submitTime(db, ctx, created);
  return { created: created.length, total: round2(input.rows.reduce((a, r) => a + r.hours.reduce((x, y) => x + (y || 0), 0), 0)) };
}

export async function weekTimesheet(db: DB, ctx: Ctx, employeeId: string, weekStart: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const entries = await db
    .select({ e: timeEntries, projectCode: projects.code, projectName: projects.name })
    .from(timeEntries)
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(and(eq(timeEntries.orgId, ctx.orgId), eq(timeEntries.employeeId, employeeId), gte(timeEntries.date, days[0]), lte(timeEntries.date, days[6])));
  const rows = new Map<string, { projectId: string; taskId: string | null; projectCode: string; projectName: string; hours: number[]; statuses: Set<string> }>();
  for (const { e, projectCode, projectName } of entries) {
    const key = `${e.projectId}|${e.taskId ?? ""}`;
    const r = rows.get(key) ?? { projectId: e.projectId, taskId: e.taskId, projectCode, projectName, hours: [0, 0, 0, 0, 0, 0, 0], statuses: new Set<string>() };
    r.hours[days.indexOf(e.date)] = round2(r.hours[days.indexOf(e.date)] + e.hours);
    r.statuses.add(e.status);
    rows.set(key, r);
  }
  return { days, rows: [...rows.values()].map((r) => ({ ...r, statuses: [...r.statuses] })) };
}

export async function logExpense(
  db: DB,
  ctx: Ctx,
  input: {
    projectId: string;
    employeeId?: string | null;
    date: string;
    category?: "expense" | "material" | "subcontract";
    categoryId?: string | null;
    description: string;
    amount: number;
    billable?: boolean;
    markupPct?: number;
    reimbursable?: boolean;
  },
) {
  assertCan(ctx, "time");
  const p = await getProjectRow(db, ctx, input.projectId);
  if (p.status !== "active") throw new AppError("Les dépenses ne peuvent être saisies que sur un projet actif");
  if (!(input.amount > 0)) throw new AppError("Le montant de la dépense doit être positif");
  if (!input.description?.trim()) throw new AppError("Description obligatoire");
  if (input.reimbursable && !input.employeeId) throw new AppError("Une note de frais remboursable doit indiquer le salarié");
  let category = input.category ?? "expense";
  let markup = input.markupPct;
  if (input.categoryId) {
    const [c] = await db.select().from(expenseCategories).where(and(eq(expenseCategories.id, input.categoryId), eq(expenseCategories.orgId, ctx.orgId)));
    if (!c) throw notFound("Catégorie de dépense");
    category = c.budgetCategory;
    markup = markup ?? c.defaultMarkupPct;
  }
  const [e] = await db
    .insert(expenses)
    .values({
      orgId: ctx.orgId,
      projectId: input.projectId,
      employeeId: input.employeeId ?? null,
      date: input.date,
      category,
      categoryId: input.categoryId ?? null,
      description: input.description.trim(),
      amount: round3(input.amount),
      billable: input.billable ?? true,
      markupPct: markup ?? 0,
      reimbursable: !!input.reimbursable,
    })
    .returning();
  return e;
}

type EntryStatus = "draft" | "submitted" | "approved" | "rejected";

async function transitionEntries(db: DB, ctx: Ctx, table: typeof timeEntries | typeof expenses, ids: string[], to: EntryStatus) {
  if (to === "approved" || to === "rejected") assertCan(ctx, "approve");
  else assertCan(ctx, "time");
  if (!ids.length) return 0;
  const rows = await db
    .select({ id: table.id, status: table.status })
    .from(table)
    .where(and(eq(table.orgId, ctx.orgId), inArray(table.id, ids)));
  if (rows.length !== ids.length) throw notFound("Saisie");
  for (const r of rows) {
    if (!ENTRY_TRANSITIONS[r.status].includes(to)) throw new AppError(`Transition impossible : ${r.status} → ${to}`);
  }
  const set: Record<string, unknown> = { status: to };
  if (table === timeEntries && to === "approved") Object.assign(set, { approvedBy: ctx.userId, approvedAt: new Date() });
  await db.update(table).set(set).where(inArray(table.id, ids));
  if (to === "approved") {
    if (table === timeEntries) await postTimeApproval(db, ctx, ids);
    else await postExpenseApproval(db, ctx, ids);
  }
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
  const [customer] = project.customerId ? await db.select().from(customers).where(eq(customers.id, project.customerId)) : [null];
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
  const invoices = await db.select().from(documents).where(and(eq(documents.projectId, id), eq(documents.orgId, ctx.orgId))).orderBy(desc(documents.issueDate));
  const requests = await db
    .select({ r: resourceRequests, roleName: roles.name })
    .from(resourceRequests)
    .leftJoin(roles, eq(roles.id, resourceRequests.roleId))
    .where(eq(resourceRequests.projectId, id));
  const projectBookings = await db
    .select({ b: bookings, firstName: employees.firstName, lastName: employees.lastName })
    .from(bookings)
    .innerJoin(employees, eq(employees.id, bookings.employeeId))
    .where(eq(bookings.projectId, id));
  const actuals = await actualsSummary(db, id);

  const financials = computeProjectFinancials({
    billingMethod: project.billingMethod,
    contractValue: project.contractValue,
    budget: budget.map((b) => ({ category: b.category, plannedCost: b.plannedCost, plannedRevenue: b.plannedRevenue })),
    times: times.map(({ entry }) => ({ hours: entry.hours, costRate: entry.costRate, billRate: entry.billRate, billable: entry.billable, status: entry.status, invoiced: !!entry.invoiceId })),
    expenses: exps.map((e) => ({ amount: e.amount, billable: e.billable, markupPct: e.markupPct, status: e.status, category: e.category, invoiced: !!e.invoiceId })),
    tasks: tasks.map((t) => ({ plannedHours: t.plannedHours, progressPct: t.progressPct })),
    invoicedHT: actuals.billed,
    extraCost: actuals.payrollAdjustment,
    startDate: project.startDate,
    endDate: project.endDate,
  });

  return { project, customer, tasks, budget, members, times, expenses: exps, milestones, invoices, requests, bookings: projectBookings, actuals, financials };
}

/* ───────────── Facturation projet : propositions de facture ───────────── */

/**
 * Proposition de facture : reprend les ventes non facturées (temps, dépenses, jalons prêts)
 * jusqu'à une date et crée une facture brouillon dans l'application Facturation.
 */
export async function createInvoiceProposal(
  db: DB,
  ctx: Ctx,
  projectId: string,
  upTo: string,
  opts: { vatRate?: number; actualIds?: string[] } = {},
) {
  assertCan(ctx, "sales");
  const project = await getProjectRow(db, ctx, projectId);
  if (!project.customerId) throw new AppError("Le projet n'a pas de client");
  const all = await unbilledActuals(db, ctx, projectId);
  const acts = opts.actualIds ? all.filter(({ a }) => opts.actualIds!.includes(a.id)) : all.filter(({ a }) => a.date <= upTo);
  if (!acts.length) throw new AppError("Aucune vente non facturée à facturer pour ce projet");
  const vatRate = opts.vatRate ?? 19;

  const members = await db
    .select({ m: projectMembers, firstName: employees.firstName, lastName: employees.lastName })
    .from(projectMembers)
    .innerJoin(employees, eq(employees.id, projectMembers.employeeId))
    .where(eq(projectMembers.projectId, projectId));
  const groups = new Map<string, { label: string; qty: number; price: number; unit: string }>();
  const lines: DocLineInput[] = [];
  for (const { a } of acts) {
    if (a.transactionClass === "time") {
      const key = `${a.employeeId}|${a.unitPrice}`;
      const mem = members.find((x) => x.m.employeeId === a.employeeId);
      const g = groups.get(key) ?? { label: `${mem?.m.role ?? "Prestation"} — ${mem ? `${mem.firstName} ${mem.lastName}` : ""}`, qty: 0, price: a.unitPrice, unit: "H" };
      g.qty = round2(g.qty + a.quantity);
      groups.set(key, g);
    } else if (a.transactionClass === "expense") {
      lines.push({ description: `Refacturation : ${a.description}`, quantity: 1, unit: "F", unitPrice: a.amount, vatRate });
    } else {
      lines.push({ description: `${project.name} — ${a.description}`, quantity: 1, unit: "F", unitPrice: a.amount, vatRate });
    }
  }
  const timeLines = [...groups.values()].map((g) => ({ description: `${g.label} (${project.code})`, quantity: g.qty, unit: g.unit, unitPrice: g.price, vatRate }));
  const invoice = await createDocument(db, ctx, {
    type: "invoice",
    customerId: project.customerId,
    issueDate: upTo,
    projectId,
    notes: `Projet ${project.code} — ${project.name} : facturation jusqu'au ${upTo}`,
    lines: [...timeLines, ...lines],
  });
  await attachActualsToInvoice(db, acts.map(({ a }) => a.id), invoice.id);
  await audit(db, ctx, "invoice_proposal", "project", projectId, { invoiceId: invoice.id });
  return invoice;
}

/** Régie : facture des temps et dépenses approuvés (compatibilité). */
export async function invoiceProjectTimeAndMaterials(db: DB, ctx: Ctx, projectId: string, upTo: string, vatRate = 19) {
  const project = await getProjectRow(db, ctx, projectId);
  if (project.billingMethod !== "time_materials") throw new AppError("Ce projet est facturé au forfait (utilisez les jalons)");
  const acts = (await unbilledActuals(db, ctx, projectId)).filter(({ a }) => a.transactionClass !== "milestone" && a.date <= upTo);
  if (!acts.length) throw new AppError("Aucun temps ni dépense facturable à facturer");
  return createInvoiceProposal(db, ctx, projectId, upTo, { vatRate, actualIds: acts.map(({ a }) => a.id) });
}

/** Forfait : facture d'un jalon prêt à facturer. */
export async function invoiceMilestone(db: DB, ctx: Ctx, milestoneId: string, issueDate: string, vatRate = 19) {
  assertCan(ctx, "sales");
  const [m] = await db.select().from(projectMilestones).where(eq(projectMilestones.id, milestoneId));
  if (!m) throw notFound("Jalon");
  await getProjectRow(db, ctx, m.projectId);
  if (m.status !== "ready") throw new AppError("Le jalon doit être « prêt à facturer »");
  const acts = (await unbilledActuals(db, ctx, m.projectId)).filter(({ a }) => a.transactionClass === "milestone" && a.sourceId === m.id);
  return createInvoiceProposal(db, ctx, m.projectId, issueDate, { vatRate, actualIds: acts.map(({ a }) => a.id) });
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
  return db
    .select({ entry: timeEntries, firstName: employees.firstName, lastName: employees.lastName, projectCode: projects.code, projectName: projects.name })
    .from(timeEntries)
    .innerJoin(employees, eq(employees.id, timeEntries.employeeId))
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(and(eq(timeEntries.orgId, ctx.orgId), gte(timeEntries.date, from), lte(timeEntries.date, to)))
    .orderBy(desc(timeEntries.date));
}

export async function listAllExpenses(db: DB, ctx: Ctx) {
  return db
    .select({ expense: expenses, projectCode: projects.code, firstName: employees.firstName, lastName: employees.lastName })
    .from(expenses)
    .innerJoin(projects, eq(projects.id, expenses.projectId))
    .leftJoin(employees, eq(employees.id, expenses.employeeId))
    .where(eq(expenses.orgId, ctx.orgId))
    .orderBy(desc(expenses.date));
}

