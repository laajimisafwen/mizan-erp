import Link from "next/link";
import { getDocument } from "@/server/sales";
import { orNotFound, pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { DOC_STATUS, fmtDate, PAY_STATUS, PAYMENT_METHOD, TYPE_LABEL, TYPE_TO_KIND } from "@/lib/labels";
import { Card, Field, KV, PageHeader, StatusBadge } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { addPaymentAction, documentAction } from "@/app/actions/sales";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const d = await orNotFound(getDocument(db, s, id));
  const { doc, customer, lines } = d;
  const label = TYPE_LABEL[doc.type];
  const isDraft = doc.status === "draft";
  const act = (op: string, extra: Record<string, string> = {}) => ({ op, id, type: doc.type, ...extra });

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {label} {doc.number ?? "(brouillon)"} <StatusBadge map={DOC_STATUS} value={doc.status} />
            {doc.type === "invoice" && doc.status === "validated" && <StatusBadge map={PAY_STATUS} value={d.status} />}
          </span>
        }
        subtitle={`${customer.name} · ${fmtDate(doc.issueDate)}`}
        back={{ href: `/ventes/${TYPE_TO_KIND[doc.type]}`, label: label + "s" }}
        actions={
          <>
            {isDraft && (
              <>
                <Link href={`/ventes/document/${id}/modifier`} className="btn-secondary">
                  Modifier
                </Link>
                <ActionButton action={documentAction} fields={act("delete")} className="btn-danger" confirm="Supprimer ce brouillon ?">
                  Supprimer
                </ActionButton>
                <ActionButton
                  action={documentAction}
                  fields={act("validate")}
                  className="btn-primary"
                  confirm={doc.type === "quote" ? "Numéroter et marquer le devis comme envoyé ?" : "Valider définitivement ? Le document ne sera plus modifiable."}
                >
                  {doc.type === "quote" ? "Numéroter & envoyer" : "Valider"}
                </ActionButton>
              </>
            )}
            {doc.type === "quote" && doc.status === "sent" && (
              <>
                <ActionButton action={documentAction} fields={act("reject")}>Refusé</ActionButton>
                <ActionButton action={documentAction} fields={act("accept")}>Accepté</ActionButton>
              </>
            )}
            {doc.type === "quote" && ["sent", "accepted"].includes(doc.status) && !d.related.some((r) => r.type === "invoice") && (
              <ActionButton action={documentAction} fields={act("convert")} className="btn-primary">
                Transformer en facture
              </ActionButton>
            )}
            {doc.type === "invoice" && doc.status === "validated" && d.credited < doc.totalTTC - doc.stampDuty && (
              <ActionButton action={documentAction} fields={act("credit")} className="btn-danger" confirm="Créer un avoir total sur cette facture ?">
                Créer un avoir
              </ActionButton>
            )}
            {!isDraft && (
              <a href={`/imprimer/document/${id}`} target="_blank" className="btn-primary">
                Imprimer / PDF
              </a>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Lignes" padded={false} className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Désignation</th>
                  <th className="num">Qté</th>
                  <th className="num">P.U. HT</th>
                  <th className="num">Remise</th>
                  <th className="num">TVA</th>
                  <th className="num">Total HT</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      {l.description}
                      {l.fodec && <span className="ml-1 text-xs text-amber-700">(FODEC)</span>}
                    </td>
                    <td className="num">
                      {l.quantity} {l.unit}
                    </td>
                    <td className="num">{formatTND(l.unitPrice, false)}</td>
                    <td className="num">{l.discountPct ? `${l.discountPct} %` : "—"}</td>
                    <td className="num">{l.vatRate} %</td>
                    <td className="num font-medium">{formatTND(l.totalHT, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 border-t border-slate-100 p-5 md:grid-cols-2">
            <div className="text-sm">
              <p className="mb-2 font-semibold">Récapitulatif TVA</p>
              {doc.vatSummary.map((r) => (
                <p key={r.rate} className="flex justify-between text-slate-600">
                  <span>
                    TVA {r.rate} % sur {formatTND(r.base, false)}
                  </span>
                  <span className="tabular-nums">{formatTND(r.amount, false)}</span>
                </p>
              ))}
              {customer.vatExempt && <p className="mt-2 text-xs text-amber-700">Client en suspension de TVA</p>}
              <p className="mt-3 text-xs italic text-slate-500">
                Arrêté{doc.type === "quote" ? " le présent devis" : doc.type === "invoice" ? "e la présente facture" : " le présent avoir"} à la somme de :{" "}
                {amountToWordsTND(doc.type === "invoice" ? doc.totalTTC : doc.totalTTC)}
              </p>
            </div>
            <dl className="space-y-1 text-sm" data-testid="doc-totals">
              {[
                ["Total HT", doc.totalHT],
                ...(doc.totalFodec ? [["FODEC", doc.totalFodec]] : []),
                ["Total TVA", doc.totalVat],
                ...(doc.type === "invoice" ? [["Timbre fiscal", doc.stampDuty]] : []),
              ].map(([k, v]) => (
                <div key={k as string} className="flex justify-between">
                  <dt className="text-slate-600">{k}</dt>
                  <dd className="tabular-nums">{formatTND(v as number)}</dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold">
                <dt>Total TTC</dt>
                <dd className="tabular-nums">{formatTND(doc.totalTTC)}</dd>
              </div>
              {doc.withholdingAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <dt>Retenue à la source</dt>
                  <dd className="tabular-nums">− {formatTND(doc.withholdingAmount)}</dd>
                </div>
              )}
              {doc.vatWithholdingAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <dt>Retenue TVA</dt>
                  <dd className="tabular-nums">− {formatTND(doc.vatWithholdingAmount)}</dd>
                </div>
              )}
              <div className="flex justify-between font-semibold text-brand-800">
                <dt>Net à payer</dt>
                <dd className="tabular-nums">{formatTND(doc.netToPay)}</dd>
              </div>
            </dl>
          </div>
        </Card>

        <div className="space-y-6">
          <Card title="Informations">
            <KV
              items={[
                ["Client", <Link key="c" className="text-brand-700 hover:underline" href={`/ventes/clients/${customer.id}`}>{customer.name}</Link>],
                ["Matricule fiscal", customer.taxId ?? "—"],
                ["Date", fmtDate(doc.issueDate)],
                ...(doc.dueDate ? ([["Échéance", fmtDate(doc.dueDate)]] as [string, string][]) : []),
                ...(d.source
                  ? ([["Origine", <Link key="s" className="text-brand-700 hover:underline" href={`/ventes/document/${d.source.id}`}>{d.source.number ?? "brouillon"}</Link>]] as [string, React.ReactNode][])
                  : []),
                ...(doc.projectId ? ([["Projet", <Link key="p" className="text-brand-700 hover:underline" href={`/projets/${doc.projectId}`}>Voir le projet</Link>]] as [string, React.ReactNode][]) : []),
              ]}
            />
            {doc.notes && <p className="mt-3 rounded bg-slate-50 p-2 text-xs text-slate-600">{doc.notes}</p>}
            {d.related.length > 0 && (
              <div className="mt-3 text-sm">
                <p className="mb-1 text-xs font-semibold text-slate-500">Documents liés</p>
                {d.related.map((r) => (
                  <Link key={r.id} href={`/ventes/document/${r.id}`} className="block text-brand-700 hover:underline">
                    {TYPE_LABEL[r.type]} {r.number ?? "(brouillon)"} — {formatTND(r.totalTTC)}
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {doc.type === "invoice" && doc.status === "validated" && (
            <Card title="Règlements">
              <KV
                items={[
                  ["Net à payer", formatTND(doc.netToPay)],
                  ["Avoirs", formatTND(d.credited)],
                  ["Encaissé", formatTND(doc.paidAmount)],
                  ["Reste à payer", <strong key="b">{formatTND(d.balance)}</strong>],
                ]}
              />
              {d.payments.length > 0 && (
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {d.payments.map((p) => (
                    <li key={p.id} className="flex justify-between py-1.5">
                      <span>
                        {fmtDate(p.date)} · {PAYMENT_METHOD[p.method]} {p.reference && <span className="text-slate-400">({p.reference})</span>}
                      </span>
                      <span className="tabular-nums">{formatTND(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {d.balance > 0 && (
                <ActionForm action={addPaymentAction} hidden={{ documentId: id }} resetOnSuccess className="mt-4 space-y-3" testId="payment-form">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Montant (TND)">
                      <input name="amount" inputMode="decimal" required className="input" defaultValue={d.balance.toFixed(3)} />
                    </Field>
                    <Field label="Date">
                      <input name="date" type="date" className="input" defaultValue={today()} />
                    </Field>
                    <Field label="Mode">
                      <select name="method" className="input">
                        {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Référence">
                      <input name="reference" className="input" placeholder="N° chèque, virement…" />
                    </Field>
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
