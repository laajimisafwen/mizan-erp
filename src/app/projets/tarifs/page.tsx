import { listExpenseCategories, listPriceLists, listRoles } from "@/server/pricing";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate } from "@/lib/labels";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Listes de prix" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [lists, roles, cats] = await Promise.all([listPriceLists(db, s), listRoles(db, s), listExpenseCategories(db, s)]);
  return (
    <>
      <PageHeader title="Listes de prix" subtitle="Coût et prix de vente horaires par rôle, majoration des dépenses — appliqués aux devis, équipes et saisies" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {lists.length === 0 ? <Card><Empty>Aucune liste de prix.</Empty></Card> : lists.map((l) => (
            <Card key={l.id} title={<span className="flex items-center gap-2">{l.name} {l.kind === "cost" ? <Badge tone="amber">Coût</Badge> : <Badge tone="green">Vente</Badge>} {l.isDefault && <Badge tone="blue">Par défaut</Badge>}</span>} actions={<span className="text-xs text-slate-500">{l.validFrom || l.validTo ? `${fmtDate(l.validFrom)} → ${fmtDate(l.validTo)}` : "Sans limite"}</span>} padded={false}>
              {l.lines.length === 0 ? <Empty>Aucun prix.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Rôle / catégorie</th><th className="num">Prix / h</th><th className="num">Majoration</th></tr></thead>
                  <tbody>{l.lines.map(({ line, roleName, categoryName }) => <tr key={line.id}><td>{roleName ?? categoryName ?? "—"}</td><td className="num">{line.roleId ? formatTND(line.price, false) : "—"}</td><td className="num">{line.markupPct ? `${line.markupPct} %` : "—"}</td></tr>)}</tbody>
                </table>
              )}
              <ActionForm action={projetsAction} hidden={{ op: "priceline.set", priceListId: l.id }} className="flex flex-wrap items-end gap-2 border-t border-slate-100 p-3" inlineMessages>
                <Field label="Rôle"><select name="roleId" className="input w-48"><option value="">—</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
                <Field label="ou catégorie de dépense"><select name="expenseCategoryId" className="input w-48"><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
                <Field label="Prix / h"><input name="price" inputMode="decimal" className="input w-24" /></Field>
                <Field label="Majoration %"><input name="markupPct" inputMode="decimal" className="input w-20" /></Field>
                <SubmitButton className="btn-secondary">Enregistrer</SubmitButton>
              </ActionForm>
            </Card>
          ))}
        </div>
        <Card title="Nouvelle liste de prix">
          <ActionForm action={projetsAction} hidden={{ op: "pricelist.create" }} resetOnSuccess className="space-y-3">
            <Field label="Nom *"><input name="name" required className="input" placeholder="Tarifs 2027" /></Field>
            <Field label="Type"><select name="kind" className="input"><option value="sales">Vente</option><option value="cost">Coût</option></select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Valable du"><input name="validFrom" type="date" className="input" /></Field>
              <Field label="Au"><input name="validTo" type="date" className="input" /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isDefault" /> Liste par défaut</label>
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
