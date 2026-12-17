import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { inventories, inventoryLines, products, stockMovements } from "@/db/schema";
import { round3 } from "@/lib/money";
import { AppError, assertCan, audit, formatNumber, nextSequence, notFound, type Ctx } from "./core";

export type MovementKind = "receipt" | "delivery" | "exit" | "invoice" | "credit" | "inventory";

/** Coût moyen unitaire pondéré (CMUP) après une entrée en stock. */
export function weightedAverageCost(oldQty: number, oldCost: number, inQty: number, inCost: number): number {
  const q = oldQty + inQty;
  if (q <= 0) return round3(inCost);
  const base = Math.max(0, oldQty);
  return round3((base * oldCost + inQty * inCost) / (base + inQty));
}

/**
 * Enregistre un mouvement de stock et met à jour la quantité de l'article.
 * Les sorties sont refusées si le stock devient négatif.
 */
export async function postMovement(
  db: DB,
  ctx: Ctx,
  m: { productId: string; quantity: number; kind: MovementKind; date: string; documentId?: string | null; inventoryId?: string | null; unitCost?: number; label?: string },
) {
  const [p] = await db.select().from(products).where(and(eq(products.id, m.productId), eq(products.orgId, ctx.orgId)));
  if (!p) throw notFound("Article");
  if (!p.trackStock) return null;
  const newQty = round3(p.stockQty + m.quantity);
  if (newQty < -0.0005 && m.kind !== "inventory")
    throw new AppError(`Stock insuffisant pour « ${p.name} » (disponible : ${p.stockQty}, demandé : ${Math.abs(m.quantity)})`);
  const set: Partial<typeof products.$inferInsert> = { stockQty: newQty };
  if (m.kind === "receipt" && m.quantity > 0 && (m.unitCost ?? 0) > 0) {
    set.purchasePrice = weightedAverageCost(p.stockQty, p.purchasePrice, m.quantity, m.unitCost ?? 0);
  }
  await db.update(products).set(set).where(eq(products.id, p.id));
  const [mv] = await db
    .insert(stockMovements)
    .values({
      orgId: ctx.orgId,
      productId: p.id,
      date: m.date,
      kind: m.kind,
      quantity: round3(m.quantity),
      unitCost: m.unitCost ?? p.purchasePrice,
      documentId: m.documentId ?? null,
      inventoryId: m.inventoryId ?? null,
      label: m.label ?? null,
    })
    .returning();
  return mv;
}

export async function stockLevels(db: DB, ctx: Ctx) {
  const list = await db
    .select()
    .from(products)
    .where(and(eq(products.orgId, ctx.orgId), eq(products.trackStock, true)))
    .orderBy(asc(products.reference));
  return list.map((p) => ({
    ...p,
    value: round3(p.stockQty * p.purchasePrice),
    belowMin: p.stockQty <= p.minStock,
  }));
}

export async function productMovements(db: DB, ctx: Ctx, productId: string) {
  return db
    .select()
    .from(stockMovements)
    .where(and(eq(stockMovements.orgId, ctx.orgId), eq(stockMovements.productId, productId)))
    .orderBy(desc(stockMovements.date), desc(stockMovements.createdAt));
}

export async function recentMovements(db: DB, ctx: Ctx, limit = 50) {
  return db
    .select({ mv: stockMovements, productName: products.name, reference: products.reference, unit: products.unit })
    .from(stockMovements)
    .innerJoin(products, eq(products.id, stockMovements.productId))
    .where(eq(stockMovements.orgId, ctx.orgId))
    .orderBy(desc(stockMovements.date), desc(stockMovements.createdAt))
    .limit(limit);
}

/* ───────────── Inventaires ───────────── */

export async function createInventory(db: DB, ctx: Ctx, date: string, notes?: string) {
  assertCan(ctx, "sales");
  const items = await stockLevels(db, ctx);
  if (!items.length) throw new AppError("Aucun article géré en stock");
  const seq = await nextSequence(db, ctx.orgId, `inventory-${date.slice(0, 4)}`);
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .insert(inventories)
      .values({ orgId: ctx.orgId, number: formatNumber("INV", Number(date.slice(0, 4)), seq, 3), date, notes: notes ?? null })
      .returning();
    await tx.insert(inventoryLines).values(items.map((p) => ({ inventoryId: inv.id, productId: p.id, expectedQty: p.stockQty, countedQty: null })));
    return inv;
  });
}

export async function getInventory(db: DB, ctx: Ctx, id: string) {
  const [inv] = await db.select().from(inventories).where(and(eq(inventories.id, id), eq(inventories.orgId, ctx.orgId)));
  if (!inv) throw notFound("Inventaire");
  const lines = await db
    .select({ line: inventoryLines, name: products.name, reference: products.reference, unit: products.unit, cost: products.purchasePrice })
    .from(inventoryLines)
    .innerJoin(products, eq(products.id, inventoryLines.productId))
    .where(eq(inventoryLines.inventoryId, id))
    .orderBy(asc(products.reference));
  return { inventory: inv, lines };
}

export async function listInventories(db: DB, ctx: Ctx) {
  return db.select().from(inventories).where(eq(inventories.orgId, ctx.orgId)).orderBy(desc(inventories.date));
}

export async function setInventoryCounts(db: DB, ctx: Ctx, id: string, counts: Record<string, number>) {
  assertCan(ctx, "sales");
  const { inventory } = await getInventory(db, ctx, id);
  if (inventory.status !== "draft") throw new AppError("Inventaire déjà validé");
  for (const [lineId, qty] of Object.entries(counts)) {
    if (!(qty >= 0)) throw new AppError("Quantité comptée invalide");
    await db
      .update(inventoryLines)
      .set({ countedQty: round3(qty) })
      .where(and(eq(inventoryLines.id, lineId), eq(inventoryLines.inventoryId, id)));
  }
}

/** Validation : génère les écarts d'inventaire (stock réel = stock compté). */
export async function validateInventory(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "sales");
  const { inventory, lines } = await getInventory(db, ctx, id);
  if (inventory.status !== "draft") throw new AppError("Inventaire déjà validé");
  if (lines.some((l) => l.line.countedQty === null)) throw new AppError("Toutes les quantités doivent être comptées");
  let adjustments = 0;
  for (const { line } of lines) {
    const [p] = await db.select().from(products).where(eq(products.id, line.productId));
    const diff = round3((line.countedQty ?? 0) - p.stockQty);
    if (Math.abs(diff) > 0.0005) {
      await postMovement(db, ctx, {
        productId: line.productId,
        quantity: diff,
        kind: "inventory",
        date: inventory.date,
        inventoryId: id,
        label: `Écart d'inventaire ${inventory.number}`,
      });
      adjustments++;
    }
  }
  await db.update(inventories).set({ status: "validated" }).where(eq(inventories.id, id));
  await audit(db, ctx, "validate", "inventory", id, { adjustments });
  return adjustments;
}

export async function productsByIds(db: DB, ctx: Ctx, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(products).where(and(eq(products.orgId, ctx.orgId), inArray(products.id, ids)));
}
