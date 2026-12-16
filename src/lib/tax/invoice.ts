/**
 * Moteur de calcul des documents de vente tunisiens (devis, factures, avoirs).
 *
 * Règles appliquées (paramétrables par société / client) :
 *  - TVA : 19 %, 13 %, 7 % ou 0 % par ligne (Code de la TVA, art. 7).
 *  - FODEC : 1 % du HT pour les produits industriels assujettis ; il entre dans l'assiette de la TVA.
 *  - Droit de timbre fiscal : 1,000 TND par facture (montant paramétrable — p. ex. 1,500 / 2,000 TND
 *    pour les grandes surfaces depuis la LF 2026).
 *  - Client en suspension de TVA (exportateur, attestation) : TVA à 0, mention « TVA suspendue ».
 *  - Retenue à la source (RS) sur le montant TTC lorsque le total atteint le seuil (1 000 TND par défaut).
 *  - Retenue à la source TVA (25 % ou 100 %) pour les clients publics.
 */
import { round3, sum } from "../money";

export const VAT_RATES = [19, 13, 7, 0] as const;
export type VatRate = (typeof VAT_RATES)[number];

export interface InvoiceLineInput {
  description: string;
  quantity: number;
  unitPrice: number; // Prix unitaire HT
  discountPct?: number; // Remise ligne en %
  vatRate: number;
  fodec?: boolean;
}

export interface InvoiceOptions {
  /** Droit de timbre en TND (0 pour ne pas l'appliquer — ex. devis). */
  stampDuty?: number;
  /** Client en suspension de TVA. */
  vatExempt?: boolean;
  /** Taux de retenue à la source (%) appliqué au TTC, ex. 1, 1.5, 3, 10. */
  withholdingRate?: number;
  /** Seuil TTC à partir duquel la retenue s'applique. */
  withholdingThreshold?: number;
  /** Retenue à la source sur la TVA (%) — 25 % ou 100 % pour certains organismes publics. */
  vatWithholdingRate?: number;
  /** Taux FODEC (%) — 1 % par défaut. */
  fodecRate?: number;
}

export interface ComputedLine extends InvoiceLineInput {
  grossHT: number;
  discountAmount: number;
  totalHT: number;
  fodecAmount: number;
  vatBase: number;
  vatAmount: number;
  totalTTC: number;
}

export interface VatSummaryRow {
  rate: number;
  base: number;
  amount: number;
}

export interface InvoiceTotals {
  lines: ComputedLine[];
  totalGrossHT: number;
  totalDiscount: number;
  totalHT: number;
  totalFodec: number;
  vatSummary: VatSummaryRow[];
  totalVat: number;
  stampDuty: number;
  totalTTC: number;
  withholdingBase: number;
  withholdingAmount: number;
  vatWithholdingAmount: number;
  netToPay: number;
}

export class InvoiceValidationError extends Error {}

export function validateLine(line: InvoiceLineInput): void {
  if (!line.description?.trim()) throw new InvoiceValidationError("La désignation est obligatoire");
  if (!(line.quantity > 0)) throw new InvoiceValidationError("La quantité doit être positive");
  if (!(line.unitPrice >= 0)) throw new InvoiceValidationError("Le prix unitaire ne peut pas être négatif");
  const d = line.discountPct ?? 0;
  if (d < 0 || d > 100) throw new InvoiceValidationError("La remise doit être comprise entre 0 et 100 %");
  if (!(VAT_RATES as readonly number[]).includes(line.vatRate))
    throw new InvoiceValidationError(`Taux de TVA invalide : ${line.vatRate} %`);
}

export function computeLine(line: InvoiceLineInput, opts: InvoiceOptions = {}): ComputedLine {
  validateLine(line);
  const fodecRate = opts.fodecRate ?? 1;
  const grossHT = round3(line.quantity * line.unitPrice);
  const discountAmount = round3(grossHT * ((line.discountPct ?? 0) / 100));
  const totalHT = round3(grossHT - discountAmount);
  const fodecAmount = line.fodec ? round3(totalHT * (fodecRate / 100)) : 0;
  const vatBase = round3(totalHT + fodecAmount);
  const effectiveRate = opts.vatExempt ? 0 : line.vatRate;
  const vatAmount = round3(vatBase * (effectiveRate / 100));
  return {
    ...line,
    vatRate: effectiveRate,
    grossHT,
    discountAmount,
    totalHT,
    fodecAmount,
    vatBase,
    vatAmount,
    totalTTC: round3(vatBase + vatAmount),
  };
}

export function computeInvoice(lines: InvoiceLineInput[], opts: InvoiceOptions = {}): InvoiceTotals {
  if (lines.length === 0) throw new InvoiceValidationError("Le document doit contenir au moins une ligne");

  const computed = lines.map((l) => computeLine(l, opts));

  // Récapitulatif TVA par taux (obligatoire sur la facture)
  const byRate = new Map<number, VatSummaryRow>();
  for (const l of computed) {
    const row = byRate.get(l.vatRate) ?? { rate: l.vatRate, base: 0, amount: 0 };
    row.base = round3(row.base + l.vatBase);
    row.amount = round3(row.amount + l.vatAmount);
    byRate.set(l.vatRate, row);
  }
  const vatSummary = [...byRate.values()].sort((a, b) => b.rate - a.rate);

  const totalGrossHT = sum(computed.map((l) => l.grossHT));
  const totalDiscount = sum(computed.map((l) => l.discountAmount));
  const totalHT = sum(computed.map((l) => l.totalHT));
  const totalFodec = sum(computed.map((l) => l.fodecAmount));
  const totalVat = sum(vatSummary.map((r) => r.amount));
  const stampDuty = round3(opts.stampDuty ?? 0);
  const totalTTC = round3(totalHT + totalFodec + totalVat + stampDuty);

  // Retenue à la source : assiette = TTC hors timbre, si le seuil est atteint.
  const withholdingBase = round3(totalTTC - stampDuty);
  const threshold = opts.withholdingThreshold ?? 1000;
  const rsRate = opts.withholdingRate ?? 0;
  const withholdingAmount =
    rsRate > 0 && withholdingBase >= threshold ? round3(withholdingBase * (rsRate / 100)) : 0;
  const vatWithholdingAmount =
    (opts.vatWithholdingRate ?? 0) > 0 && withholdingBase >= threshold
      ? round3(totalVat * ((opts.vatWithholdingRate ?? 0) / 100))
      : 0;

  return {
    lines: computed,
    totalGrossHT,
    totalDiscount,
    totalHT,
    totalFodec,
    vatSummary,
    totalVat,
    stampDuty,
    totalTTC,
    withholdingBase,
    withholdingAmount,
    vatWithholdingAmount,
    netToPay: round3(totalTTC - withholdingAmount - vatWithholdingAmount),
  };
}

/** Statut de paiement dérivé des encaissements. */
export function paymentStatus(netToPay: number, paid: number): "unpaid" | "partial" | "paid" {
  const p = round3(paid);
  if (p <= 0) return "unpaid";
  if (p + 0.0005 >= round3(netToPay)) return "paid";
  return "partial";
}
