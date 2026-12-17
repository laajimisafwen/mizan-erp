import { listRoles, listPriceLists } from "@/server/pricing";
import { listResources } from "@/server/resources";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Rôles" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [roles, lists, res] = await Promise.all([listRoles(db, s), listPriceLists(db, s), listResources(db, s)]);
  const price = (kind: "cost" | "sales", roleId: string) => lists.find((l) => l.kind === kind && l.isDefault)?.lines.find((x) => x.line.roleId === roleId)?.line.price;
  return (
    <>
      <PageHeader title="Rôles" subtitle="Rôles de ressources utilisés dans les devis, les tâches et les listes de prix" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {roles.length === 0 ? <Empty>Aucun rôle.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Rôle</th><th>Description</th><th className="num">Ressources</th><th className="num">Coût / h</th><th className="num">Prix / h</th></tr></thead>
              <tbody>{roles.map((r) => (
                <tr key={r.id}><td className="font-medium">{r.name}</td><td className="text-slate-500">{r.description ?? "—"}</td><td className="num">{res.filter((x) => x.roleId === r.id).length}</td><td className="num">{price("cost", r.id) !== undefined ? formatTND(price("cost", r.id)!, false) : "—"}</td><td className="num">{price("sales", r.id) !== undefined ? formatTND(price("sales", r.id)!, false) : "—"}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouveau rôle">
          <ActionForm action={projetsAction} hidden={{ op: "role.create" }} resetOnSuccess className="space-y-3">
            <Field label="Nom *"><input name="name" required className="input" placeholder="Consultant fonctionnel senior" /></Field>
            <Field label="Description"><input name="description" className="input" /></Field>
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
          <p className="mt-3 text-xs text-slate-500">Définissez ensuite le coût et le prix horaires dans les <a href="/projets/tarifs" className="text-brand-700">listes de prix</a>.</p>
        </Card>
      </div>
    </>
  );
}
