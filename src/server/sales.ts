import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  customers,
  documentLines,
  documents,
  organizations,
  payments,
  suppliers,
  type Document,
  type Organization,
} from "@/db/schema";
import { computeInvoice, paymentStatus, VAT_RATES, type InvoiceLineInput } from "@/lib/tax/invoice";
import { round3 } from "@/lib/money";
import { AppError, addDays, assertCan, audit, formatNumber, nextSequence, notFound, type Ctx } from "./core";
import { postMovement } from "./stock";
import { onInvoiceValidated } from "./actuals";

export type DocType = "quote" | "delivery" | "exit" | "invoice" | "fee_note" | "credit_note" | "receipt";

export const DOC_LABELS: Record<DocType, string> = {
  quote: "Devis",
  delivery: "Bon de livraison",
  exit: "Bon de sortie",
  invoice: "Facture",
  fee_note: "Note d'honoraires",
  credit_note: "Avoir",
  receipt: "Bon d'entrée",
};

/** Documents qui portent le timbre fiscal et la retenue à la source. */
const FISCAL_TYPES: DocType[] = ["invoice", "fee_note"];
/** Documents payables par le client. */
export const PAYABLE_TYPES: DocType[] = ["invoice", "fee_note"];

export interface DocLineInput extends InvoiceLineInput {
  productId?: string | null;
  unit?: string;
  unitCost?: number;
}

export interface DocumentInput {
  type: DocType;
  customerId?: string | null;
  supplierId?: string | null;
  supplierRef?: string | null;
  issueDate: string;
  dueDate?: string | null;
  notes?: string | null;
  projectId?: string | null;
  sourceDocumentId?: string | null;
  lines: DocLineInput[];
}

function prefixFor(org: Organization, type: DocType): string {
  return {
    quote: org.quotePrefix,
    delivery: org.deliveryPrefix,
    exit: org.exitPrefix,
    invoice: org.invoicePrefix,
    fee_note: org.feeNotePrefix,
    credit_note: org.creditNotePrefix,
    receipt: org.receiptPrefix,
  }[type];
}

export function activeVatRates(org: Organization): number[] {
  const r = org.catalogSettings?.vatRates;
  return r && r.length ? r : [...VAT_RATES];
}

export function assertYearOpen(org: Organization, isoDate: string) {
  const y = Number(isoDate.slice(0, 4));
  if ((org.closedYears ?? []).includes(y)) throw new AppError(`L'année commerciale ${y} est clôturée`);
}

async function loadOrg(db: DB, ctx: Ctx) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  return org;
}

async function loadParty(db: DB, ctx: Ctx, input: { type: DocType; customerId?: string | null; supplierId?: string | null }) {
  if (input.type === "receipt") {
    if (!input.supplierId) throw new AppError("Choisissez un fournisseur");
    const [s] = await db.select().from(suppliers).where(and(eq(suppliers.id, input.supplierId), eq(suppliers.orgId, ctx.orgId)));
    if (!s) throw notFound("Fournisseur");
    return { customer: null, supplier: s };
  }
  if (!input.customerId) {
    if (input.type === "exit") return { customer: null, supplier: null };
    throw new AppError("Choisissez un client");
  }
  const [c] = await db.select().from(customers).where(and(eq(customers.id, input.customerId), eq(customers.orgId, ctx.orgId)));
  if (!c) throw notFound("Client");
  return { customer: c, supplier: null };
}

/** Calcule les totaux selon les règles fiscales de la société, du client et du type de document. */
async function computeTotals(db: DB, ctx: Ctx, input: Pick<DocumentInput, "type" | "customerId" | "supplierId" | "lines">) {
  const org = await loadOrg(db, ctx);
  const { customer, supplier } = await loadParty(db, ctx, input);
  const rates = activeVatRates(org);
  for (const l of input.lines) {
    if (!rates.includes(l.vatRate)) throw new AppError(`Le taux de TVA ${l.vatRate} % n'est pas activé pour la société`);
  }
  const fiscal = FISCAL_TYPES.includes(input.type);
  const isFee = input.type === "fee_note";
  const lines = input.type === "receipt" ? input.lines.map((l) => ({ ...l, unitPrice: l.unitCost ?? l.unitPrice })) : input.lines;
  const totals = computeInvoice(
    isFee ? lines.map((l) => ({ ...l, fodec: false })) : lines,
    {
      stampDuty: fiscal ? org.stampDuty : 0,
      vatExempt: customer?.vatExempt ?? false,
      fodecRate: org.fodecRate,
      // Note d'honoraires : retenue à la source sur honoraires quel que soit le montant (3 % par défaut).
      withholdingRate: fiscal ? (isFee ? customer?.withholdingRate || 3 : customer?.withholdingRate ?? 0) : 0,
      vatWithholdingRate: fiscal ? customer?.vatWithholdingRate ?? 0 : 0,
      withholdingThreshold: isFee ? 0 : org.withholdingThreshold,
    },
  );
  return { org, customer, supplier, totals };
}

function totalsColumns(t: ReturnType<typeof computeInvoice>) {
  return {
    totalHT: t.totalHT,
    totalDiscount: t.totalDiscount,
    totalFodec: t.totalFodec,
    totalVat: t.totalVat,
    stampDuty: t.stampDuty,
    totalTTC: t.totalTTC,
    withholdingAmount: t.withholdingAmount,
    vatWithholdingAmount: t.vatWithholdingAmount,
    netToPay: t.netToPay,
    vatSummary: t.vatSummary,
  };
}

function lineRows(documentId: string, t: ReturnType<typeof computeInvoice>, input: DocLineInput[]) {
  return t.lines.map((l, i) => ({
    documentId,
    position: i + 1,
    productId: input[i].productId ?? null,
    description: l.description,
    quantity: l.quantity,
    unit: input[i].unit ?? "U",
    unitPrice: l.unitPrice,
    unitCost: round3(input[i].unitCost ?? 0),
    discountPct: l.discountPct ?? 0,
    vatRate: l.vatRate,
    fodec: !!l.fodec,
    totalHT: l.totalHT,
    fodecAmount: l.fodecAmount,
    vatAmount: l.vatAmount,
    totalTTC: l.totalTTC,
  }));
}

/** Montant TTC déjà crédité (avoirs validés) sur une facture. */
async function creditedAmount(db: DB, invoiceId: string): Promise<number> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${documents.totalTTC}), 0)` })
    .from(documents)
    .where(and(eq(documents.sourceDocumentId, invoiceId), eq(documents.type, "credit_note"), eq(documents.status, "validated")));
  return round3(Number(rows[0]?.total ?? 0));
}

export async function createDocument(db: DB, ctx: Ctx, input: DocumentInput) {
  assertCan(ctx, "sales");
  const { org, customer, totals } = await computeTotals(db, ctx, input);
  assertYearOpen(org, input.issueDate);

  if (input.type === "credit_note") {
    if (!input.sourceDocumentId) throw new AppError("Un avoir doit référencer une facture");
    const src = await getDocumentRow(db, ctx, input.sourceDocumentId);
    if (!PAYABLE_TYPES.includes(src.type) || src.status !== "validated")
      throw new AppError("L'avoir doit porter sur une facture validée");
    if (src.customerId !== input.customerId) throw new AppError("Le client de l'avoir doit être celui de la facture");
    const already = await creditedAmount(db, src.id);
    const creditable = round3(src.totalTTC - src.stampDuty - already);
    if (totals.totalTTC > creditable + 0.0005)
      throw new AppError(`Le montant de l'avoir dépasse le montant restant à créditer (${creditable.toFixed(3)} TND)`);
  }

  const terms = customer?.paymentTermsDays ?? org.defaultPaymentTermsDays;
  const dueDate = input.dueDate ?? (PAYABLE_TYPES.includes(input.type) ? addDays(input.issueDate, terms) : null);

  return db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(documents)
      .values({
        orgId: ctx.orgId,
        type: input.type,
        customerId: input.type === "receipt" ? null : input.customerId ?? null,
        supplierId: input.type === "receipt" ? input.supplierId ?? null : null,
        supplierRef: input.supplierRef ?? null,
        projectId: input.projectId ?? null,
        sourceDocumentId: input.sourceDocumentId ?? null,
        issueDate: input.issueDate,
        dueDate,
        notes: input.notes ?? null,
        createdBy: ctx.userId,
        ...totalsColumns(totals),
      })
      .returning();
    await tx.insert(documentLines).values(lineRows(doc.id, totals, input.lines));
    await audit(tx as unknown as DB, ctx, "create", input.type, doc.id, { totalTTC: totals.totalTTC });
    return doc;
  });
}

export async function updateDraftDocument(db: DB, ctx: Ctx, id: string, input: Omit<DocumentInput, "type">) {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, id);
  if (doc.status !== "draft") throw new AppError("Seuls les brouillons peuvent être modifiés");
  const { org, totals } = await computeTotals(db, ctx, { ...input, type: doc.type });
  assertYearOpen(org, input.issueDate);
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(documents)
      .set({
        customerId: doc.type === "receipt" ? null : input.customerId ?? null,
        supplierId: doc.type === "receipt" ? input.supplierId ?? null : null,
        supplierRef: input.supplierRef ?? null,
        issueDate: input.issueDate,
        dueDate: input.dueDate ?? doc.dueDate,
        notes: input.notes ?? null,
        projectId: input.projectId ?? doc.projectId,
        ...totalsColumns(totals),
      })
      .where(eq(documents.id, id))
      .returning();
    await tx.delete(documentLines).where(eq(documentLines.documentId, id));
    await tx.insert(documentLines).values(lineRows(id, totals, input.lines));
    return updated;
  });
}

async function getDocumentRow(db: DB, ctx: Ctx, id: string): Promise<Document> {
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.orgId, ctx.orgId)));
  if (!doc) throw notFound("Document");
  return doc;
}

/** Nombre de documents validés sur l'année (compteur d'abonnement). */
export async function documentCounters(db: DB, ctx: Ctx, year: number) {
  const rows = await db
    .select({ type: documents.type, status: documents.status, n: sql<number>`count(*)::int` })
    .from(documents)
    .where(and(eq(documents.orgId, ctx.orgId), sql`extract(year from ${documents.issueDate}) = ${year}`))
    .groupBy(documents.type, documents.status);
  const org = await loadOrg(db, ctx);
  const byType = Object.fromEntries(
    (Object.keys(DOC_LABELS) as DocType[]).map((t) => [
      t,
      {
        validated: rows.filter((r) => r.type === t && r.status !== "draft").reduce((a, r) => a + Number(r.n), 0),
        drafts: rows.filter((r) => r.type === t && r.status === "draft").reduce((a, r) => a + Number(r.n), 0),
      },
    ]),
  ) as Record<DocType, { validated: number; drafts: number }>;
  const used = Object.values(byType).reduce((a, v) => a + v.validated, 0);
  const quota = org.subscription?.docQuota ?? 1000;
  return { year, byType, used, quota, remaining: Math.max(0, quota - used) };
}

/**
 * Validation : numéro définitif et continu, mouvements de stock, et synchronisation
 * vers les projets (ventes facturées). Une facture validée devient non modifiable.
 */
export async function validateDocument(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, id);
  if (doc.status !== "draft") throw new AppError("Ce document a déjà été validé");
  const org = await loadOrg(db, ctx);
  assertYearOpen(org, doc.issueDate);
  const year = Number(doc.issueDate.slice(0, 4));
  const counters = await documentCounters(db, ctx, year);
  if (counters.remaining <= 0) throw new AppError("Quota de documents de l'abonnement atteint pour cette année");

  const lines = await db.select().from(documentLines).where(eq(documentLines.documentId, id)).orderBy(asc(documentLines.position));

  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const seq = await nextSequence(t, ctx.orgId, `${doc.type}-${year}`);
    const number = formatNumber(prefixFor(org, doc.type), year, seq);

    // Mouvements de stock
    let stockPosted = false;
    const fromDeliveries =
      doc.type === "invoice" &&
      (
        await tx
          .select({ id: documents.id })
          .from(documents)
          .where(and(eq(documents.invoiceId, id), inArray(documents.type, ["delivery", "exit"])))
      ).length > 0;
    let sourceInvoicePosted = false;
    if (doc.type === "credit_note" && doc.sourceDocumentId) {
      const [src] = await tx.select().from(documents).where(eq(documents.id, doc.sourceDocumentId));
      sourceInvoicePosted = !!src?.stockPosted;
    }
    const direction =
      doc.type === "receipt" ? 1 :
      doc.type === "delivery" || doc.type === "exit" || (doc.type === "invoice" && !fromDeliveries) ? -1 :
      doc.type === "credit_note" && sourceInvoicePosted ? 1 : 0;
    if (direction !== 0) {
      for (const l of lines) {
        if (!l.productId) continue;
        const mv = await postMovement(t, ctx, {
          productId: l.productId,
          quantity: direction * l.quantity,
          kind: ({ receipt: "receipt", credit_note: "credit", invoice: "invoice", delivery: "delivery", exit: "exit" } as const)[doc.type as "receipt"] ?? "invoice",
          date: doc.issueDate,
          documentId: id,
          unitCost: doc.type === "receipt" ? l.unitCost || l.unitPrice : undefined,
          label: `${DOC_LABELS[doc.type]} ${number}`,
        });
        if (mv) stockPosted = true;
      }
    }

    const [updated] = await tx
      .update(documents)
      .set({ number, status: doc.type === "quote" ? "sent" : "validated", validatedAt: new Date(), stockPosted })
      .where(eq(documents.id, id))
      .returning();
    await audit(t, ctx, "validate", doc.type, id, { number });
    if ((doc.type === "invoice" || doc.type === "credit_note") && doc.projectId) {
      await onInvoiceValidated(t, ctx, updated);
    }
    return updated;
  });
}

export async function setQuoteStatus(db: DB, ctx: Ctx, id: string, status: "accepted" | "rejected") {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, id);
  if (doc.type !== "quote") throw new AppError("Action réservée aux devis");
  if (doc.status !== "sent") throw new AppError("Le devis doit être envoyé avant d'être accepté ou refusé");
  const [u] = await db.update(documents).set({ status }).where(eq(documents.id, id)).returning();
  await audit(db, ctx, status, "quote", id);
  return u;
}

async function copyLines(db: DB, ids: string[]) {
  const lines = await db.select().from(documentLines).where(inArray(documentLines.documentId, ids)).orderBy(asc(documentLines.position));
  return lines.map((l) => ({
    productId: l.productId,
    description: l.description,
    quantity: l.quantity,
    unit: l.unit,
    unitPrice: l.unitPrice,
    discountPct: l.discountPct,
    vatRate: l.vatRate,
    fodec: l.fodec,
  }));
}

/** Transforme un devis en facture ou en bon de livraison (brouillon). */
export async function convertQuote(db: DB, ctx: Ctx, quoteId: string, target: "invoice" | "delivery", issueDate: string) {
  const quote = await getDocumentRow(db, ctx, quoteId);
  if (quote.type !== "quote") throw new AppError("Seul un devis peut être transformé");
  if (!["sent", "accepted"].includes(quote.status)) throw new AppError("Le devis doit être envoyé ou accepté");
  const existing = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.sourceDocumentId, quoteId), inArray(documents.type, ["invoice", "delivery"])));
  if (existing.length) throw new AppError("Ce devis a déjà été transformé", "CONFLICT");
  if (quote.status === "sent") await db.update(documents).set({ status: "accepted" }).where(eq(documents.id, quoteId));
  return createDocument(db, ctx, {
    type: target,
    customerId: quote.customerId,
    issueDate,
    projectId: quote.projectId,
    sourceDocumentId: quoteId,
    notes: quote.number ? `Suivant devis ${quote.number}` : null,
    lines: await copyLines(db, [quoteId]),
  });
}

export const convertQuoteToInvoice = (db: DB, ctx: Ctx, quoteId: string, issueDate: string) =>
  convertQuote(db, ctx, quoteId, "invoice", issueDate);

/** Regroupe un ou plusieurs bons de livraison validés d'un même client en une facture. */
export async function invoiceDeliveries(db: DB, ctx: Ctx, deliveryIds: string[], issueDate: string) {
  assertCan(ctx, "sales");
  if (!deliveryIds.length) throw new AppError("Sélectionnez au moins un bon de livraison");
  const bls = await db.select().from(documents).where(and(eq(documents.orgId, ctx.orgId), inArray(documents.id, deliveryIds)));
  if (bls.length !== deliveryIds.length) throw notFound("Bon de livraison");
  if (bls.some((b) => b.type !== "delivery" || b.status !== "validated")) throw new AppError("Seuls des bons de livraison validés peuvent être facturés");
  if (bls.some((b) => b.invoiceId)) throw new AppError("Un des bons de livraison est déjà facturé");
  if (new Set(bls.map((b) => b.customerId)).size > 1) throw new AppError("Les bons de livraison doivent concerner le même client");
  const invoice = await createDocument(db, ctx, {
    type: "invoice",
    customerId: bls[0].customerId,
    issueDate,
    notes: `Suivant BL ${bls.map((b) => b.number).join(", ")}`,
    lines: await copyLines(db, deliveryIds),
  });
  await db.update(documents).set({ invoiceId: invoice.id }).where(inArray(documents.id, deliveryIds));
  return invoice;
}

/** Avoir total sur une facture / note d'honoraires validée. */
export async function createFullCreditNote(db: DB, ctx: Ctx, invoiceId: string, issueDate: string, reason?: string) {
  const inv = await getDocumentRow(db, ctx, invoiceId);
  return createDocument(db, ctx, {
    type: "credit_note",
    customerId: inv.customerId,
    issueDate,
    sourceDocumentId: invoiceId,
    projectId: inv.projectId,
    notes: reason ?? `Avoir sur ${DOC_LABELS[inv.type].toLowerCase()} ${inv.number}`,
    lines: await copyLines(db, [invoiceId]),
  });
}

export async function deleteDraft(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, id);
  if (doc.status !== "draft") throw new AppError("Un document validé ne peut pas être supprimé (émettez un avoir)");
  await db.transaction(async (tx) => {
    await tx.update(documents).set({ invoiceId: null }).where(eq(documents.invoiceId, id));
    const { releaseInvoiceActuals } = await import("./actuals");
    await releaseInvoiceActuals(tx as unknown as DB, id);
    await tx.delete(documents).where(eq(documents.id, id));
  });
  await audit(db, ctx, "delete", doc.type, id);
}

export async function documentBalance(db: DB, doc: Document) {
  const credited = PAYABLE_TYPES.includes(doc.type) ? await creditedAmount(db, doc.id) : 0;
  const balance = round3(Math.max(0, doc.netToPay - doc.paidAmount - credited));
  return { credited, balance, status: paymentStatus(round3(doc.netToPay - credited), doc.paidAmount) };
}

export async function addPayment(
  db: DB,
  ctx: Ctx,
  input: {
    documentId: string;
    date: string;
    amount: number;
    method: "cash" | "check" | "transfer" | "card" | "bill";
    reference?: string;
    bank?: string;
    dueDate?: string | null;
  },
) {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, input.documentId);
  if (!PAYABLE_TYPES.includes(doc.type) || doc.status !== "validated")
    throw new AppError("Un règlement ne peut être saisi que sur une facture validée");
  if (!(input.amount > 0)) throw new AppError("Le montant du règlement doit être positif");
  const { balance } = await documentBalance(db, doc);
  if (round3(input.amount) > balance + 0.0005) throw new AppError(`Le règlement dépasse le reste à payer (${balance.toFixed(3)} TND)`);
  return db.transaction(async (tx) => {
    const [p] = await tx
      .insert(payments)
      .values({ ...input, dueDate: input.dueDate || null, amount: round3(input.amount), orgId: ctx.orgId })
      .returning();
    await tx.update(documents).set({ paidAmount: round3(doc.paidAmount + input.amount) }).where(eq(documents.id, doc.id));
    await audit(tx as unknown as DB, ctx, "payment", doc.type, doc.id, { amount: input.amount });
    return p;
  });
}

export async function listPayments(db: DB, ctx: Ctx, from?: string, to?: string) {
  const conds = [eq(payments.orgId, ctx.orgId)];
  if (from) conds.push(gte(payments.date, from));
  if (to) conds.push(lte(payments.date, to));
  return db
    .select({ payment: payments, number: documents.number, type: documents.type, customerName: customers.name, documentId: documents.id })
    .from(payments)
    .innerJoin(documents, eq(documents.id, payments.documentId))
    .leftJoin(customers, eq(customers.id, documents.customerId))
    .where(and(...conds))
    .orderBy(desc(payments.date));
}

export async function getDocument(db: DB, ctx: Ctx, id: string) {
  const doc = await getDocumentRow(db, ctx, id);
  const [customer] = doc.customerId ? await db.select().from(customers).where(eq(customers.id, doc.customerId)) : [null];
  const [supplier] = doc.supplierId ? await db.select().from(suppliers).where(eq(suppliers.id, doc.supplierId)) : [null];
  const lines = await db.select().from(documentLines).where(eq(documentLines.documentId, id)).orderBy(asc(documentLines.position));
  const pays = await db.select().from(payments).where(eq(payments.documentId, id)).orderBy(asc(payments.date));
  const related = await db
    .select({ id: documents.id, type: documents.type, number: documents.number, status: documents.status, totalTTC: documents.totalTTC })
    .from(documents)
    .where(and(eq(documents.orgId, ctx.orgId), sql`(${documents.sourceDocumentId} = ${id} or ${documents.invoiceId} = ${id})`));
  const sourceIds = [doc.sourceDocumentId, doc.invoiceId].filter(Boolean) as string[];
  const sources = sourceIds.length
    ? await db.select({ id: documents.id, type: documents.type, number: documents.number }).from(documents).where(inArray(documents.id, sourceIds))
    : [];
  const bal = await documentBalance(db, doc);
  return { doc, customer: customer ?? null, supplier: supplier ?? null, lines, payments: pays, related, source: sources[0] ?? null, sources, ...bal };
}

export async function listDocuments(db: DB, ctx: Ctx, type: DocType, status?: string) {
  const conds = [eq(documents.orgId, ctx.orgId), eq(documents.type, type)];
  if (status) conds.push(eq(documents.status, status as Document["status"]));
  return db
    .select({
      id: documents.id,
      number: documents.number,
      status: documents.status,
      issueDate: documents.issueDate,
      dueDate: documents.dueDate,
      totalHT: documents.totalHT,
      totalVat: documents.totalVat,
      totalTTC: documents.totalTTC,
      netToPay: documents.netToPay,
      paidAmount: documents.paidAmount,
      invoiceId: documents.invoiceId,
      projectId: documents.projectId,
      customerName: sql<string>`coalesce(${customers.name}, ${suppliers.name}, '—')`,
      customerId: documents.customerId,
      supplierId: documents.supplierId,
    })
    .from(documents)
    .leftJoin(customers, eq(customers.id, documents.customerId))
    .leftJoin(suppliers, eq(suppliers.id, documents.supplierId))
    .where(and(...conds))
    .orderBy(desc(documents.issueDate), desc(documents.createdAt));
}

/** Bons de livraison validés non encore facturés. */
export async function uninvoicedDeliveries(db: DB, ctx: Ctx) {
  return (await listDocuments(db, ctx, "delivery", "validated")).filter((d) => !d.invoiceId);
}

/** Factures validées en retard de paiement. */
export async function overdueInvoices(db: DB, ctx: Ctx, asOf: string) {
  const rows = [...(await listDocuments(db, ctx, "invoice", "validated")), ...(await listDocuments(db, ctx, "fee_note", "validated"))];
  return rows.filter((r) => r.dueDate && r.dueDate < asOf && round3(r.netToPay - r.paidAmount) > 0);
}

/**
 * Journal de vente : factures, notes d'honoraires et avoirs validés sur une période,
 * ventilés par taux de TVA (19 / 13 / 7 / 0 %).
 */
export async function salesJournal(db: DB, ctx: Ctx, from: string, to: string) {
  const rows = await db
    .select({ doc: documents, customerName: customers.name, customerTaxId: customers.taxId })
    .from(documents)
    .leftJoin(customers, eq(customers.id, documents.customerId))
    .where(
      and(
        eq(documents.orgId, ctx.orgId),
        inArray(documents.type, ["invoice", "fee_note", "credit_note"]),
        eq(documents.status, "validated"),
        gte(documents.issueDate, from),
        lte(documents.issueDate, to),
      ),
    )
    .orderBy(asc(documents.issueDate), asc(documents.number));
  const lines = rows.map(({ doc, customerName, customerTaxId }) => {
    const s = doc.type === "credit_note" ? -1 : 1;
    const vat = (r: number) => round3(s * (doc.vatSummary.find((v) => v.rate === r)?.amount ?? 0));
    return {
      id: doc.id,
      date: doc.issueDate,
      number: doc.number,
      type: doc.type,
      customerName,
      customerTaxId,
      totalHT: round3(s * doc.totalHT),
      fodec: round3(s * doc.totalFodec),
      vat19: vat(19),
      vat13: vat(13),
      vat7: vat(7),
      totalVat: round3(s * doc.totalVat),
      stamp: round3(s * doc.stampDuty),
      totalTTC: round3(s * doc.totalTTC),
      withholding: round3(s * doc.withholdingAmount),
    };
  });
  const sum = (k: keyof (typeof lines)[number]) => round3(lines.reduce((a, l) => a + Number(l[k]), 0));
  return {
    from,
    to,
    lines,
    totals: {
      totalHT: sum("totalHT"),
      fodec: sum("fodec"),
      vat19: sum("vat19"),
      vat13: sum("vat13"),
      vat7: sum("vat7"),
      totalVat: sum("totalVat"),
      stamp: sum("stamp"),
      totalTTC: sum("totalTTC"),
      withholding: sum("withholding"),
    },
  };
}

/** Synthèse TVA : collectée (ventes) − déductible (bons d'entrée) = TVA à payer. */
export async function vatSummary(db: DB, ctx: Ctx, from: string, to: string) {
  const journal = await salesJournal(db, ctx, from, to);
  const receipts = await db
    .select({ vat: documents.totalVat })
    .from(documents)
    .where(and(eq(documents.orgId, ctx.orgId), eq(documents.type, "receipt"), eq(documents.status, "validated"), gte(documents.issueDate, from), lte(documents.issueDate, to)));
  const deductible = round3(receipts.reduce((a, r) => a + r.vat, 0));
  return { collected: journal.totals.totalVat, deductible, payable: round3(journal.totals.totalVat - deductible), stamps: journal.totals.stamp };
}

export async function documentsByIds(db: DB, ctx: Ctx, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(documents).where(and(eq(documents.orgId, ctx.orgId), inArray(documents.id, ids)));
}

export async function documentsForProject(db: DB, ctx: Ctx, projectId: string) {
  return db.select().from(documents).where(and(eq(documents.orgId, ctx.orgId), eq(documents.projectId, projectId))).orderBy(desc(documents.issueDate));
}

