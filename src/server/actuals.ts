/**
 * Comptabilisation des réels projet (modèle Project Operations) :
 *  - approbation d'un temps / d'une dépense → réel de COÛT + réel de VENTE NON FACTURÉE (si facturable, en régie)
 *  - jalon prêt à facturer → vente non facturée
 *  - facture validée dans l'application Facturation → extourne de la vente non facturée + VENTE FACTURÉE
 *  - synchronisation de la paie → ajustement du coût standard au coût réel
 */
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  documents,
  expenses,
  organizations,
  projectActuals,
  projectMilestones,
  projects,
  syncLog,
  timeEntries,
  type Document,
} from "@/db/schema";
import { round3 } from "@/lib/money";
import type { Ctx } from "./core";

type Actual = typeof projectActuals.$inferInsert;

export async function postActuals(db: DB, rows: Actual[]) {
  const valid = rows.filter((r) => Math.abs(Number(r.amount)) > 0.0005 || r.type === "cost");
  if (valid.length) await db.insert(projectActuals).values(valid);
}

export async function syncEnabled(db: DB, orgId: string, key: keyof NonNullable<typeof organizations.$inferSelect["syncSettings"]>) {
  const [org] = await db.select({ s: organizations.syncSettings }).from(organizations).where(eq(organizations.id, orgId));
  return org?.s?.[key] !== false;
}

export async function logSync(
  db: DB,
  orgId: string,
  entry: { link: string; source: "facture" | "paie" | "projets"; target: "facture" | "paie" | "projets"; message: string; count?: number; status?: "success" | "warning" | "error" },
) {
  await db.insert(syncLog).values({ orgId, status: entry.status ?? "success", count: entry.count ?? 0, ...entry });
}

/** Réels générés à l'approbation de temps. */
export async function postTimeApproval(db: DB, ctx: Ctx, entryIds: string[]) {
  if (!entryIds.length) return;
  const rows = await db
    .select({ e: timeEntries, billing: projects.billingMethod })
    .from(timeEntries)
    .innerJoin(projects, eq(projects.id, timeEntries.projectId))
    .where(inArray(timeEntries.id, entryIds));
  const acts: Actual[] = [];
  for (const { e, billing } of rows) {
    acts.push({
      orgId: ctx.orgId, projectId: e.projectId, type: "cost", transactionClass: "time", sourceId: e.id, employeeId: e.employeeId,
      date: e.date, quantity: e.hours, unitPrice: e.costRate, amount: round3(e.hours * e.costRate), description: e.description ?? "Temps",
    });
    if (e.billable && billing === "time_materials") {
      acts.push({
        orgId: ctx.orgId, projectId: e.projectId, type: "unbilled_sales", transactionClass: "time", sourceId: e.id, employeeId: e.employeeId,
        date: e.date, quantity: e.hours, unitPrice: e.billRate, amount: round3(e.hours * e.billRate), description: e.description ?? "Temps",
      });
    }
  }
  await postActuals(db, acts);
}

/** Réels générés à l'approbation de dépenses. */
export async function postExpenseApproval(db: DB, ctx: Ctx, expenseIds: string[]) {
  if (!expenseIds.length) return;
  const rows = await db
    .select({ e: expenses, billing: projects.billingMethod })
    .from(expenses)
    .innerJoin(projects, eq(projects.id, expenses.projectId))
    .where(inArray(expenses.id, expenseIds));
  const acts: Actual[] = [];
  for (const { e, billing } of rows) {
    acts.push({
      orgId: ctx.orgId, projectId: e.projectId, type: "cost", transactionClass: "expense", sourceId: e.id, employeeId: e.employeeId,
      date: e.date, quantity: 1, unitPrice: e.amount, amount: e.amount, description: e.description,
    });
    if (e.billable && billing === "time_materials") {
      const price = round3(e.amount * (1 + e.markupPct / 100));
      acts.push({
        orgId: ctx.orgId, projectId: e.projectId, type: "unbilled_sales", transactionClass: "expense", sourceId: e.id, employeeId: e.employeeId,
        date: e.date, quantity: 1, unitPrice: price, amount: price, description: e.description,
      });
    }
  }
  await postActuals(db, acts);
}

export async function postMilestoneReady(db: DB, ctx: Ctx, milestoneId: string, date: string) {
  const [m] = await db.select().from(projectMilestones).where(eq(projectMilestones.id, milestoneId));
  if (!m) return;
  await postActuals(db, [
    { orgId: ctx.orgId, projectId: m.projectId, type: "unbilled_sales", transactionClass: "milestone", sourceId: m.id, date, quantity: 1, unitPrice: m.amount, amount: m.amount, description: m.name },
  ]);
}

/** Ventes non facturées disponibles pour une proposition de facture. */
export async function unbilledActuals(db: DB, ctx: Ctx, projectId?: string) {
  const conds = [eq(projectActuals.orgId, ctx.orgId), eq(projectActuals.type, "unbilled_sales"), eq(projectActuals.reversed, false), isNull(projectActuals.invoiceId)];
  if (projectId) conds.push(eq(projectActuals.projectId, projectId));
  return db
    .select({ a: projectActuals, projectCode: projects.code, projectName: projects.name, customerId: projects.customerId })
    .from(projectActuals)
    .innerJoin(projects, eq(projects.id, projectActuals.projectId))
    .where(and(...conds))
    .orderBy(projectActuals.date);
}

/** Lie des ventes non facturées à une facture brouillon (proposition de facture). */
export async function attachActualsToInvoice(db: DB, actualIds: string[], invoiceId: string) {
  if (!actualIds.length) return;
  await db.update(projectActuals).set({ invoiceId }).where(inArray(projectActuals.id, actualIds));
  const acts = await db.select().from(projectActuals).where(inArray(projectActuals.id, actualIds));
  const timeIds = acts.filter((a) => a.transactionClass === "time" && a.sourceId).map((a) => a.sourceId!);
  const expIds = acts.filter((a) => a.transactionClass === "expense" && a.sourceId).map((a) => a.sourceId!);
  const msIds = acts.filter((a) => a.transactionClass === "milestone" && a.sourceId).map((a) => a.sourceId!);
  if (timeIds.length) await db.update(timeEntries).set({ invoiceId }).where(inArray(timeEntries.id, timeIds));
  if (expIds.length) await db.update(expenses).set({ invoiceId }).where(inArray(expenses.id, expIds));
  if (msIds.length) await db.update(projectMilestones).set({ status: "invoiced", invoiceId }).where(inArray(projectMilestones.id, msIds));
}

/** Suppression d'une facture brouillon : les ventes redeviennent disponibles. */
export async function releaseInvoiceActuals(db: DB, invoiceId: string) {
  await db.update(projectActuals).set({ invoiceId: null }).where(and(eq(projectActuals.invoiceId, invoiceId), eq(projectActuals.reversed, false)));
  await db.update(timeEntries).set({ invoiceId: null }).where(eq(timeEntries.invoiceId, invoiceId));
  await db.update(expenses).set({ invoiceId: null }).where(eq(expenses.invoiceId, invoiceId));
  await db.update(projectMilestones).set({ status: "ready", invoiceId: null }).where(eq(projectMilestones.invoiceId, invoiceId));
}

/**
 * Synchronisation Facturation → Projets : à la validation d'une facture (ou d'un avoir) liée à un projet,
 * la vente non facturée est extournée et une vente facturée est comptabilisée.
 */
export async function onInvoiceValidated(db: DB, ctx: Ctx, doc: Document) {
  if (!doc.projectId || !(await syncEnabled(db, ctx.orgId, "invoiceStatusToProjects"))) return;
  const linked = await db
    .select()
    .from(projectActuals)
    .where(and(eq(projectActuals.invoiceId, doc.id), eq(projectActuals.type, "unbilled_sales"), eq(projectActuals.reversed, false)));
  const acts: Actual[] = [];
  if (doc.type === "credit_note") {
    acts.push({ orgId: ctx.orgId, projectId: doc.projectId, type: "billed_sales", transactionClass: "milestone", sourceId: doc.id, date: doc.issueDate, quantity: 1, unitPrice: -doc.totalHT, amount: -doc.totalHT, description: `Avoir ${doc.number}`, invoiceId: doc.id });
  } else if (linked.length) {
    for (const a of linked) {
      acts.push({ ...a, id: undefined, createdAt: undefined, amount: -a.amount, unitPrice: -a.unitPrice, reversed: true, description: `Extourne — facture ${doc.number}` });
      acts.push({ ...a, id: undefined, createdAt: undefined, type: "billed_sales", date: doc.issueDate, description: `${a.description ?? ""} — facture ${doc.number}` });
    }
    await db.update(projectActuals).set({ reversed: true }).where(inArray(projectActuals.id, linked.map((l) => l.id)));
  } else {
    acts.push({ orgId: ctx.orgId, projectId: doc.projectId, type: "billed_sales", transactionClass: "milestone", sourceId: doc.id, date: doc.issueDate, quantity: 1, unitPrice: doc.totalHT, amount: doc.totalHT, description: `Facture ${doc.number}`, invoiceId: doc.id });
  }
  await postActuals(db, acts);
  await logSync(db, ctx.orgId, {
    link: "invoiceStatusToProjects",
    source: "facture",
    target: "projets",
    message: `${doc.type === "credit_note" ? "Avoir" : "Facture"} ${doc.number} comptabilisé(e) en vente facturée sur le projet`,
    count: Math.max(1, linked.length),
  });
}

/** Synthèse des réels d'un projet. */
export async function actualsSummary(db: DB, projectId: string) {
  const rows = await db
    .select({ type: projectActuals.type, cls: projectActuals.transactionClass, total: sql<string>`coalesce(sum(${projectActuals.amount}),0)` })
    .from(projectActuals)
    .where(eq(projectActuals.projectId, projectId))
    .groupBy(projectActuals.type, projectActuals.transactionClass);
  const get = (type: string, cls?: string) =>
    round3(rows.filter((r) => r.type === type && (!cls || r.cls === cls)).reduce((a, r) => a + Number(r.total), 0));
  return {
    cost: get("cost"),
    costTime: get("cost", "time"),
    costExpense: get("cost", "expense"),
    payrollAdjustment: get("cost", "payroll_adjustment"),
    unbilled: get("unbilled_sales"),
    billed: get("billed_sales"),
  };
}

export async function listActuals(db: DB, ctx: Ctx, projectId?: string, limit = 300) {
  const conds = [eq(projectActuals.orgId, ctx.orgId)];
  if (projectId) conds.push(eq(projectActuals.projectId, projectId));
  return db
    .select({ a: projectActuals, projectCode: projects.code, invoiceNumber: documents.number })
    .from(projectActuals)
    .innerJoin(projects, eq(projects.id, projectActuals.projectId))
    .leftJoin(documents, eq(documents.id, projectActuals.invoiceId))
    .where(and(...conds))
    .orderBy(desc(projectActuals.date), desc(projectActuals.createdAt))
    .limit(limit);
}
