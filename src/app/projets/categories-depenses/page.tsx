import { listExpenseCategories } from "@/server/pricing";
import { pageCtx } from "@/lib/page";
import { BUDGET_CATEGORY } from "@/lib/labels";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Catégories de dépenses" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const cats = await listExpenseCategories(db, s);
  return (
    <>
      <PageHeader title="Catégories de dépenses" subtitle="Classement des dépenses projet, imputation budgétaire et majoration par défaut de la refacturation" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {cats.length === 0 ? <Empty>Aucune catégorie.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Catégorie</th><th>Imputation budgétaire</th><th className="num">Majoration</th></tr></thead>
              <tbody>{cats.map((c) => <tr key={c.id}><td className="font-medium">{c.name}</td><td>{BUDGET_CATEGORY[c.budgetCategory]}</td><td className="num">{c.defaultMarkupPct} %</td></tr>)}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouvelle catégorie">
          <ActionForm action={projetsAction} hidden={{ op: "expcat.create" }} resetOnSuccess className="space-y-3">
            <Field label="Nom *"><input name="name" required className="input" placeholder="Déplacement" /></Field>
            <Field label="Imputation"><select name="budgetCategory" className="input"><option value="expense">Frais</option><option value="material">Matériel</option><option value="subcontract">Sous-traitance</option></select></Field>
            <Field label="Majoration par défaut (%)"><input name="defaultMarkupPct" inputMode="decimal" className="input" defaultValue={0} /></Field>
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
