import Link from "next/link";
import { listOpportunities, pipeline, STAGE_PROBABILITY } from "@/server/po-sales";
import { listCustomers } from "@/server/catalog";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, STAGE } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Opportunités" };
const STAGES = ["qualify", "develop", "propose", "won", "lost"] as const;

export default async function Page() {
  const { s, db } = await pageCtx();
  const [list, pipe, customers] = await Promise.all([listOpportunities(db, s), pipeline(db, s), listCustomers(db, s)]);
  return (
    <>
      <PageHeader title="Opportunités" subtitle="Pipeline commercial — Qualification → Développement → Proposition → Gagnée" actions={<Link href="/projets/devis" className="btn-secondary">Devis projet</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {pipe.map((p) => (
          <div key={p.stage} className="card p-4">
            <div className="mb-1 flex items-center justify-between"><StatusBadge map={STAGE} value={p.stage} /><span className="text-xs text-slate-400">{STAGE_PROBABILITY[p.stage]} %</span></div>
            <p className="text-lg font-semibold tabular-nums">{formatTND(p.value)}</p>
            <p className="text-xs text-slate-500">{p.count} opp. · pondéré {formatTND(p.weighted)}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucune opportunité.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Opportunité</th><th>Client</th><th>Clôture prévue</th><th className="num">Valeur</th><th>Étape</th><th /></tr></thead>
              <tbody>{list.map(({ o, customerName }) => (
                <tr key={o.id}>
                  <td className="font-medium">{o.name}{o.notes && <span className="block text-xs text-slate-500">{o.notes}</span>}</td>
                  <td>{customerName}</td><td>{fmtDate(o.expectedClose)}</td><td className="num">{formatTND(o.estimatedValue, false)}</td>
                  <td>
                    <ActionForm action={projetsAction} hidden={{ op: "opportunity.stage", id: o.id }} className="flex items-center gap-1" inlineMessages>
                      <select name="stage" defaultValue={o.stage} className="input py-1 text-xs" aria-label="Étape">{STAGES.map((st) => <option key={st} value={st}>{STAGE[st].label}</option>)}</select>
                      <SubmitButton className="btn-ghost px-2 text-xs">OK</SubmitButton>
                    </ActionForm>
                  </td>
                  <td>{!["won", "lost"].includes(o.stage) && <Link href={`/projets/devis?opportunity=${o.id}&customer=${o.customerId}&name=${encodeURIComponent(o.name)}`} className="text-xs text-brand-700 hover:underline">Créer un devis</Link>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouvelle opportunité">
          <ActionForm action={projetsAction} hidden={{ op: "opportunity.create" }} resetOnSuccess className="space-y-3">
            <Field label="Intitulé *"><input name="name" required className="input" placeholder="Déploiement ERP — Groupe X" /></Field>
            <Field label="Client * (partagé avec Facturation)"><select name="customerId" required className="input">{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Valeur estimée HT"><input name="estimatedValue" inputMode="decimal" className="input" /></Field>
              <Field label="Clôture prévue"><input name="expectedClose" type="date" className="input" /></Field>
            </div>
            <Field label="Notes"><input name="notes" className="input" /></Field>
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
