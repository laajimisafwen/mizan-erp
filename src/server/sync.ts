/**
 * Synchronisation entre les trois applications (Facturation · Paie & RH · Projets).
 *
 * Liens disponibles (activables un par un dans « Synchronisation ») :
 *  - sharedCustomers        Facturation ⇄ Projets   : un seul référentiel clients
 *  - employeesAsResources   Paie → Projets          : les salariés sont les ressources des projets
 *  - payrollCostRates       Paie → Projets          : coût horaire réel (coût employeur / heures) → fiche ressource et équipes
 *  - payrollCostToProjects  Paie → Projets          : ajustement du coût standard au coût réel de la paie, au prorata des heures
 *  - projectInvoices        Projets → Facturation   : propositions de facture créées dans la Facturation
 *  - invoiceStatusToProjects Facturation → Projets  : facture validée = vente facturée dans les réels
 *  - overtimeToPayroll      Projets → Paie          : heures sup. des feuilles de temps → bulletin
 *  - expensesToPayroll      Projets → Paie          : notes de frais remboursables → bulletin
 *  - leavesToPayroll        RH → Paie               : congés sans solde → absences
 */
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  customers,
  employees,
  organizations,
  payrollRuns,
  payslips,
  projectActuals,
  projectMembers,
  projects,
  syncLog,
  timeEntries,
  type SyncSettings,
} from "@/db/schema";
import { round2, round3 } from "@/lib/money";
import type { PayslipResult } from "@/lib/tax/payroll";
import { assertCan, audit, type Ctx } from "./core";
import { logSync, postActuals, syncEnabled } from "./actuals";

export const SYNC_LINKS: { key: keyof SyncSettings; label: string; source: "facture" | "paie" | "projets"; target: "facture" | "paie" | "projets"; description: string }[] = [
  { key: "sharedCustomers", label: "Clients partagés", source: "facture", target: "projets", description: "Un seul fichier clients pour les factures, devis projet, contrats et projets." },
  { key: "employeesAsResources", label: "Salariés = ressources", source: "paie", target: "projets", description: "Les salariés actifs de la paie sont les ressources réservables sur les projets." },
  { key: "payrollCostRates", label: "Coût horaire réel", source: "paie", target: "projets", description: "Le coût employeur du dernier bulletin validé ÷ heures mensuelles met à jour le coût horaire des ressources." },
  { key: "payrollCostToProjects", label: "Coût réel de la paie", source: "paie", target: "projets", description: "Après validation d'une paie, l'écart coût réel − coût standard est imputé aux projets au prorata des heures." },
  { key: "projectInvoices", label: "Factures projet", source: "projets", target: "facture", description: "Les propositions de facture des projets créent des factures dans la Facturation." },
  { key: "invoiceStatusToProjects", label: "Ventes facturées", source: "facture", target: "projets", description: "Une facture validée extourne la vente non facturée et comptabilise la vente facturée." },
  { key: "overtimeToPayroll", label: "Heures supplémentaires", source: "projets", target: "paie", description: "Les heures approuvées au-delà de l'horaire mensuel sont reprises en heures sup. sur le bulletin." },
  { key: "expensesToPayroll", label: "Notes de frais", source: "projets", target: "paie", description: "Les notes de frais remboursables approuvées sont remboursées sur le bulletin (non imposable)." },
  { key: "leavesToPayroll", label: "Congés sans solde", source: "paie", target: "paie", description: "Les congés sans solde approuvés deviennent des jours d'absence sur le bulletin." },
];

export async function getSyncSettings(db: DB, ctx: Ctx): Promise<Required<SyncSettings>> {
  const [org] = await db.select({ s: organizations.syncSettings }).from(organizations).where(eq(organizations.id, ctx.orgId));
  return Object.fromEntries(SYNC_LINKS.map((l) => [l.key, org?.s?.[l.key] !== false])) as Required<SyncSettings>;
}

export async function updateSyncSettings(db: DB, ctx: Ctx, settings: SyncSettings) {
  assertCan(ctx, "settings");
  await db.update(organizations).set({ syncSettings: settings }).where(eq(organizations.id, ctx.orgId));
  await audit(db, ctx, "update", "sync_settings", ctx.orgId, settings as Record<string, unknown>);
}

/** Heures mensuelles de référence d'un salarié (régime 40 h ou 48 h). */
export const monthlyHours = (weeklyHours: number) => (weeklyHours * 52) / 12;

/**
 * Paie → Projets : coût horaire réel = coût employeur du dernier bulletin validé / heures mensuelles.
 * Met à jour la fiche ressource et les taux de coût des équipes des projets ouverts (saisies futures).
 */
export async function syncPayrollCostRates(db: DB, ctx: Ctx) {
  if (!(await syncEnabled(db, ctx.orgId, "payrollCostRates"))) return 0;
  const runs = await db
    .select()
    .from(payrollRuns)
    .where(and(eq(payrollRuns.orgId, ctx.orgId), inArray(payrollRuns.status, ["validated", "paid"])))
    .orderBy(desc(payrollRuns.year), desc(payrollRuns.month));
  if (!runs.length) return 0;
  const slips = await db.select().from(payslips).where(eq(payslips.runId, runs[0].id));
  const emps = await db.select().from(employees).where(eq(employees.orgId, ctx.orgId));
  const open = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.orgId, ctx.orgId), inArray(projects.status, ["draft", "active", "on_hold"])));
  let n = 0;
  for (const s of slips) {
    const e = emps.find((x) => x.id === s.employeeId);
    if (!e) continue;
    const rate = round3(s.employerCost / monthlyHours(e.weeklyHours));
    if (Math.abs(rate - e.costRate) < 0.0005) continue;
    await db.update(employees).set({ costRate: rate }).where(eq(employees.id, e.id));
    if (open.length) {
      await db
        .update(projectMembers)
        .set({ costRate: rate })
        .where(and(eq(projectMembers.employeeId, e.id), inArray(projectMembers.projectId, open.map((p) => p.id))));
    }
    n++;
  }
  if (n) await logSync(db, ctx.orgId, { link: "payrollCostRates", source: "paie", target: "projets", message: `Coûts horaires mis à jour depuis la paie ${String(runs[0].month).padStart(2, "0")}/${runs[0].year}`, count: n });
  return n;
}

/**
 * Paie → Projets : pour une paie validée, imputation du coût réel aux projets au prorata des heures
 * approuvées du mois, et comptabilisation de l'écart avec le coût standard déjà enregistré.
 * Idempotent : les ajustements précédents de la même paie sont remplacés.
 */
export async function allocatePayrollToProjects(db: DB, ctx: Ctx, runId: string) {
  if (!(await syncEnabled(db, ctx.orgId, "payrollCostToProjects"))) return { adjustments: 0, total: 0 };
  const [run] = await db.select().from(payrollRuns).where(and(eq(payrollRuns.id, runId), eq(payrollRuns.orgId, ctx.orgId)));
  if (!run || run.status === "draft") return { adjustments: 0, total: 0 };
  const start = `${run.year}-${String(run.month).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(run.year, run.month, 0)).toISOString().slice(0, 10);
  await db.delete(projectActuals).where(and(eq(projectActuals.orgId, ctx.orgId), eq(projectActuals.transactionClass, "payroll_adjustment"), eq(projectActuals.sourceId, runId)));
  const slips = await db.select().from(payslips).where(eq(payslips.runId, runId));
  const emps = await db.select().from(employees).where(eq(employees.orgId, ctx.orgId));
  const entries = await db
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.orgId, ctx.orgId), eq(timeEntries.status, "approved"), gte(timeEntries.date, start), lte(timeEntries.date, end)));
  const rows: (typeof projectActuals.$inferInsert)[] = [];
  for (const s of slips) {
    const e = emps.find((x) => x.id === s.employeeId);
    const mine = entries.filter((t) => t.employeeId === s.employeeId);
    if (!e || !mine.length) continue;
    const totalHours = mine.reduce((a, t) => a + t.hours, 0);
    const base = Math.max(totalHours, monthlyHours(e.weeklyHours));
    const byProject = new Map<string, { hours: number; standard: number }>();
    for (const t of mine) {
      const p = byProject.get(t.projectId) ?? { hours: 0, standard: 0 };
      p.hours += t.hours;
      p.standard += t.hours * t.costRate;
      byProject.set(t.projectId, p);
    }
    for (const [projectId, p] of byProject) {
      const real = round3((s.employerCost * p.hours) / base);
      const adj = round3(real - p.standard);
      if (Math.abs(adj) < 0.001) continue;
      rows.push({
        orgId: ctx.orgId,
        projectId,
        type: "cost",
        transactionClass: "payroll_adjustment",
        sourceId: runId,
        employeeId: e.id,
        date: end,
        quantity: round2(p.hours),
        unitPrice: round3(real / p.hours),
        amount: adj,
        description: `Ajustement coût réel paie ${String(run.month).padStart(2, "0")}/${run.year} — ${e.firstName} ${e.lastName}`,
      });
    }
  }
  await postActuals(db, rows);
  const total = round3(rows.reduce((a, r) => a + Number(r.amount), 0));
  if (rows.length)
    await logSync(db, ctx.orgId, {
      link: "payrollCostToProjects",
      source: "paie",
      target: "projets",
      message: `Coût réel de la paie ${String(run.month).padStart(2, "0")}/${run.year} imputé aux projets (écart ${total.toFixed(3)} TND)`,
      count: rows.length,
    });
  return { adjustments: rows.length, total };
}

/** Synchronisation complète à la demande (bouton « Synchroniser maintenant »). */
export async function runFullSync(db: DB, ctx: Ctx) {
  assertCan(ctx, "settings");
  const rates = await syncPayrollCostRates(db, ctx);
  const runs = await db.select().from(payrollRuns).where(and(eq(payrollRuns.orgId, ctx.orgId), inArray(payrollRuns.status, ["validated", "paid"])));
  let adjustments = 0;
  for (const r of runs) adjustments += (await allocatePayrollToProjects(db, ctx, r.id)).adjustments;
  await logSync(db, ctx.orgId, { link: "full", source: "paie", target: "projets", message: `Synchronisation complète : ${rates} coût(s) horaire(s), ${adjustments} ajustement(s) de coût`, count: rates + adjustments });
  return { rates, adjustments };
}

export async function syncOverview(db: DB, ctx: Ctx) {
  const settings = await getSyncSettings(db, ctx);
  const logs = await db.select().from(syncLog).where(eq(syncLog.orgId, ctx.orgId)).orderBy(desc(syncLog.createdAt)).limit(100);
  const [{ n: customersCount }] = await db.select({ n: sql<number>`count(*)::int` }).from(customers).where(eq(customers.orgId, ctx.orgId));
  const projectCustomers = await db.select({ id: projects.customerId }).from(projects).where(eq(projects.orgId, ctx.orgId));
  const emps = await db.select().from(employees).where(and(eq(employees.orgId, ctx.orgId), eq(employees.active, true)));
  return {
    settings,
    logs,
    stats: {
      customers: Number(customersCount),
      customersInProjects: new Set(projectCustomers.map((p) => p.id).filter(Boolean)).size,
      resources: emps.length,
      resourcesWithoutRole: emps.filter((e) => !e.roleId).length,
      resourcesWithoutCost: emps.filter((e) => !(e.costRate > 0)).length,
    },
    links: SYNC_LINKS.map((l) => ({ ...l, enabled: settings[l.key], last: logs.find((x) => x.link === l.key) ?? null })),
  };
}

export type { PayslipResult };
