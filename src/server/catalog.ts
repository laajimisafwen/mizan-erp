import { and, asc, eq, ilike, or } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, products } from "@/db/schema";
import { VAT_RATES } from "@/lib/tax/invoice";
import { AppError, assertCan, audit, nextSequence, notFound, type Ctx } from "./core";

/* ───────────── Clients ───────────── */

export interface CustomerInput {
  name: string;
  kind?: "company" | "individual" | "public";
  taxId?: string | null;
  address?: string | null;
  city?: string | null;
  email?: string | null;
  phone?: string | null;
  vatExempt?: boolean;
  withholdingRate?: number;
  vatWithholdingRate?: number;
  paymentTermsDays?: number;
  notes?: string | null;
}

/** Matricule fiscal tunisien : 7 chiffres + lettre de contrôle + code TVA + catégorie + 3 chiffres (ex. 1234567/A/M/000). */
export const TAX_ID_REGEX = /^\d{7}[A-Z]?(\/?[A-Z]\/?[A-Z]\/?\d{3})?$/i;

function validateCustomer(input: CustomerInput) {
  if (!input.name?.trim()) throw new AppError("La raison sociale est obligatoire");
  if (input.taxId && !TAX_ID_REGEX.test(input.taxId.replace(/\s/g, "")))
    throw new AppError("Matricule fiscal invalide (format attendu : 1234567/A/M/000)");
  if (input.withholdingRate !== undefined && (input.withholdingRate < 0 || input.withholdingRate > 25))
    throw new AppError("Taux de retenue à la source invalide");
  if (input.vatWithholdingRate !== undefined && ![0, 25, 50, 100].includes(input.vatWithholdingRate))
    throw new AppError("Taux de retenue TVA invalide (0, 25, 50 ou 100 %)");
}

export async function createCustomer(db: DB, ctx: Ctx, input: CustomerInput) {
  assertCan(ctx, "sales");
  validateCustomer(input);
  const seq = await nextSequence(db, ctx.orgId, "customer");
  const [c] = await db
    .insert(customers)
    .values({ ...input, name: input.name.trim(), orgId: ctx.orgId, code: `CL-${String(seq).padStart(4, "0")}` })
    .returning();
  await audit(db, ctx, "create", "customer", c.id, { name: c.name });
  return c;
}

export async function updateCustomer(db: DB, ctx: Ctx, id: string, input: CustomerInput) {
  assertCan(ctx, "sales");
  validateCustomer(input);
  const [c] = await db
    .update(customers)
    .set(input)
    .where(and(eq(customers.id, id), eq(customers.orgId, ctx.orgId)))
    .returning();
  if (!c) throw notFound("Client");
  await audit(db, ctx, "update", "customer", id);
  return c;
}

export async function listCustomers(db: DB, ctx: Ctx, q?: string) {
  const where = q
    ? and(eq(customers.orgId, ctx.orgId), or(ilike(customers.name, `%${q}%`), ilike(customers.code, `%${q}%`)))
    : eq(customers.orgId, ctx.orgId);
  return db.select().from(customers).where(where).orderBy(asc(customers.name));
}

export async function getCustomer(db: DB, ctx: Ctx, id: string) {
  const [c] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, id), eq(customers.orgId, ctx.orgId)));
  if (!c) throw notFound("Client");
  return c;
}

/* ───────────── Articles / prestations ───────────── */

export interface ProductInput {
  reference?: string;
  name: string;
  kind?: "product" | "service";
  unit?: string;
  unitPrice: number;
  vatRate: number;
  fodec?: boolean;
  active?: boolean;
  categoryId?: string | null;
  purchasePrice?: number;
  trackStock?: boolean;
  minStock?: number;
  barcode?: string | null;
}

function validateProduct(input: ProductInput) {
  if (!input.name?.trim()) throw new AppError("La désignation est obligatoire");
  if (!(input.unitPrice >= 0)) throw new AppError("Le prix doit être positif");
  if (!(VAT_RATES as readonly number[]).includes(input.vatRate)) throw new AppError("Taux de TVA invalide");
  if ((input.purchasePrice ?? 0) < 0 || (input.minStock ?? 0) < 0) throw new AppError("Prix d'achat ou stock minimum invalide");
}

export async function createProduct(db: DB, ctx: Ctx, input: ProductInput) {
  assertCan(ctx, "sales");
  validateProduct(input);
  let reference = input.reference?.trim();
  if (!reference) {
    const seq = await nextSequence(db, ctx.orgId, "product");
    reference = `ART-${String(seq).padStart(4, "0")}`;
  }
  const dup = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.orgId, ctx.orgId), eq(products.reference, reference)));
  if (dup.length) throw new AppError(`La référence ${reference} existe déjà`, "CONFLICT");
  const [p] = await db
    .insert(products)
    .values({ ...input, reference, name: input.name.trim(), orgId: ctx.orgId })
    .returning();
  await audit(db, ctx, "create", "product", p.id, { reference });
  return p;
}

export async function updateProduct(db: DB, ctx: Ctx, id: string, input: ProductInput) {
  assertCan(ctx, "sales");
  validateProduct(input);
  const [p] = await db
    .update(products)
    .set({ ...input, reference: input.reference || undefined })
    .where(and(eq(products.id, id), eq(products.orgId, ctx.orgId)))
    .returning();
  if (!p) throw notFound("Article");
  return p;
}

export async function listProducts(db: DB, ctx: Ctx, activeOnly = false) {
  const where = activeOnly
    ? and(eq(products.orgId, ctx.orgId), eq(products.active, true))
    : eq(products.orgId, ctx.orgId);
  return db.select().from(products).where(where).orderBy(asc(products.reference));
}
