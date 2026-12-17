import Link from "next/link";
import { getProjectQuote } from "@/server/po-sales";
import { listRoles } from "@/server/pricing";
import { orNotFound, pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { BILLING_METHOD, fmtDate, PQUOTE_STATUS } from "@/lib/labels";
import { Card, Empty, Field, KV, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const [d, roles] = await Promise.all([orNotFound(getProjectQuote(db, s, id)), listRoles(db, s)]);
  const { quote: q } = d;
  const editable = q.status === "draft";
  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-3">{q.number} · {q.name} <StatusBadge map={PQUOTE_STATUS} value={q.status} /></span>}
        subtitle={`${d.customer?.name ?? "—"} · valable jusqu'au ${fmtDate(q.validUntil)}`}
        back={{ href: "/projets/devis", label: "Devis projet" }}
        actions={
          <>
            {q.status === "draft" && <ActionButton action={projetsAction} fields={{ op: "pquote.activate", id }} className="btn-primary">Activer (envoyer au client)</ActionButton>}
            {q.status === "active" && (
              <>
                <ActionButton action={projetsAction} fields={{ op: "pquote.lose", id }} className="btn-danger" confirm="Marquer ce devis comme perdu ?">Perdu</ActionButton>
                <ActionButton action={projetsAction} fields={{ op: "pquote.win", id, signedAt: today() }} className="btn-primary" confirm="Marquer comme gagné ? Le contrat, les projets, les budgets et les jalons seront créés.">Gagné → créer le contrat</ActionButton>
              </>
            )}
            {q.contractId && <Link href="/projets/contrats" className="btn-secondary">Voir le contrat</Link>}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Montant HT" value={formatTND(d.total)} />
        <Stat label="Coût estimé" value={formatTND(d.cost)} />
        <Stat label="Marge estimée" value={formatTND(d.margin)} tone={d.margin < 0 ? "bad" : "good"} />
        <Stat label="Taux de marge" value={`${d.marginPct} %`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {d.lines.length === 0 ? <Card><Empty>Ajoutez une ligne de devis (un futur projet).</Empty></Card> : d.lines.map((l) => (
            <Card key={l.id} title={<span>{l.name} <span className="ml-2 text-xs font-normal text-slate-500">{BILLING_METHOD[l.billingMethod]} · {fmtDate(l.startDate)} → {fmtDate(l.endDate)}</span></span>} actions={<span className="text-sm font-semibold tabular-nums">{formatTND(l.amount)}</span>} padded={false}>
              <table className="data-table">
                <thead><tr><th>Rôle</th><th className="num">Heures</th><th className="num">Coût / h</th><th className="num">Prix / h</th><th className="num">Coût</th><th className="num">Vente (régie)</th></tr></thead>
                <tbody>
                  {l.estimates.map(({ e, roleName }) => <tr key={e.id}><td>{roleName}</td><td className="num">{e.hours}</td><td className="num">{formatTND(e.costRate, false)}</td><td className="num">{formatTND(e.salesRate, false)}</td><td className="num">{formatTND(e.hours * e.costRate, false)}</td><td className="num">{formatTND(e.hours * e.salesRate, false)}</td></tr>)}
                  <tr className="bg-slate-50 font-semibold"><td>Total</td><td className="num">{l.hours}</td><td colSpan={2} /><td className="num">{formatTND(l.cost, false)}</td><td className="num">Marge {formatTND(l.margin, false)}</td></tr>
                </tbody>
              </table>
              {editable && (
                <ActionForm action={projetsAction} hidden={{ op: "pquote.estimate", lineId: l.id }} resetOnSuccess className="flex flex-wrap items-end gap-2 border-t border-slate-100 p-3" inlineMessages>
                  <Field label="Rôle"><select name="roleId" className="input">{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
                  <Field label="Heures"><input name="hours" inputMode="decimal" required className="input w-28" /></Field>
                  <SubmitButton className="btn-secondary">+ Estimation</SubmitButton>
                </ActionForm>
              )}
            </Card>
          ))}
        </div>
        <div className="space-y-6">
          <Card title="Client"><KV items={[["Client", d.customer?.name ?? "—"], ["Matricule fiscal", d.customer?.taxId ?? "—"], ["Créé le", fmtDate(String(q.createdAt).slice(0, 10))]]} /></Card>
          {editable && (
            <Card title="Nouvelle ligne de devis">
              <ActionForm action={projetsAction} hidden={{ op: "pquote.line", quoteId: id }} resetOnSuccess className="space-y-3">
                <Field label="Intitulé (devient un projet) *"><input name="name" required className="input" placeholder="Lot 1 — Paramétrage" /></Field>
                <Field label="Mode de facturation"><select name="billingMethod" className="input"><option value="time_materials">Régie (temps et frais)</option><option value="fixed_price">Forfait (jalons 30/70)</option></select></Field>
                <Field label="Montant forfaitaire HT" hint="forfait uniquement"><input name="fixedAmount" inputMode="decimal" className="input" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Début"><input name="startDate" type="date" className="input" /></Field>
                  <Field label="Fin"><input name="endDate" type="date" className="input" /></Field>
                </div>
                <SubmitButton>Ajouter la ligne</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
