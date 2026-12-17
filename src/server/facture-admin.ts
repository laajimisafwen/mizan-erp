/**
 * Application Facturation — données et administration :
 * fournisseurs, catégories de produits, certificats de retenue, TVA, unités, mise en page,
 * numéros initiaux, clôture de l'année commerciale.
 */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  documents,
  numberSequences,
  organizations,
  productCategories,
  products,
  suppliers,
  withholdingCertificates,
  type DocumentLayout,
} from "@/db/schema";
import { VAT_RATES } from "@/lib/tax/invoice";
import { round3 } from "@/lib/money";
import { AppError, assertCan, audit, formatNumber, nextSequence, notFound, type Ctx } from "./core";
import { TAX_ID_REGEX } from "./catalog";
import type { DocType } from "./sales";

export const DEFAULT_UNITS = ["U", "H", "J", "Mois", "Forfait", "Kg", "g", "L", "m", "m²", "m³", "Boîte", "Pièce"];

/* ───────────── Fournisseurs ───────────── */

export interface SupplierInput {
  name: string;
  taxId?: string | null;
  address?: string | null;
  city?: string | null;
  email?: string | null;
  phone?: string | null;
  withholdingRate?: number;
  active?: boolean;
}

function validateSupplier(s: SupplierInput) {
  if (!s.name?.trim()) throw new AppError("La raison sociale du fournisseur est obligatoire");
  if (s.taxId && !TAX_ID_REGEX.test(s.taxId.replace(/\s/g, ""))) throw new AppError("Matricule fiscal invalide (format attendu : 1234567/A/M/000)");
  if (s.withholdingRate !== undefined && (s.withholdingRate < 0 || s.withholdingRate > 25)) throw new AppError("Taux de retenue invalide");
}

export async function createSupplier(db: DB, ctx: Ctx, input: SupplierInput) {
  assertCan(ctx, "sales");
  validateSupplier(input);
  const seq = await nextSequence(db, ctx.orgId, "supplier");
  const [s] = await db
    .insert(suppliers)
    .values({ ...input, name: input.name.trim(), orgId: ctx.orgId, code: `FR-${String(seq).padStart(4, "0")}` })
    .returning();
  return s;
}

export async function updateSupplier(db: DB, ctx: Ctx, id: string, input: SupplierInput) {
  assertCan(ctx, "sales");
  validateSupplier(input);
  const [s] = await db.update(suppliers).set(input).where(and(eq(suppliers.id, id), eq(suppliers.orgId, ctx.orgId))).returning();
  if (!s) throw notFound("Fournisseur");
  return s;
}

export async function listSuppliers(db: DB, ctx: Ctx) {
  return db.select().from(suppliers).where(eq(suppliers.orgId, ctx.orgId)).orderBy(asc(suppliers.name));
}

/* ───────────── Catégories de produits ───────────── */

export async function listCategories(db: DB, ctx: Ctx) {
  const cats = await db.select().from(productCategories).where(eq(productCategories.orgId, ctx.orgId)).orderBy(asc(productCategories.name));
  const counts = await db
    .select({ categoryId: products.categoryId, n: sql<number>`count(*)::int` })
    .from(products)
    .where(eq(products.orgId, ctx.orgId))
    .groupBy(products.categoryId);
  return cats.map((c) => ({ ...c, productCount: Number(counts.find((x) => x.categoryId === c.id)?.n ?? 0) }));
}

export async function createCategory(db: DB, ctx: Ctx, input: { name: string; description?: string | null }) {
  assertCan(ctx, "sales");
  if (!input.name?.trim()) throw new AppError("Nom de catégorie obligatoire");
  const [c] = await db.insert(productCategories).values({ orgId: ctx.orgId, name: input.name.trim(), description: input.description ?? null }).returning();
  return c;
}

export async function deleteCategory(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "sales");
  const used = await db.select({ id: products.id }).from(products).where(and(eq(products.categoryId, id), eq(products.orgId, ctx.orgId)));
  if (used.length) throw new AppError("Catégorie utilisée par des produits : suppression impossible");
  await db.delete(productCategories).where(and(eq(productCategories.id, id), eq(productCategories.orgId, ctx.orgId)));
}

/* ───────────── Certificats de retenue à la source (fournisseurs) ───────────── */

export async function createWithholdingCertificate(
  db: DB,
  ctx: Ctx,
  input: { supplierId: string; date: string; grossAmount: number; rate: number; nature?: string; documentId?: string | null },
) {
  assertCan(ctx, "sales");
  const [s] = await db.select().from(suppliers).where(and(eq(suppliers.id, input.supplierId), eq(suppliers.orgId, ctx.orgId)));
  if (!s) throw notFound("Fournisseur");
  if (!(input.grossAmount > 0)) throw new AppError("Montant brut invalide");
  if (!(input.rate > 0 && input.rate <= 25)) throw new AppError("Taux de retenue invalide");
  const year = Number(input.date.slice(0, 4));
  const seq = await nextSequence(db, ctx.orgId, `certificate-${year}`);
  const [c] = await db
    .insert(withholdingCertificates)
    .values({
      orgId: ctx.orgId,
      number: formatNumber("CR", year, seq),
      supplierId: s.id,
      date: input.date,
      nature: input.nature || "Achats de marchandises et services",
      grossAmount: round3(input.grossAmount),
      rate: input.rate,
      amount: round3(input.grossAmount * (input.rate / 100)),
      documentId: input.documentId ?? null,
    })
    .returning();
  await audit(db, ctx, "create", "withholding_certificate", c.id, { amount: c.amount });
  return c;
}

/** Certificat généré depuis un bon d'entrée validé (taux du fournisseur, assiette TTC). */
export async function certificateFromReceipt(db: DB, ctx: Ctx, receiptId: string, date: string) {
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, receiptId), eq(documents.orgId, ctx.orgId)));
  if (!doc || doc.type !== "receipt" || doc.status !== "validated") throw new AppError("Bon d'entrée validé introuvable");
  const [s] = await db.select().from(suppliers).where(eq(suppliers.id, doc.supplierId!));
  const existing = await db.select({ id: withholdingCertificates.id }).from(withholdingCertificates).where(eq(withholdingCertificates.documentId, receiptId));
  if (existing.length) throw new AppError("Un certificat existe déjà pour ce bon d'entrée", "CONFLICT");
  return createWithholdingCertificate(db, ctx, { supplierId: s.id, date, grossAmount: doc.totalTTC, rate: s.withholdingRate || 1.5, documentId: receiptId });
}

export async function listCertificates(db: DB, ctx: Ctx) {
  return db
    .select({ c: withholdingCertificates, supplierName: suppliers.name, supplierTaxId: suppliers.taxId, supplierAddress: suppliers.address })
    .from(withholdingCertificates)
    .innerJoin(suppliers, eq(suppliers.id, withholdingCertificates.supplierId))
    .where(eq(withholdingCertificates.orgId, ctx.orgId))
    .orderBy(desc(withholdingCertificates.date));
}

export async function getCertificate(db: DB, ctx: Ctx, id: string) {
  const [row] = await db
    .select({ c: withholdingCertificates, supplier: suppliers })
    .from(withholdingCertificates)
    .innerJoin(suppliers, eq(suppliers.id, withholdingCertificates.supplierId))
    .where(and(eq(withholdingCertificates.id, id), eq(withholdingCertificates.orgId, ctx.orgId)));
  if (!row) throw notFound("Certificat");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  return { ...row, org };
}

/* ───────────── Paramètres : TVA, unités, mise en page ───────────── */

export async function updateCatalogSettings(db: DB, ctx: Ctx, input: { vatRates?: number[]; units?: string[] }) {
  assertCan(ctx, "settings");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const next = { ...org.catalogSettings };
  if (input.vatRates) {
    if (!input.vatRates.length) throw new AppError("Au moins un taux de TVA doit être actif");
    if (input.vatRates.some((r) => !(VAT_RATES as readonly number[]).includes(r))) throw new AppError("Taux de TVA non prévu par la loi");
    next.vatRates = [...new Set(input.vatRates)].sort((a, b) => b - a);
  }
  if (input.units) {
    const units = [...new Set(input.units.map((u) => u.trim()).filter(Boolean))];
    if (!units.length) throw new AppError("Au moins une unité est requise");
    next.units = units;
  }
  await db.update(organizations).set({ catalogSettings: next }).where(eq(organizations.id, ctx.orgId));
  return next;
}

export function unitsOf(org: typeof organizations.$inferSelect) {
  return org.catalogSettings?.units?.length ? org.catalogSettings.units : DEFAULT_UNITS;
}

export async function updateLayout(db: DB, ctx: Ctx, layout: DocumentLayout) {
  assertCan(ctx, "settings");
  if (layout.primaryColor && !/^#[0-9a-f]{6}$/i.test(layout.primaryColor)) throw new AppError("Couleur invalide (format #RRGGBB)");
  await db.update(organizations).set({ layout }).where(eq(organizations.id, ctx.orgId));
}

export async function updateLogo(db: DB, ctx: Ctx, dataUrl: string | null) {
  assertCan(ctx, "settings");
  if (dataUrl) {
    if (!/^data:image\/(png|jpeg|jpg|svg\+xml|webp);base64,/.test(dataUrl)) throw new AppError("Format de logo non supporté (PNG, JPEG, SVG, WebP)");
    if (dataUrl.length > 400_000) throw new AppError("Logo trop volumineux (300 Ko maximum)");
  }
  await db.update(organizations).set({ logo: dataUrl }).where(eq(organizations.id, ctx.orgId));
}

/* ───────────── Numérotation ───────────── */

/** Fixe le premier numéro d'un type de document pour une année (reprise d'un ancien logiciel). */
export async function setInitialNumber(db: DB, ctx: Ctx, type: DocType, year: number, firstNumber: number) {
  assertCan(ctx, "settings");
  if (!(Number.isInteger(firstNumber) && firstNumber >= 1)) throw new AppError("Le numéro initial doit être un entier ≥ 1");
  const used = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.orgId, ctx.orgId), eq(documents.type, type), sql`${documents.number} is not null`, sql`extract(year from ${documents.issueDate}) = ${year}`));
  if (used.length) throw new AppError("Des documents ont déjà été numérotés sur cette année : numéro initial non modifiable");
  const key = `${type}-${year}`;
  await db
    .insert(numberSequences)
    .values({ orgId: ctx.orgId, key, lastValue: firstNumber - 1 })
    .onConflictDoUpdate({ target: [numberSequences.orgId, numberSequences.key], set: { lastValue: firstNumber - 1 } });
}

export async function sequencesFor(db: DB, ctx: Ctx, year: number) {
  const rows = await db.select().from(numberSequences).where(eq(numberSequences.orgId, ctx.orgId));
  return rows.filter((r) => r.key.endsWith(`-${year}`)).map((r) => ({ type: r.key.replace(`-${year}`, ""), next: r.lastValue + 1 }));
}

/* ───────────── Clôture de l'année commerciale ───────────── */

export async function closeYear(db: DB, ctx: Ctx, year: number) {
  assertCan(ctx, "settings");
  const drafts = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.orgId, ctx.orgId), eq(documents.status, "draft"), sql`extract(year from ${documents.issueDate}) = ${year}`));
  if (drafts.length) throw new AppError(`${drafts.length} brouillon(s) daté(s) de ${year} : validez-les ou supprimez-les avant la clôture`);
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const closed = [...new Set([...(org.closedYears ?? []), year])].sort();
  await db.update(organizations).set({ closedYears: closed }).where(eq(organizations.id, ctx.orgId));
  await audit(db, ctx, "close_year", "organization", ctx.orgId, { year });
  return closed;
}

export async function reopenYear(db: DB, ctx: Ctx, year: number) {
  assertCan(ctx, "settings");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  await db.update(organizations).set({ closedYears: (org.closedYears ?? []).filter((y) => y !== year) }).where(eq(organizations.id, ctx.orgId));
  await audit(db, ctx, "reopen_year", "organization", ctx.orgId, { year });
}

