/**
 * Centre d'alertes transverse : ce qui demande une action dans les trois applications.
 */
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import type { DB } from "@/db";
import { employees, leaveRequests, payrollRuns, products, projectActuals, projects, resourceRequests } from "@/db/schema";
import { round3 } from "@/lib/money";
import { addDays, type Ctx } from "./core";
import { overdueInvoices, uninvoicedDeliveries } from "./sales";
import { pendingApprovals, getProject } from "./projects";

export interface Alert {
  app: "facture" | "paie" | "projets";
  severity: "high" | "medium" | "low";
  title: string;
  detail: string;
  href: string;
}

export async function computeAlerts(db: DB, ctx: Ctx, today: string): Promise<Alert[]> {
  const out: Alert[] = [];

  const overdue = await overdueInvoices(db, ctx, today);
  if (overdue.length)
    out.push({
      app: "facture",
      severity: "high",
      title: `${overdue.length} facture(s) en retard de paiement`,
      detail: `${round3(overdue.reduce((a, o) => a + o.netToPay - o.paidAmount, 0)).toFixed(3)} TND à relancer`,
      href: "/facture/reglements",
    });
  const bl = await uninvoicedDeliveries(db, ctx);
  if (bl.length) out.push({ app: "facture", severity: "medium", title: `${bl.length} bon(s) de livraison non facturé(s)`, detail: "Regroupez-les en facture", href: "/facture/livraisons" });
  const low = (await db.select().from(products).where(and(eq(products.orgId, ctx.orgId), eq(products.trackStock, true)))).filter((p) => p.stockQty <= p.minStock);
  if (low.length) out.push({ app: "facture", severity: "medium", title: `${low.length} article(s) sous le stock minimum`, detail: low.slice(0, 3).map((p) => p.name).join(", "), href: "/facture/stock" });

  const in30 = addDays(today, 30);
  const cdd = await db
    .select()
    .from(employees)
    .where(and(eq(employees.orgId, ctx.orgId), eq(employees.active, true), gte(employees.endDate, today), lte(employees.endDate, in30)));
  if (cdd.length) out.push({ app: "paie", severity: "medium", title: `${cdd.length} contrat(s) arrivant à échéance sous 30 jours`, detail: cdd.map((e) => `${e.firstName} ${e.lastName}`).join(", "), href: "/paie/salaries" });
  const leaves = await db.select().from(leaveRequests).where(and(eq(leaveRequests.orgId, ctx.orgId), eq(leaveRequests.status, "pending")));
  if (leaves.length) out.push({ app: "paie", severity: "low", title: `${leaves.length} demande(s) de congé à traiter`, detail: "Validez ou refusez les demandes", href: "/paie/conges" });
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  const prevRun = await db.select().from(payrollRuns).where(and(eq(payrollRuns.orgId, ctx.orgId), eq(payrollRuns.year, prev.y), eq(payrollRuns.month, prev.m)));
  const hasEmployees = (await db.select({ id: employees.id }).from(employees).where(and(eq(employees.orgId, ctx.orgId), eq(employees.active, true)))).length > 0;
  if (hasEmployees && (!prevRun.length || prevRun[0].status === "draft"))
    out.push({ app: "paie", severity: "high", title: `Paie ${String(prev.m).padStart(2, "0")}/${prev.y} non validée`, detail: "Calculez et validez la paie du mois précédent", href: "/paie/calcul" });

  const pending = await pendingApprovals(db, ctx);
  if (pending.times.length || pending.expenses.length)
    out.push({ app: "projets", severity: "medium", title: `${pending.times.length} temps et ${pending.expenses.length} dépense(s) à approuver`, detail: "Les réels ne sont comptabilisés qu'après approbation", href: "/projets/approbations" });
  const reqs = await db.select().from(resourceRequests).where(and(eq(resourceRequests.orgId, ctx.orgId), eq(resourceRequests.status, "open")));
  if (reqs.length) out.push({ app: "projets", severity: "medium", title: `${reqs.length} demande(s) de ressources ouvertes`, detail: "Trouvez et réservez les ressources", href: "/projets/ressources/demandes" });
  const unbilled = await db
    .select()
    .from(projectActuals)
    .where(and(eq(projectActuals.orgId, ctx.orgId), eq(projectActuals.type, "unbilled_sales"), eq(projectActuals.reversed, false), lte(projectActuals.date, addDays(today, -30))));
  const oldUnbilled = unbilled.filter((a) => !a.invoiceId);
  if (oldUnbilled.length)
    out.push({ app: "projets", severity: "medium", title: "Ventes non facturées depuis plus de 30 jours", detail: `${round3(oldUnbilled.reduce((a, x) => a + x.amount, 0)).toFixed(3)} TND à facturer`, href: "/projets/facturation" });
  const active = await db.select().from(projects).where(and(eq(projects.orgId, ctx.orgId), inArray(projects.status, ["active"])));
  for (const p of active) {
    const { financials } = await getProject(db, ctx, p.id);
    if (financials.health === "off_track")
      out.push({ app: "projets", severity: "high", title: `Projet ${p.code} en dérive`, detail: `Budget consommé ${financials.budgetConsumedPct} %, CPI ${financials.cpi ?? "—"}`, href: `/projets/projets/${p.id}` });
  }
  const order = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
