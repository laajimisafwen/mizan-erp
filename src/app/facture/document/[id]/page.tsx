import Link from "next/link";
import type { ReactNode } from "react";
import { getDocument, PAYABLE_TYPES } from "@/server/sales";
import { orNotFound, pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { DOC_STATUS, fmtDate, PAY_STATUS, PAYMENT_METHOD, TYPE_LABEL, TYPE_TO_KIND, KIND_TITLE } from "@/lib/labels";
import { Card, Field, KV, PageHeader, StatusBadge } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const d = await orNotFound(getDocument(db, s, id));
  const { doc, customer, supplier, lines } = d;
  const label = TYPE_LABEL[doc.type];
  const kind = TYPE_TO_KIND[doc.type];
  const isDraft = doc.status === "draft";
  const payable = PAYABLE_TYPES.includes(doc.type);
  const fiscal = payable;
  const isReceipt = doc.type === "receipt";
  const act = (op: string, extra: Record<string, string> = {}) => ({ op, id, type: doc.type, ...extra });
  const hasInvoice = d.related.some((r) => r.type === "invoice");
  const hasDelivery = d.related.some((r) => r.type === "delivery");
  const party = isReceipt ? supplier : customer;

  const info: [string, ReactNode][] = [
    [isReceipt ? "Fournisseur" : "Client", party ? (isReceipt ? party.name : <Link key="c" className="text-brand-700 hover:underline" href={`/facture/clients/${party.id}`}>{party.name}</Link>) : "Sortie interne"],
    ["Matricule fiscal", party?.taxId ?? "—"],
    ["Date", fmtDate(doc.issueDate)],
  ];
  if (doc.dueDate) info.push([doc.type === "quote" ? "Validité" : "Échéance", fmtDate(doc.dueDate)]);
  if (doc.supplierRef) info.push(["Réf. fournisseur", doc.supplierRef]);
  for (const src of d.sources) info.push(["Origine", <Link key={src.id} className="text-brand-700 hover:underline" href={`/facture/document/${src.id}`}>{TYPE_LABEL[src.type]} {src.number ?? "brouillon"}</Link>]);
  if (doc.projectId) info.push(["Projet", <Link key="p" className="text-brand-700 hover:underline" href={`/projets/projets/${doc.projectId}`}>Voir le projet (synchro)</Link>]);

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {label} {doc.number ?? "(brouillon)"} <StatusBadge map={DOC_STATUS} value={doc.type === "delivery" && doc.invoiceId ? "invoiced" : doc.status} />
            {payable && doc.status === "validated" && <StatusBadge map={PAY_STATUS} value={d.status} />}
          </span>
        }
        subtitle={`${party?.name ?? "Sortie interne"} · ${fmtDate(doc.issueDate)}`}
        back={{ href: `/facture/${kind}`, label: KIND_TITLE[kind] }}
        actions={
          <>
            {isDraft && (
              <>
                <Link href={`/facture/document/${id}/modifier`} className="btn-secondary">Modifier</Link>
                <ActionButton action={factureAction} fields={act("doc.delete")} className="btn-danger" confirm="Supprimer ce brouillon ?">Supprimer</ActionButton>
                <ActionButton action={factureAction} fields={act("doc.validate")} className="btn-primary" confirm={doc.type === "quote" ? "Numéroter et marquer le devis comme envoyé ?" : "Valider définitivement ? Le document ne sera plus modifiable."}>
                  {doc.type === "quote" ? "Numéroter & envoyer" : "Valider"}
                </ActionButton>
              </>
            )}
            {doc.type === "quote" && doc.status === "sent" && (
              <>
                <ActionButton action={factureAction} fields={act("doc.reject")}>Refusé</ActionButton>
                <ActionButton action={factureAction} fields={act("doc.accept")}>Accepté</ActionButton>
              </>
            )}
            {doc.type === "quote" && ["sent", "accepted"].includes(doc.status) && !hasInvoice && (
              <>
                {!hasDelivery && <ActionButton action={factureAction} fields={act("doc.toDelivery")}>→ Bon de livraison</ActionButton>}
                <ActionButton action={factureAction} fields={act("doc.toInvoice")} className="btn-primary">→ Facture</ActionButton>
              </>
            )}
            {payable && doc.status === "validated" && d.credited < doc.totalTTC - doc.stampDuty && (
              <ActionButton action={factureAction} fields={act("doc.credit")} className="btn-danger" confirm="Créer un avoir total sur ce document ?">Créer un avoir</ActionButton>
            )}
            {isReceipt && doc.status === "validated" && (
              <ActionButton action={factureAction} fields={act("certificate.fromReceipt")}>Certificat de retenue</ActionButton>
            )}
            {!isDraft && <a href={`/imprimer/document/${id}`} target="_blank" className="btn-primary">Imprimer / PDF</a>}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Lignes" padded={false} className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Désignation</th><th className="num">Qté</th><th className="num">{isReceipt ? "Coût HT" : "P.U. HT"}</th><th className="num">Remise</th><th className="num">TVA</th><th className="num">Total HT</th></tr></thead>
              <tbody>{lines.map((l) => (
                <tr key={l.id}>
                  <td>{l.description}{l.fodec && <span className="ml-1 text-xs text-amber-700">(FODEC)</span>}</td>
                  <td className="num">{l.quantity} {l.unit}</td>
                  <td className="num">{formatTND(l.unitPrice, false)}</td>
                  <td className="num">{l.discountPct ? `${l.discountPct} %` : "—"}</td>
                  <td className="num">{l.vatRate} %</td>
                  <td className="num font-medium">{formatTND(l.totalHT, false)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="grid gap-4 border-t border-slate-100 p-5 md:grid-cols-2">
            <div className="text-sm">
              <p className="mb-2 font-semibold">Récapitulatif TVA</p>
              {doc.vatSummary.map((r) => (
                <p key={r.rate} className="flex justify-between text-slate-600"><span>TVA {r.rate} % sur {formatTND(r.base, false)}</span><span className="tabular-nums">{formatTND(r.amount, false)}</span></p>
              ))}
              {customer?.vatExempt && <p className="mt-2 text-xs text-amber-700">Client en suspension de TVA</p>}
              <p className="mt-3 text-xs italic text-slate-500">Arrêté(e) à la somme de : {amountToWordsTND(doc.totalTTC)}</p>
            </div>
            <dl className="space-y-1 text-sm" data-testid="doc-totals">
              <Line k="Total HT" v={doc.totalHT} />
              {!!doc.totalFodec && <Line k="FODEC" v={doc.totalFodec} />}
              <Line k="Total TVA" v={doc.totalVat} />
              {fiscal && <Line k="Timbre fiscal" v={doc.stampDuty} />}
              <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold"><dt>Total TTC</dt><dd className="tabular-nums">{formatTND(doc.totalTTC)}</dd></div>
              {doc.withholdingAmount > 0 && <Line k="Retenue à la source" v={-doc.withholdingAmount} />}
              {doc.vatWithholdingAmount > 0 && <Line k="Retenue TVA" v={-doc.vatWithholdingAmount} />}
              <div className="flex justify-between font-semibold text-brand-800"><dt>Net à payer</dt><dd className="tabular-nums">{formatTND(doc.netToPay)}</dd></div>
            </dl>
          </div>
        </Card>

        <div className="space-y-6">
          <Card title="Informations">
            <KV items={info} />
            {doc.notes && <p className="mt-3 rounded bg-slate-50 p-2 text-xs text-slate-600">{doc.notes}</p>}
            {d.related.length > 0 && (
              <div className="mt-3 text-sm">
                <p className="mb-1 text-xs font-semibold text-slate-500">Documents liés</p>
                {d.related.map((r) => (
                  <Link key={r.id} href={`/facture/document/${r.id}`} className="block text-brand-700 hover:underline">{TYPE_LABEL[r.type]} {r.number ?? "(brouillon)"} — {formatTND(r.totalTTC)}</Link>
                ))}
              </div>
            )}
          </Card>

          {payable && doc.status === "validated" && (
            <Card title="Règlements">
              <KV items={[["Net à payer", formatTND(doc.netToPay)], ["Avoirs", formatTND(d.credited)], ["Encaissé", formatTND(doc.paidAmount)], ["Reste à payer", <strong key="b">{formatTND(d.balance)}</strong>]]} />
              {d.payments.length > 0 && (
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {d.payments.map((p) => (
                    <li key={p.id} className="flex justify-between gap-2 py-1.5">
                      <span>{fmtDate(p.date)} · {PAYMENT_METHOD[p.method]} {p.bank && <span className="text-slate-500">{p.bank}</span>} {p.reference && <span className="text-slate-400">({p.reference})</span>}{p.dueDate && <span className="block text-xs text-slate-400">échéance {fmtDate(p.dueDate)}</span>}</span>
                      <span className="tabular-nums">{formatTND(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {d.balance > 0 && (
                <ActionForm action={factureAction} hidden={{ op: "payment.add", documentId: id }} resetOnSuccess className="mt-4 space-y-3" testId="payment-form">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Montant (TND)"><input name="amount" inputMode="decimal" required className="input" defaultValue={d.balance.toFixed(3)} /></Field>
                    <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
                    <Field label="Mode"><select name="method" className="input">{Object.entries(PAYMENT_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                    <Field label="Banque"><input name="bank" className="input" placeholder="BIAT, STB…" /></Field>
                    <Field label="Référence"><input name="reference" className="input" placeholder="N° chèque / traite" /></Field>
                    <Field label="Échéance (chèque/traite)"><input name="dueDate" type="date" className="input" /></Field>
                  </div>
                  <SubmitButton>Enregistrer le règlement</SubmitButton>
                </ActionForm>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Line({ k, v }: { k: string; v: number }) {
  return <div className="flex justify-between text-slate-600"><dt>{k}</dt><dd className="tabular-nums">{v < 0 ? `− ${formatTND(-v)}` : formatTND(v)}</dd></div>;
}
