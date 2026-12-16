"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { computeInvoice, VAT_RATES } from "@/lib/tax/invoice";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { formatTND } from "@/lib/money";
import { ActionForm, SubmitButton } from "./action-form";
import { saveDocumentAction } from "@/app/actions/sales";

interface Opt {
  id: string;
  name: string;
}
interface CustomerOpt extends Opt {
  code: string;
  vatExempt: boolean;
  withholdingRate: number;
  vatWithholdingRate: number;
}
interface ProductOpt extends Opt {
  reference: string;
  unit: string;
  unitPrice: number;
  vatRate: number;
  fodec: boolean;
}
export interface EditorLine {
  productId?: string | null;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPct: number;
  vatRate: number;
  fodec: boolean;
}

const emptyLine = (): EditorLine => ({ description: "", quantity: 1, unit: "U", unitPrice: 0, discountPct: 0, vatRate: 19, fodec: false });

export function DocumentEditor({
  type,
  customers,
  products,
  projects,
  org,
  initial,
}: {
  type: "quote" | "invoice" | "credit_note";
  customers: CustomerOpt[];
  products: ProductOpt[];
  projects: (Opt & { code: string })[];
  org: { stampDuty: number; fodecRate: number; withholdingThreshold: number };
  initial?: {
    id?: string;
    customerId?: string;
    issueDate: string;
    dueDate?: string | null;
    notes?: string | null;
    projectId?: string | null;
    sourceDocumentId?: string | null;
    lines?: EditorLine[];
  };
}) {
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [issueDate, setIssueDate] = useState(initial?.issueDate ?? new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [projectId, setProjectId] = useState(initial?.projectId ?? "");
  const [lines, setLines] = useState<EditorLine[]>(initial?.lines?.length ? initial.lines : [emptyLine()]);

  const customer = customers.find((c) => c.id === customerId);

  const totals = useMemo(() => {
    const valid = lines.filter((l) => l.description.trim() && l.quantity > 0);
    if (!valid.length) return null;
    try {
      return computeInvoice(valid, {
        stampDuty: type === "invoice" ? org.stampDuty : 0,
        vatExempt: customer?.vatExempt,
        fodecRate: org.fodecRate,
        withholdingRate: type === "invoice" ? customer?.withholdingRate : 0,
        vatWithholdingRate: type === "invoice" ? customer?.vatWithholdingRate : 0,
        withholdingThreshold: org.withholdingThreshold,
      });
    } catch {
      return null;
    }
  }, [lines, customer, org, type]);

  const update = (i: number, patch: Partial<EditorLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const pickProduct = (i: number, productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return update(i, { productId: null });
    update(i, { productId: p.id, description: p.name, unit: p.unit, unitPrice: p.unitPrice, vatRate: p.vatRate, fodec: p.fodec });
  };

  const payload = JSON.stringify({
    id: initial?.id,
    type,
    customerId,
    issueDate,
    dueDate: dueDate || null,
    notes,
    projectId: projectId || null,
    sourceDocumentId: initial?.sourceDocumentId || null,
    lines: lines.filter((l) => l.description.trim() || l.unitPrice),
  });

  return (
    <ActionForm action={saveDocumentAction} hidden={{ payload }} testId="document-editor">
      <div className="card mb-5 grid gap-4 p-5 md:grid-cols-4">
        <label className="md:col-span-2">
          <span className="label">Client *</span>
          <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)} required name="customer">
            <option value="">— Choisir un client —</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
          {customer && (customer.vatExempt || customer.withholdingRate > 0) && (
            <span className="mt-1 block text-xs text-amber-700">
              {customer.vatExempt && "TVA suspendue · "}
              {customer.withholdingRate > 0 && `Retenue à la source ${customer.withholdingRate} %`}
              {customer.vatWithholdingRate > 0 && ` · Retenue TVA ${customer.vatWithholdingRate} %`}
            </span>
          )}
        </label>
        <label>
          <span className="label">Date *</span>
          <input type="date" className="input" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required />
        </label>
        {type === "invoice" ? (
          <label>
            <span className="label">Échéance</span>
            <input type="date" className="input" value={dueDate ?? ""} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        ) : (
          <div />
        )}
        {projects.length > 0 && (
          <label className="md:col-span-2">
            <span className="label">Projet (optionnel)</span>
            <select className="input" value={projectId ?? ""} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">—</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={projects.length > 0 ? "md:col-span-2" : "md:col-span-4"}>
          <span className="label">Notes / conditions</span>
          <input className="input" value={notes ?? ""} onChange={(e) => setNotes(e.target.value)} placeholder="Conditions de paiement, référence commande…" />
        </label>
      </div>

      <div className="card mb-5 overflow-x-auto">
        <table className="data-table min-w-[900px]">
          <thead>
            <tr>
              <th className="w-48">Article</th>
              <th>Désignation</th>
              <th className="w-20 num">Qté</th>
              <th className="w-20">Unité</th>
              <th className="w-32 num">P.U. HT</th>
              <th className="w-20 num">Remise %</th>
              <th className="w-28">TVA</th>
              <th className="w-16">FODEC</th>
              <th className="w-32 num">Total HT</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const ht = Math.round(l.quantity * l.unitPrice * (1 - l.discountPct / 100) * 1000) / 1000;
              return (
                <tr key={i} data-testid="doc-line">
                  <td>
                    <select className="input" value={l.productId ?? ""} onChange={(e) => pickProduct(i, e.target.value)} aria-label="Article">
                      <option value="">Saisie libre</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.reference} · {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input className="input" value={l.description} onChange={(e) => update(i, { description: e.target.value })} aria-label="Désignation" placeholder="Désignation" />
                  </td>
                  <td>
                    <input className="input text-right" type="number" step="0.001" min="0" value={l.quantity} onChange={(e) => update(i, { quantity: Number(e.target.value) })} aria-label="Quantité" />
                  </td>
                  <td>
                    <input className="input" value={l.unit} onChange={(e) => update(i, { unit: e.target.value })} aria-label="Unité" />
                  </td>
                  <td>
                    <input className="input text-right" type="number" step="0.001" min="0" value={l.unitPrice} onChange={(e) => update(i, { unitPrice: Number(e.target.value) })} aria-label="Prix unitaire" />
                  </td>
                  <td>
                    <input className="input text-right" type="number" step="0.01" min="0" max="100" value={l.discountPct} onChange={(e) => update(i, { discountPct: Number(e.target.value) })} aria-label="Remise" />
                  </td>
                  <td>
                    <select className="input" value={l.vatRate} onChange={(e) => update(i, { vatRate: Number(e.target.value) })} aria-label="TVA">
                      {VAT_RATES.map((r) => (
                        <option key={r} value={r}>
                          {r} %
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="text-center">
                    <input type="checkbox" checked={l.fodec} onChange={(e) => update(i, { fodec: e.target.checked })} aria-label="FODEC" />
                  </td>
                  <td className="num font-medium">{formatTND(ht, false)}</td>
                  <td>
                    <button type="button" className="btn-ghost p-1.5" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))} aria-label="Supprimer la ligne">
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="p-3">
          <button type="button" className="btn-secondary" onClick={() => setLines((ls) => [...ls, emptyLine()])}>
            <Plus size={15} /> Ajouter une ligne
          </button>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="card p-5 text-sm">
          <h3 className="mb-2 font-semibold">Récapitulatif TVA</h3>
          {totals ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Taux</th>
                  <th className="num">Base</th>
                  <th className="num">Montant</th>
                </tr>
              </thead>
              <tbody>
                {totals.vatSummary.map((r) => (
                  <tr key={r.rate}>
                    <td>{r.rate} %</td>
                    <td className="num">{formatTND(r.base, false)}</td>
                    <td className="num">{formatTND(r.amount, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-slate-500">Complétez les lignes pour voir les totaux.</p>
          )}
          {totals && <p className="mt-3 text-xs italic text-slate-500">{amountToWordsTND(totals.netToPay)}</p>}
        </div>
        <div className="card p-5 text-sm">
          <dl className="space-y-1.5" data-testid="totals">
            <Row k="Total HT brut" v={totals?.totalGrossHT} />
            {!!totals?.totalDiscount && <Row k="Remises" v={-totals.totalDiscount} />}
            <Row k="Total HT net" v={totals?.totalHT} />
            {!!totals?.totalFodec && <Row k="FODEC" v={totals.totalFodec} />}
            <Row k="Total TVA" v={totals?.totalVat} />
            {type === "invoice" && <Row k="Timbre fiscal" v={totals?.stampDuty ?? org.stampDuty} />}
            <Row k="Total TTC" v={totals?.totalTTC} strong />
            {!!totals?.withholdingAmount && <Row k="Retenue à la source" v={-totals.withholdingAmount} />}
            {!!totals?.vatWithholdingAmount && <Row k="Retenue TVA" v={-totals.vatWithholdingAmount} />}
            <Row k="Net à payer" v={totals?.netToPay} strong />
          </dl>
          <div className="mt-5 flex justify-end">
            <SubmitButton>Enregistrer le brouillon</SubmitButton>
          </div>
        </div>
      </div>
    </ActionForm>
  );
}

function Row({ k, v, strong }: { k: string; v?: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "border-t border-slate-200 pt-1.5 text-base font-semibold" : ""}`}>
      <dt className="text-slate-600">{k}</dt>
      <dd className="tabular-nums">{formatTND(v ?? 0)}</dd>
    </div>
  );
}
