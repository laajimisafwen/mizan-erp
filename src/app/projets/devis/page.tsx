import Link from "next/link";
import { listOpportunities, listProjectQuotes } from "@/server/po-sales";
import { listCustomers } from "@/server/catalog";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, PQUOTE_STATUS } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Devis projet" };

export default async function Page({ searchParams }: { searchParams: Promise<{ opportunity?: string; customer?: string; name?: string }> }) {
  const sp = await searchParams;
  const { s, db } = await pageCtx();
  const [list, customers, opps] = await Promise.all([listProjectQuotes(db, s), listCustomers(db, s), listOpportunities(db, s)]);
  return (
    <>
      <PageHeader title="Devis projet" subtitle="Lignes de devis (régie ou forfait) avec estimations par rôle — un devis gagné crée le contrat, les projets, le budget et les jalons" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucun devis projet.</Empty> : (
            <table className="data-table">
              <thead><tr><th>N°</th><th>Intitulé</th><th>Client</th><th>Validité</th><th>Statut</th><th className="num">Montant</th><th className="num">Marge</th></tr></thead>
              <tbody>{list.map((x) => (
                <tr key={x.q.id}><td className="font-mono text-xs">{x.q.number}</td><td><Link href={`/projets/devis/${x.q.id}`} className="font-medium text-brand-700 hover:underline">{x.q.name}</Link></td><td>{x.customerName}</td><td>{fmtDate(x.q.validUntil)}</td><td><StatusBadge map={PQUOTE_STATUS} value={x.q.status} /></td><td className="num">{formatTND(x.total, false)}</td><td className="num">{x.marginPct} %</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouveau devis projet">
          <ActionForm action={projetsAction} hidden={{ op: "pquote.create" }} className="space-y-3">
            <Field label="Intitulé *"><input name="name" required className="input" defaultValue={sp.name} /></Field>
            <Field label="Client *"><select name="customerId" required className="input" defaultValue={sp.customer}>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Opportunité"><select name="opportunityId" className="input" defaultValue={sp.opportunity ?? ""}><option value="">—</option>{opps.filter((o) => !["won", "lost"].includes(o.o.stage)).map((o) => <option key={o.o.id} value={o.o.id}>{o.o.name}</option>)}</select></Field>
            <Field label="Valable jusqu'au"><input name="validUntil" type="date" className="input" /></Field>
            <SubmitButton>Créer le devis</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
