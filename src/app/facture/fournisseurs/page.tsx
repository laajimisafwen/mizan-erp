import Link from "next/link";
import { listSuppliers } from "@/server/facture-admin";
import { pageCtx } from "@/lib/page";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Fournisseurs" };

export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const { s, db } = await pageCtx();
  const list = await listSuppliers(db, s);
  const f = list.find((x) => x.id === edit);
  return (
    <>
      <PageHeader title="Fournisseurs" subtitle={`${list.length} fournisseur(s)`} actions={<Link href="/facture/entrees/nouveau" className="btn-primary">+ Bon d&apos;entrée</Link>} />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card padded={false} className="xl:col-span-3">
          {list.length === 0 ? <Empty>Aucun fournisseur.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Code</th><th>Fournisseur</th><th>Matricule fiscal</th><th>Ville</th><th className="num">RS</th></tr></thead>
              <tbody>{list.map((x) => (
                <tr key={x.id}><td className="font-mono text-xs">{x.code}</td><td><Link href={`/facture/fournisseurs?edit=${x.id}`} className="font-medium text-brand-700 hover:underline">{x.name}</Link></td><td>{x.taxId ?? "—"}</td><td>{x.city ?? "—"}</td><td className="num">{x.withholdingRate} %</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title={f ? `Modifier ${f.code}` : "Nouveau fournisseur"} className="xl:col-span-2" actions={f && <Link href="/facture/fournisseurs" className="text-xs text-brand-700">+ Nouveau</Link>}>
          <ActionForm key={f?.id ?? "new"} action={factureAction} hidden={{ op: "supplier.save", id: f?.id }} resetOnSuccess={!f} className="space-y-3">
            <Field label="Raison sociale *"><input name="name" required className="input" defaultValue={f?.name} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Matricule fiscal"><input name="taxId" className="input" defaultValue={f?.taxId ?? ""} /></Field>
              <Field label="Retenue à la source (%)" hint="appliquée sur vos paiements"><input name="withholdingRate" className="input" defaultValue={f?.withholdingRate ?? 1.5} /></Field>
            </div>
            <Field label="Adresse"><input name="address" className="input" defaultValue={f?.address ?? ""} /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Ville"><input name="city" className="input" defaultValue={f?.city ?? ""} /></Field>
              <Field label="Téléphone"><input name="phone" className="input" defaultValue={f?.phone ?? ""} /></Field>
              <Field label="E-mail"><input name="email" className="input" defaultValue={f?.email ?? ""} /></Field>
            </div>
            <SubmitButton>{f ? "Enregistrer" : "Créer le fournisseur"}</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
