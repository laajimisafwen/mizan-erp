"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { computeInvoice } from "@/lib/tax/invoice";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { formatTND, round3 } from "@/lib/money";
import { ActionForm, SubmitButton } from "./action-form";
import { saveDocumentAction } from "@/app/actions/facture";
import type { EditorData } from "@/lib/editor-data";

export type DocKind = "quote" | "delivery" | "exit" | "invoice" | "fee_note" | "credit_note" | "receipt";

export interface EditorLine {
  productId?: string | null;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  unitCost: number;
  discountPct: number;
  vatRate: number;
  fodec: boolean;
}

const FISCAL: DocKind[] = ["invoice", "fee_note"];

export function DocEditor({
  type,
  data,
  initial,
}: {
  type: DocKind;
  data: EditorData;
  initial?: {
    id?: string;
    customerId?: string | null;
    supplierId?: string | null;
    supplierRef?: string | null;
    issueDate: string;
    dueDate?: string | null;
    notes?: string | null;
    projectId?: string | null;
    sourceDocumentId?: string | null;
    lines?: EditorLine[];
  };
}) {
  const isReceipt = type === "receipt";
  const isFee = type === "fee_note";
  const defaultVat = data.vatRates.includes(19) ? 19 : data.vatRates[0] ?? 0;
  const emptyLine = (): EditorLine => ({ description: "", quantity: 1, unit: isFee ? "H" : "U", unitPrice: 0, unitCost: 0, discountPct: 0, vatRate: defaultVat, fodec: false });

  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [supplierId, setSupplierId] = useState(initial?.supplierId ?? "");
  const [supplierRef, setSupplierRef] = useState(initial?.supplierRef ?? "");
  const [issueDate, setIssueDate] = useState(initial?.issueDate ?? new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [projectId, setProjectId] = useState(initial?.projectId ?? "");
  const [lines, setLines] = useState<EditorLine[]>(initial?.lines?.length ? initial.lines : [emptyLine()]);

  const customer = data.customers.find((c) => c.id === customerId);
  const fiscal = FISCAL.includes(type);

  const totals = useMemo(() => {
    const valid = lines.filter((l) => l.description.trim() && l.quantity > 0);
    if (!valid.length) return null;
    try {
      const src = valid.map((l) => ({ ...l, unitPrice: isReceipt ? l.unitCost : l.unitPrice, fodec: isFee ? false : l.fodec }));
      return computeInvoice(src, {
        stampDuty: fiscal ? data.org.stampDuty : 0,
        vatExempt: isReceipt ? false : customer?.vatExempt,
        fodecRate: data.org.fodecRate,
        withholdingRate: fiscal ? (isFee ? customer?.withholdingRate || 3 : customer?.withholdingRate) : 0,
        vatWithholdingRate: fiscal ? customer?.vatWithholdingRate : 0,
        withholdingThreshold: isFee ? 0 : data.org.withholdingThreshold,
      });
    } catch {
      return null;
    }
  }, [lines, customer, data.org, fiscal, isFee, isReceipt]);

  const update = (i: number, patch: Partial<EditorLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const pickProduct = (i: number, productId: string) => {
    const p = data.products.find((x) => x.id === productId);
    if (!p) return update(i, { productId: null });
    update(i, {
      productId: p.id,
      description: p.name,
      unit: p.unit,
      unitPrice: p.unitPrice,
      unitCost: p.purchasePrice,
      vatRate: data.vatRates.includes(p.vatRate) ? p.vatRate : defaultVat,
      fodec: p.fodec,
    });
  };
  const pickCustomer = (id: string) => {
    setCustomerId(id);
    const c = data.customers.find((x) => x.id === id);
    if (c && fiscal && !dueDate) {
      const d = new Date(issueDate);
      d.setDate(d.getDate() + (c.paymentTermsDays ?? 30));
      setDueDate(d.toISOString().slice(0, 10));
    }
  };

  const payload = JSON.stringify({
    id: initial?.id,
    type,
    customerId: isReceipt ? null : customerId || null,
    supplierId: isReceipt ? supplierId || null : null,
    supplierRef: isReceipt ? supplierRef : null,
    issueDate,
    dueDate: dueDate || null,
    notes,
    projectId: projectId || null,
    sourceDocumentId: initial?.sourceDocumentId || null,
    lines: lines.filter((l) => l.description.trim() || l.unitPrice || l.unitCost),
  });
  const priceKey = isReceipt ? "unitCost" : "unitPrice";

  return (
    <ActionForm action={saveDocumentAction} hidden={{ payload }} testId="document-editor">
      <div className="card mb-5 grid gap-4 p-5 md:grid-cols-4">
        {isReceipt ? (
          <>
            <label className="md:col-span-2">
              <span className="label">Fournisseur *</span>
              <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required aria-label="Fournisseur">
                <option value="">— Choisir un fournisseur —</option>
                {data.suppliers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
              </select>
            </label>
            <label>
              <span className="label">Réf. facture / BL fournisseur</span>
              <input className="input" value={supplierRef ?? ""} onChange={(e) => setSupplierRef(e.target.value)} />
            </label>
          </>
        ) : (
          <label className={type === "exit" ? "md:col-span-3" : "md:col-span-2"}>
            <span className="label">Client {type === "exit" ? "(optionnel)" : "*"}</span>
            <select className="input" value={customerId ?? ""} onChange={(e) => pickCustomer(e.target.value)} required={type !== "exit"} aria-label="Client">
              <option value="">— {type === "exit" ? "Sortie interne" : "Choisir un client"} —</option>
              {data.customers.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
            </select>
            {customer && (customer.vatExempt || customer.withholdingRate > 0 || isFee) && fiscal && (
              <span className="mt-1 block text-xs text-amber-700">
                {customer.vatExempt && "TVA suspendue · "}
                {isFee ? `Retenue à la source ${customer.withholdingRate || 3} % sur honoraires` : customer.withholdingRate > 0 && `Retenue à la source ${customer.withholdingRate} %`}
                {customer.vatWithholdingRate > 0 && ` · Retenue TVA ${customer.vatWithholdingRate} %`}
              </span>
            )}
          </label>
        )}
        <label>
          <span className="label">Date *</span>
          <input type="date" className="input" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required aria-label="Date" />
        </label>
        {fiscal || type === "quote" ? (
          <label>
            <span className="label">{type === "quote" ? "Valable jusqu'au" : "Échéance"}</span>
            <input type="date" className="input" value={dueDate ?? ""} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        ) : !isReceipt ? null : null}
        {!isReceipt && data.projects.length > 0 && (
          <label className="md:col-span-2">
            <span className="label">Projet (synchronisé avec l&apos;application Projets)</span>
            <select className="input" value={projectId ?? ""} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">—</option>
              {data.projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </label>
        )}
        <label className="md:col-span-2">
          <span className="label">Notes / conditions</span>
          <input className="input" value={notes ?? ""} onChange={(e) => setNotes(e.target.value)} placeholder="Conditions de paiement, référence commande…" />
        </label>
      </div>

      <div className="card mb-5 overflow-x-auto">
        <table className="data-table min-w-[960px]">
          <thead>
            <tr>
              <th className="w-48">Article</th>
              <th>Désignation</th>
              <th className="w-20 num">Qté</th>
              <th className="w-24">Unité</th>
              <th className="w-32 num">{isReceipt ? "Coût HT" : "P.U. HT"}</th>
              <th className="w-20 num">Remise %</th>
              <th className="w-24">TVA</th>
              {!isFee && <th className="w-16">FODEC</th>}
              <th className="w-32 num">Total HT</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const p = data.products.find((x) => x.id === l.productId);
              const lowStock = p?.trackStock && ["delivery", "exit", "invoice"].includes(type) && p.stockQty < l.quantity;
              const ht = round3(l.quantity * l[priceKey] * (1 - l.discountPct / 100));
              return (
                <tr key={i} data-testid="doc-line">
                  <td>
                    <select className="input" value={l.productId ?? ""} onChange={(e) => pickProduct(i, e.target.value)} aria-label="Article">
                      <option value="">Saisie libre</option>
                      {data.products.map((p) => <option key={p.id} value={p.id}>{p.reference} · {p.name}</option>)}
                    </select>
                    {lowStock && <span className="mt-0.5 block text-[11px] text-rose-600">Stock disponible : {p!.stockQty}</span>}
                  </td>
                  <td><input className="input" value={l.description} onChange={(e) => update(i, { description: e.target.value })} aria-label="Désignation" placeholder="Désignation" /></td>
                  <td><input className="input text-right" type="number" step="0.001" min="0" value={l.quantity} onChange={(e) => update(i, { quantity: Number(e.target.value) })} aria-label="Quantité" /></td>
                  <td>
                    <select className="input" value={l.unit} onChange={(e) => update(i, { unit: e.target.value })} aria-label="Unité">
                      {[...new Set([...data.units, l.unit])].map((u) => <option key={u}>{u}</option>)}
                    </select>
                  </td>
                  <td><input className="input text-right" type="number" step="0.001" min="0" value={l[priceKey]} onChange={(e) => update(i, { [priceKey]: Number(e.target.value) })} aria-label="Prix unitaire" /></td>
                  <td><input className="input text-right" type="number" step="0.01" min="0" max="100" value={l.discountPct} onChange={(e) => update(i, { discountPct: Number(e.target.value) })} aria-label="Remise" /></td>
                  <td>
                    <select className="input" value={l.vatRate} onChange={(e) => update(i, { vatRate: Number(e.target.value) })} aria-label="TVA">
                      {data.vatRates.map((r) => <option key={r} value={r}>{r} %</option>)}
                    </select>
                  </td>
                  {!isFee && <td className="text-center"><input type="checkbox" checked={l.fodec} onChange={(e) => update(i, { fodec: e.target.checked })} aria-label="FODEC" /></td>}
                  <td className="num font-medium">{formatTND(ht, false)}</td>
                  <td>
                    <button type="button" className="btn-ghost p-1.5" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))} aria-label="Supprimer la ligne"><Trash2 size={15} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="p-3">
          <button type="button" className="btn-secondary" onClick={() => setLines((ls) => [...ls, emptyLine()])}><Plus size={15} /> Ajouter une ligne</button>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="card p-5 text-sm">
          <h3 className="mb-2 font-semibold">Récapitulatif TVA</h3>
          {totals ? (
            <table className="data-table">
              <thead><tr><th>Taux</th><th className="num">Base</th><th className="num">Montant</th></tr></thead>
              <tbody>{totals.vatSummary.map((r) => <tr key={r.rate}><td>{r.rate} %</td><td className="num">{formatTND(r.base, false)}</td><td className="num">{formatTND(r.amount, false)}</td></tr>)}</tbody>
            </table>
          ) : <p className="text-slate-500">Complétez les lignes pour voir les totaux.</p>}
          {totals && <p className="mt-3 text-xs italic text-slate-500">{amountToWordsTND(totals.netToPay)}</p>}
        </div>
        <div className="card p-5 text-sm">
          <dl className="space-y-1.5" data-testid="totals">
            <Row k="Total HT brut" v={totals?.totalGrossHT} />
            {!!totals?.totalDiscount && <Row k="Remises" v={-totals.totalDiscount} />}
            <Row k="Total HT net" v={totals?.totalHT} />
            {!!totals?.totalFodec && <Row k="FODEC" v={totals.totalFodec} />}
            <Row k="Total TVA" v={totals?.totalVat} />
            {fiscal && <Row k="Timbre fiscal" v={totals?.stampDuty ?? data.org.stampDuty} />}
            <Row k="Total TTC" v={totals?.totalTTC} strong />
            {!!totals?.withholdingAmount && <Row k="Retenue à la source" v={-totals.withholdingAmount} />}
            {!!totals?.vatWithholdingAmount && <Row k="Retenue TVA" v={-totals.vatWithholdingAmount} />}
            <Row k="Net à payer" v={totals?.netToPay} strong />
          </dl>
          <div className="mt-5 flex justify-end"><SubmitButton>Enregistrer le brouillon</SubmitButton></div>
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
