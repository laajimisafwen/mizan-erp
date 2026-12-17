import { and, asc, eq, isNull } from "drizzle-orm";
import type { DB } from "@/db";
import { expenseCategories, priceListLines, priceLists, roles } from "@/db/schema";
import { round3 } from "@/lib/money";
import { AppError, assertCan, notFound, type Ctx } from "./core";

/* ───────────── Rôles ───────────── */

export async function listRoles(db: DB, ctx: Ctx) {
  return db.select().from(roles).where(eq(roles.orgId, ctx.orgId)).orderBy(asc(roles.name));
}

export async function createRole(db: DB, ctx: Ctx, input: { name: string; description?: string | null }) {
  assertCan(ctx, "projects");
  if (!input.name?.trim()) throw new AppError("Nom du rôle obligatoire");
  const [r] = await db.insert(roles).values({ orgId: ctx.orgId, name: input.name.trim(), description: input.description ?? null }).returning();
  return r;
}

/* ───────────── Listes de prix (coût / vente) ───────────── */

export async function listPriceLists(db: DB, ctx: Ctx) {
  const lists = await db.select().from(priceLists).where(eq(priceLists.orgId, ctx.orgId)).orderBy(asc(priceLists.kind), asc(priceLists.name));
  const lines = lists.length
    ? await db
        .select({ line: priceListLines, roleName: roles.name, categoryName: expenseCategories.name })
        .from(priceListLines)
        .leftJoin(roles, eq(roles.id, priceListLines.roleId))
        .leftJoin(expenseCategories, eq(expenseCategories.id, priceListLines.expenseCategoryId))
    : [];
  return lists.map((l) => ({ ...l, lines: lines.filter((x) => x.line.priceListId === l.id) }));
}

export async function createPriceList(
  db: DB,
  ctx: Ctx,
  input: { name: string; kind: "cost" | "sales"; validFrom?: string | null; validTo?: string | null; isDefault?: boolean },
) {
  assertCan(ctx, "projects");
  if (!input.name?.trim()) throw new AppError("Nom de la liste obligatoire");
  if (input.isDefault) {
    await db.update(priceLists).set({ isDefault: false }).where(and(eq(priceLists.orgId, ctx.orgId), eq(priceLists.kind, input.kind)));
  }
  const [l] = await db.insert(priceLists).values({ orgId: ctx.orgId, ...input, name: input.name.trim(), isDefault: !!input.isDefault }).returning();
  return l;
}

export async function setPriceLine(
  db: DB,
  ctx: Ctx,
  priceListId: string,
  input: { roleId?: string | null; expenseCategoryId?: string | null; price: number; markupPct?: number },
) {
  assertCan(ctx, "projects");
  const [pl] = await db.select().from(priceLists).where(and(eq(priceLists.id, priceListId), eq(priceLists.orgId, ctx.orgId)));
  if (!pl) throw notFound("Liste de prix");
  if (!(input.price >= 0)) throw new AppError("Prix invalide");
  if (!input.roleId && !input.expenseCategoryId) throw new AppError("Choisissez un rôle ou une catégorie de dépense");
  const where = input.roleId
    ? and(eq(priceListLines.priceListId, priceListId), eq(priceListLines.roleId, input.roleId))
    : and(eq(priceListLines.priceListId, priceListId), eq(priceListLines.expenseCategoryId, input.expenseCategoryId!));
  const [existing] = await db.select().from(priceListLines).where(where);
  if (existing) {
    await db.update(priceListLines).set({ price: round3(input.price), markupPct: input.markupPct ?? 0 }).where(eq(priceListLines.id, existing.id));
    return existing.id;
  }
  const [line] = await db
    .insert(priceListLines)
    .values({ priceListId, roleId: input.roleId ?? null, expenseCategoryId: input.expenseCategoryId ?? null, unit: input.roleId ? "H" : "U", price: round3(input.price), markupPct: input.markupPct ?? 0 })
    .returning();
  return line.id;
}

export async function defaultPriceList(db: DB, ctx: Ctx, kind: "cost" | "sales") {
  const [l] = await db
    .select()
    .from(priceLists)
    .where(and(eq(priceLists.orgId, ctx.orgId), eq(priceLists.kind, kind), eq(priceLists.isDefault, true)));
  return l ?? null;
}

/** Prix d'un rôle dans une liste (ou dans la liste par défaut). */
export async function rolePrice(db: DB, ctx: Ctx, kind: "cost" | "sales", roleId: string | null | undefined, priceListId?: string | null) {
  if (!roleId) return null;
  const listId = priceListId ?? (await defaultPriceList(db, ctx, kind))?.id;
  if (!listId) return null;
  const [line] = await db
    .select()
    .from(priceListLines)
    .where(and(eq(priceListLines.priceListId, listId), eq(priceListLines.roleId, roleId), isNull(priceListLines.expenseCategoryId)));
  return line ? line.price : null;
}

/* ───────────── Catégories de dépenses ───────────── */

export async function listExpenseCategories(db: DB, ctx: Ctx) {
  return db.select().from(expenseCategories).where(eq(expenseCategories.orgId, ctx.orgId)).orderBy(asc(expenseCategories.name));
}

export async function createExpenseCategory(
  db: DB,
  ctx: Ctx,
  input: { name: string; budgetCategory?: "expense" | "material" | "subcontract"; defaultMarkupPct?: number },
) {
  assertCan(ctx, "projects");
  if (!input.name?.trim()) throw new AppError("Nom de catégorie obligatoire");
  const [c] = await db
    .insert(expenseCategories)
    .values({ orgId: ctx.orgId, name: input.name.trim(), budgetCategory: input.budgetCategory ?? "expense", defaultMarkupPct: input.defaultMarkupPct ?? 0 })
    .returning();
  return c;
}
