/**
 * Cycle commercial Project Operations : opportunité → devis projet (estimations par rôle) → contrat.
 * Gagner un devis crée automatiquement le contrat, un projet par ligne de devis, le budget,
 * les jalons (forfait) et les demandes de ressources — sans ressaisie.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { contracts, customers, opportunities, projectQuoteLines, projectQuotes, projects, quoteEstimates, roles } from "@/db/schema";
import { round2, round3 } from "@/lib/money";
import { AppError, addDays, assertCan, audit, formatNumber, nextSequence, notFound, type Ctx } from "./core";
import { addBudgetLine, addMilestone, createProject, setProjectStatus } from "./projects";
import { createResourceRequest } from "./resources";
import { defaultPriceList, rolePrice } from "./pricing";

/* ───────────── Opportunités ───────────── */

export type Stage = "qualify" | "develop" | "propose" | "won" | "lost";
export const STAGE_PROBABILITY: Record<Stage, number> = { qualify: 20, develop: 40, propose: 60, won: 100, lost: 0 };

export async function createOpportunity(
  db: DB,
  ctx: Ctx,
  input: { name: string; customerId: string; estimatedValue?: number; expectedClose?: string | null; notes?: string | null },
) {
  assertCan(ctx, "projects");
  if (!input.name?.trim()) throw new AppError("Nom de l'opportunité obligatoire");
  const [c] = await db.select().from(customers).where(and(eq(customers.id, input.customerId), eq(customers.orgId, ctx.orgId)));
  if (!c) throw notFound("Client");
  const [o] = await db
    .insert(opportunities)
    .values({ orgId: ctx.orgId, ...input, name: input.name.trim(), estimatedValue: input.estimatedValue ?? 0, probability: STAGE_PROBABILITY.qualify })
    .returning();
  return o;
}

export async function setOpportunityStage(db: DB, ctx: Ctx, id: string, stage: Stage) {
  assertCan(ctx, "projects");
  const [o] = await db
    .update(opportunities)
    .set({ stage, probability: STAGE_PROBABILITY[stage] })
    .where(and(eq(opportunities.id, id), eq(opportunities.orgId, ctx.orgId)))
    .returning();
  if (!o) throw notFound("Opportunité");
  return o;
}

export async function listOpportunities(db: DB, ctx: Ctx) {
  return db
    .select({ o: opportunities, customerName: customers.name })
    .from(opportunities)
    .innerJoin(customers, eq(customers.id, opportunities.customerId))
    .where(eq(opportunities.orgId, ctx.orgId))
    .orderBy(desc(opportunities.createdAt));
}

/** Pipeline pondéré (valeur × probabilité) par étape. */
export async function pipeline(db: DB, ctx: Ctx) {
  const list = await listOpportunities(db, ctx);
  const stages: Stage[] = ["qualify", "develop", "propose", "won", "lost"];
  return stages.map((s) => {
    const items = list.filter((x) => x.o.stage === s);
    return {
      stage: s,
      count: items.length,
      value: round3(items.reduce((a, x) => a + x.o.estimatedValue, 0)),
      weighted: round3(items.reduce((a, x) => a + (x.o.estimatedValue * x.o.probability) / 100, 0)),
    };
  });
}

/* ───────────── Devis projet ───────────── */

export async function createProjectQuote(
  db: DB,
  ctx: Ctx,
  input: { name: string; customerId: string; opportunityId?: string | null; validUntil?: string | null },
) {
  assertCan(ctx, "projects");
  if (!input.name?.trim()) throw new AppError("Nom du devis obligatoire");
  const year = new Date().getFullYear();
  const seq = await nextSequence(db, ctx.orgId, `pquote-${year}`);
  const [q] = await db
    .insert(projectQuotes)
    .values({
      orgId: ctx.orgId,
      number: formatNumber("DP", year, seq, 4),
      ...input,
      name: input.name.trim(),
      salesPriceListId: (await defaultPriceList(db, ctx, "sales"))?.id ?? null,
      costPriceListId: (await defaultPriceList(db, ctx, "cost"))?.id ?? null,
    })
    .returning();
  if (input.opportunityId) await setOpportunityStage(db, ctx, input.opportunityId, "propose");
  return q;
}

async function getQuoteRow(db: DB, ctx: Ctx, id: string) {
  const [q] = await db.select().from(projectQuotes).where(and(eq(projectQuotes.id, id), eq(projectQuotes.orgId, ctx.orgId)));
  if (!q) throw notFound("Devis projet");
  return q;
}

export async function addQuoteLine(
  db: DB,
  ctx: Ctx,
  quoteId: string,
  input: { name: string; billingMethod: "time_materials" | "fixed_price"; fixedAmount?: number; startDate?: string | null; endDate?: string | null },
) {
  assertCan(ctx, "projects");
  const q = await getQuoteRow(db, ctx, quoteId);
  if (q.status === "won" || q.status === "lost") throw new AppError("Devis clôturé");
  if (!input.name?.trim()) throw new AppError("Nom de la ligne obligatoire");
  if (input.billingMethod === "fixed_price" && !((input.fixedAmount ?? 0) > 0)) throw new AppError("Montant forfaitaire obligatoire");
  const [l] = await db.insert(projectQuoteLines).values({ quoteId, ...input, name: input.name.trim(), fixedAmount: input.fixedAmount ?? 0 }).returning();
  return l;
}

/** Estimation par rôle : les taux sont tirés des listes de prix (coût et vente). */
export async function addEstimate(db: DB, ctx: Ctx, quoteLineId: string, input: { roleId: string; hours: number }) {
  assertCan(ctx, "projects");
  const [line] = await db.select().from(projectQuoteLines).where(eq(projectQuoteLines.id, quoteLineId));
  if (!line) throw notFound("Ligne de devis");
  const q = await getQuoteRow(db, ctx, line.quoteId);
  if (!(input.hours > 0)) throw new AppError("Heures invalides");
  const cost = (await rolePrice(db, ctx, "cost", input.roleId, q.costPriceListId)) ?? 0;
  const sales = (await rolePrice(db, ctx, "sales", input.roleId, q.salesPriceListId)) ?? 0;
  const [e] = await db.insert(quoteEstimates).values({ quoteLineId, roleId: input.roleId, hours: input.hours, costRate: cost, salesRate: sales }).returning();
  return e;
}

export async function getProjectQuote(db: DB, ctx: Ctx, id: string) {
  const quote = await getQuoteRow(db, ctx, id);
  const [customer] = await db.select().from(customers).where(eq(customers.id, quote.customerId));
  const lines = await db.select().from(projectQuoteLines).where(eq(projectQuoteLines.quoteId, id)).orderBy(asc(projectQuoteLines.name));
  const ests = lines.length
    ? await db
        .select({ e: quoteEstimates, roleName: roles.name })
        .from(quoteEstimates)
        .innerJoin(roles, eq(roles.id, quoteEstimates.roleId))
        .where(inArray(quoteEstimates.quoteLineId, lines.map((l) => l.id)))
    : [];
  const detailed = lines.map((l) => {
    const e = ests.filter((x) => x.e.quoteLineId === l.id);
    const cost = round3(e.reduce((a, x) => a + x.e.hours * x.e.costRate, 0));
    const tm = round3(e.reduce((a, x) => a + x.e.hours * x.e.salesRate, 0));
    const amount = l.billingMethod === "fixed_price" ? l.fixedAmount : tm;
    return { ...l, estimates: e, hours: round2(e.reduce((a, x) => a + x.e.hours, 0)), cost, amount, margin: round3(amount - cost) };
  });
  const total = round3(detailed.reduce((a, l) => a + l.amount, 0));
  const cost = round3(detailed.reduce((a, l) => a + l.cost, 0));
  return { quote, customer, lines: detailed, total, cost, margin: round3(total - cost), marginPct: total > 0 ? round2(((total - cost) / total) * 100) : 0 };
}

export async function listProjectQuotes(db: DB, ctx: Ctx) {
  const qs = await db
    .select({ q: projectQuotes, customerName: customers.name })
    .from(projectQuotes)
    .innerJoin(customers, eq(customers.id, projectQuotes.customerId))
    .where(eq(projectQuotes.orgId, ctx.orgId))
    .orderBy(desc(projectQuotes.createdAt));
  const out = [];
  for (const x of qs) {
    const d = await getProjectQuote(db, ctx, x.q.id);
    out.push({ ...x, total: d.total, marginPct: d.marginPct });
  }
  return out;
}

export async function activateQuote(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "projects");
  const d = await getProjectQuote(db, ctx, id);
  if (d.quote.status !== "draft") throw new AppError("Seul un devis brouillon peut être activé");
  if (!d.lines.length) throw new AppError("Le devis doit contenir au moins une ligne");
  await db.update(projectQuotes).set({ status: "active" }).where(eq(projectQuotes.id, id));
}

export async function loseQuote(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "projects");
  const q = await getQuoteRow(db, ctx, id);
  if (q.status === "won") throw new AppError("Devis déjà gagné");
  await db.update(projectQuotes).set({ status: "lost" }).where(eq(projectQuotes.id, id));
  if (q.opportunityId) await setOpportunityStage(db, ctx, q.opportunityId, "lost");
}

/**
 * Devis gagné : contrat + un projet actif par ligne, avec budget (coût/vente estimés),
 * jalons 30 % / 70 % pour le forfait et demandes de ressources par rôle.
 */
export async function winQuote(db: DB, ctx: Ctx, id: string, signedAt: string) {
  assertCan(ctx, "projects");
  const d = await getProjectQuote(db, ctx, id);
  if (d.quote.status !== "active") throw new AppError("Le devis doit être actif pour être gagné");
  const year = Number(signedAt.slice(0, 4));
  const seq = await nextSequence(db, ctx.orgId, `contract-${year}`);
  const [contract] = await db
    .insert(contracts)
    .values({ orgId: ctx.orgId, number: formatNumber("CT", year, seq, 4), name: d.quote.name, customerId: d.quote.customerId, quoteId: id, totalAmount: d.total, signedAt })
    .returning();
  const created: string[] = [];
  for (const line of d.lines) {
    const start = line.startDate ?? signedAt;
    const end = line.endDate ?? addDays(start, 60);
    const p = await createProject(db, ctx, {
      name: `${d.quote.name} — ${line.name}`,
      customerId: d.quote.customerId,
      billingMethod: line.billingMethod,
      contractValue: line.billingMethod === "fixed_price" ? line.fixedAmount : line.amount,
      contractId: contract.id,
      costPriceListId: d.quote.costPriceListId,
      salesPriceListId: d.quote.salesPriceListId,
      startDate: start,
      endDate: end,
    });
    if (line.cost > 0 || line.amount > 0) {
      await addBudgetLine(db, ctx, p.id, { category: "labor", description: `Estimation devis ${d.quote.number}`, plannedCost: line.cost, plannedRevenue: line.amount });
    }
    if (line.billingMethod === "fixed_price") {
      const first = round3(line.fixedAmount * 0.3);
      await addMilestone(db, ctx, p.id, { name: "Acompte à la signature (30 %)", amount: first, dueDate: signedAt });
      await addMilestone(db, ctx, p.id, { name: "Solde à la livraison (70 %)", amount: round3(line.fixedAmount - first), dueDate: end });
    }
    for (const est of line.estimates) {
      await createResourceRequest(db, ctx, { projectId: p.id, roleId: est.e.roleId, hours: est.e.hours, startDate: start, endDate: end });
    }
    await setProjectStatus(db, ctx, p.id, "active");
    created.push(p.id);
  }
  await db.update(projectQuotes).set({ status: "won", contractId: contract.id }).where(eq(projectQuotes.id, id));
  if (d.quote.opportunityId) await setOpportunityStage(db, ctx, d.quote.opportunityId, "won");
  await audit(db, ctx, "win", "project_quote", id, { contract: contract.number, projects: created.length });
  return { contract, projectIds: created };
}

export async function listContracts(db: DB, ctx: Ctx) {
  const cs = await db
    .select({ c: contracts, customerName: customers.name })
    .from(contracts)
    .innerJoin(customers, eq(customers.id, contracts.customerId))
    .where(eq(contracts.orgId, ctx.orgId))
    .orderBy(desc(contracts.createdAt));
  const ps = cs.length ? await db.select().from(projects).where(inArray(projects.contractId, cs.map((x) => x.c.id))) : [];
  return cs.map((x) => ({ ...x, projects: ps.filter((p) => p.contractId === x.c.id) }));
}
