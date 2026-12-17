import { listCategories } from "@/server/facture-admin";
import { pageCtx } from "@/lib/page";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Catégories de produit" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const cats = await listCategories(db, s);
  return (
    <>
      <PageHeader title="Catégories de produit" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {cats.length === 0 ? <Empty>Aucune catégorie.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Catégorie</th><th>Description</th><th className="num">Produits</th><th /></tr></thead>
              <tbody>{cats.map((c) => (
                <tr key={c.id}><td className="font-medium">{c.name}</td><td className="text-slate-500">{c.description ?? "—"}</td><td className="num">{c.productCount}</td>
                  <td className="num"><ActionButton action={factureAction} fields={{ op: "category.delete", id: c.id }} className="btn-ghost text-xs text-rose-600" confirm="Supprimer cette catégorie ?">Supprimer</ActionButton></td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouvelle catégorie">
          <ActionForm action={factureAction} hidden={{ op: "category.create" }} resetOnSuccess className="space-y-3">
            <Field label="Nom *"><input name="name" required className="input" /></Field>
            <Field label="Description"><input name="description" className="input" /></Field>
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
