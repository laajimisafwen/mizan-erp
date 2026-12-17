import Link from "next/link";
import { listInventories } from "@/server/stock";
import { pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { fmtDate } from "@/lib/labels";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Inventaires" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const list = await listInventories(db, s);
  return (
    <>
      <PageHeader title="Inventaires" subtitle="Comptage physique et régularisation des écarts de stock" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucun inventaire.</Empty> : (
            <table className="data-table">
              <thead><tr><th>N°</th><th>Date</th><th>Notes</th><th>Statut</th></tr></thead>
              <tbody>{list.map((i) => (
                <tr key={i.id}><td><Link href={`/facture/inventaires/${i.id}`} className="font-medium text-brand-700 hover:underline">{i.number}</Link></td><td>{fmtDate(i.date)}</td><td className="text-slate-500">{i.notes ?? "—"}</td><td>{i.status === "validated" ? <Badge tone="green">Validé</Badge> : <Badge tone="amber">En cours</Badge>}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouvel inventaire">
          <ActionForm action={factureAction} hidden={{ op: "inventory.create" }} className="space-y-3">
            <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
            <Field label="Notes"><input name="notes" className="input" placeholder="Inventaire de fin d'année" /></Field>
            <SubmitButton>Démarrer le comptage</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
