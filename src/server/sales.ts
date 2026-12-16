import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { customers, documentLines, documents, organizations, payments, type Document } from "@/db/schema";
import { computeInvoice, paymentStatus, type InvoiceLineInput } from "@/lib/tax/invoice";
import { round3 } from "@/lib/money";
import { AppError, addDays, assertCan, audit, formatNumber, nextSequence, notFound, type Ctx } from "./core";

export type DocType = "quote" | "invoice" | "credit_note";

export interface DocLineInput extends InvoiceLineInput {
  productId?: string | null;
  unit?: string;
}

export interface DocumentInput {
  type: DocType;
  customerId: string;
  issueDate: string;
  dueDate?: string | null;
  notes?: string | null;
  projectId?: string | null;
  sourceDocumentId?: string | null;
  lines: DocLineInput[];
}

export const DOC_LABELS: Record<DocType, string> = {
  quote: "Devis",
  invoice: "Facture",
  credit_note: "Avoir",
};

async function loadOrgAndCustomer(db: DB, ctx: Ctx, customerId: string) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.orgId, ctx.orgId)));
  if (!customer) throw notFound("Client");
  return { org, customer };
}

/** Calcule les totaux selon les règles fiscales de la société et du client. */
async function computeTotals(db: DB, ctx: Ctx, type: DocType, customerId: string, lines: DocLineInput[]) {
  const { org, customer } = await loadOrgAndCustomer(db, ctx, customerId);
  const totals = computeInvoice(lines, {
    // Le timbre fiscal s'applique aux factures (pas aux devis ; non restitué sur avoir).
    stampDuty: type === "invoice" ? org.stampDuty : 0,
    vatExempt: customer.vatExempt,
    fodecRate: org.fodecRate,
    withholdingRate: type === "invoice" ? customer.withholdingRate : 0,
    vatWithholdingRate: type === "invoice" ? customer.vatWithholdingRate : 0,
    withholdingThreshold: org.withholdingThreshold,
  });
  return { org, customer, totals };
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
    .where(
      and(
        eq(documents.sourceDocumentId, invoiceId),
        eq(documents.type, "credit_note"),
        eq(documents.status, "validated"),
      ),
    );
  return round3(Number(rows[0]?.total ?? 0));
}

export async function createDocument(db: DB, ctx: Ctx, input: DocumentInput) {
  assertCan(ctx, "sales");
  const { org, customer, totals } = await computeTotals(db, ctx, input.type, input.customerId, input.lines);

  if (input.type === "credit_note") {
    if (!input.sourceDocumentId) throw new AppError("Un avoir doit référencer une facture");
    const src = await getDocumentRow(db, ctx, input.sourceDocumentId);
    if (src.type !== "invoice" || src.status !== "validated")
      throw new AppError("L'avoir doit porter sur une facture validée");
    if (src.customerId !== input.customerId) throw new AppError("Le client de l'avoir doit être celui de la facture");
    const already = await creditedAmount(db, src.id);
    const creditable = round3(src.totalTTC - src.stampDuty - already);
    if (totals.totalTTC > creditable + 0.0005)
      throw new AppError(`Le montant de l'avoir dépasse le montant restant à créditer (${creditable.toFixed(3)} TND)`);
  }

  const dueDate =
    input.dueDate ??
    (input.type === "invoice" ? addDays(input.issueDate, customer.paymentTermsDays ?? org.defaultPaymentTermsDays) : null);

  return db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(documents)
      .values({
        orgId: ctx.orgId,
        type: input.type,
        customerId: input.customerId,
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
  const { totals } = await computeTotals(db, ctx, doc.type, input.customerId, input.lines);
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(documents)
      .set({
        customerId: input.customerId,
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
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.orgId, ctx.orgId)));
  if (!doc) throw notFound("Document");
  return doc;
}

/**
 * Validation : attribue un numéro définitif et continu (FA-2026-00001).
 * Une facture validée devient non modifiable ; toute correction passe par un avoir.
 */
export async function validateDocument(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, id);
  if (doc.status !== "draft") throw new AppError("Ce document a déjà été validé");
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  const year = Number(doc.issueDate.slice(0, 4));
  const prefix =
    doc.type === "invoice" ? org.invoicePrefix : doc.type === "quote" ? org.quotePrefix : org.creditNotePrefix;
  return db.transaction(async (tx) => {
    const seq = await nextSequence(tx as unknown as DB, ctx.orgId, `${doc.type}-${year}`);
    const [updated] = await tx
      .update(documents)
      .set({
        number: formatNumber(prefix, year, seq),
        status: doc.type === "quote" ? "sent" : "validated",
        validatedAt: new Date(),
      })
      .where(eq(documents.id, id))
      .returning();
    await audit(tx as unknown as DB, ctx, "validate", doc.type, id, { number: updated.number });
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

/** Transforme un devis accepté en facture brouillon (reprise des lignes). */
export async function convertQuoteToInvoice(db: DB, ctx: Ctx, quoteId: string, issueDate: string) {
  const quote = await getDocumentRow(db, ctx, quoteId);
  if (quote.type !== "quote") throw new AppError("Seul un devis peut être transformé en facture");
  if (!["sent", "accepted"].includes(quote.status)) throw new AppError("Le devis doit être envoyé ou accepté");
  const existing = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.sourceDocumentId, quoteId), eq(documents.type, "invoice")));
  if (existing.length) throw new AppError("Ce devis a déjà été transformé en facture", "CONFLICT");
  const lines = await db
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, quoteId))
    .orderBy(asc(documentLines.position));
  if (quote.status === "sent") await db.update(documents).set({ status: "accepted" }).where(eq(documents.id, quoteId));
  return createDocument(db, ctx, {
    type: "invoice",
    customerId: quote.customerId,
    issueDate,
    projectId: quote.projectId,
    sourceDocumentId: quoteId,
    notes: quote.number ? `Suivant devis ${quote.number}` : null,
    lines: lines.map((l) => ({
      productId: l.productId,
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      discountPct: l.discountPct,
      vatRate: l.vatRate,
      fodec: l.fodec,
    })),
  });
}

/** Avoir total sur une facture validée. */
export async function createFullCreditNote(db: DB, ctx: Ctx, invoiceId: string, issueDate: string, reason?: string) {
  const inv = await getDocumentRow(db, ctx, invoiceId);
  const lines = await db
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, invoiceId))
    .orderBy(asc(documentLines.position));
  return createDocument(db, ctx, {
    type: "credit_note",
    customerId: inv.customerId,
    issueDate,
    sourceDocumentId: invoiceId,
    projectId: inv.projectId,
    notes: reason ?? `Avoir sur facture ${inv.number}`,
    lines: lines.map((l) => ({
      productId: l.productId,
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      discountPct: l.discountPct,
      vatRate: l.vatRate,
      fodec: l.fodec,
    })),
  });
}

export async function deleteDraft(db: DB, ctx: Ctx, id: string) {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, id);
  if (doc.status !== "draft") throw new AppError("Un document validé ne peut pas être supprimé (émettez un avoir)");
  await db.delete(documents).where(eq(documents.id, id));
  await audit(db, ctx, "delete", doc.type, id);
}

export async function documentBalance(db: DB, doc: Document) {
  const credited = doc.type === "invoice" ? await creditedAmount(db, doc.id) : 0;
  const balance = round3(Math.max(0, doc.netToPay - doc.paidAmount - credited));
  return { credited, balance, status: paymentStatus(round3(doc.netToPay - credited), doc.paidAmount) };
}

export async function addPayment(
  db: DB,
  ctx: Ctx,
  input: { documentId: string; date: string; amount: number; method: "cash" | "check" | "transfer" | "card" | "bill"; reference?: string },
) {
  assertCan(ctx, "sales");
  const doc = await getDocumentRow(db, ctx, input.documentId);
  if (doc.type !== "invoice" || doc.status !== "validated")
    throw new AppError("Un règlement ne peut être saisi que sur une facture validée");
  if (!(input.amount > 0)) throw new AppError("Le montant du règlement doit être positif");
  const { balance } = await documentBalance(db, doc);
  if (round3(input.amount) > balance + 0.0005)
    throw new AppError(`Le règlement dépasse le reste à payer (${balance.toFixed(3)} TND)`);
  return db.transaction(async (tx) => {
    const [p] = await tx
      .insert(payments)
      .values({ ...input, amount: round3(input.amount), orgId: ctx.orgId })
      .returning();
    await tx
      .update(documents)
      .set({ paidAmount: round3(doc.paidAmount + input.amount) })
      .where(eq(documents.id, doc.id));
    await audit(tx as unknown as DB, ctx, "payment", "invoice", doc.id, { amount: input.amount });
    return p;
  });
}

export async function getDocument(db: DB, ctx: Ctx, id: string) {
  const doc = await getDocumentRow(db, ctx, id);
  const [customer] = await db.select().from(customers).where(eq(customers.id, doc.customerId));
  const lines = await db
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, id))
    .orderBy(asc(documentLines.position));
  const pays = await db.select().from(payments).where(eq(payments.documentId, id)).orderBy(asc(payments.date));
  const related = await db
    .select({ id: documents.id, type: documents.type, number: documents.number, status: documents.status, totalTTC: documents.totalTTC })
    .from(documents)
    .where(and(eq(documents.orgId, ctx.orgId), eq(documents.sourceDocumentId, id)));
  const source = doc.sourceDocumentId
    ? (
        await db
          .select({ id: documents.id, type: documents.type, number: documents.number })
          .from(documents)
          .where(eq(documents.id, doc.sourceDocumentId))
      )[0]
    : null;
  const bal = await documentBalance(db, doc);
  return { doc, customer, lines, payments: pays, related, source, ...bal };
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
      totalTTC: documents.totalTTC,
      netToPay: documents.netToPay,
      paidAmount: documents.paidAmount,
      customerName: customers.name,
      customerId: documents.customerId,
    })
    .from(documents)
    .innerJoin(customers, eq(customers.id, documents.customerId))
    .where(and(...conds))
    .orderBy(desc(documents.issueDate), desc(documents.createdAt));
}

/** Factures validées en retard de paiement. */
export async function overdueInvoices(db: DB, ctx: Ctx, asOf: string) {
  const rows = await listDocuments(db, ctx, "invoice", "validated");
  return rows.filter((r) => r.dueDate && r.dueDate < asOf && round3(r.netToPay - r.paidAmount) > 0);
}

export async function documentsByIds(db: DB, ctx: Ctx, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(documents).where(and(eq(documents.orgId, ctx.orgId), inArray(documents.id, ids)));
}
