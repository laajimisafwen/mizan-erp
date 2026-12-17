import Link from "next/link";
import { listProducts } from "@/server/catalog";
import { listCategories, unitsOf } from "@/server/facture-admin";
import { getOrganization } from "@/server/accounts";
import { activeVatRates } from "@/server/sales";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Produits" };

export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string; q?: string }> }) {
  const { edit, q } = await searchParams;
  const { s, db } = await pageCtx();
  const [all, cats, org] = await Promise.all([listProducts(db, s), listCategories(db, s), getOrganization(db, s)]);
  const list = q ? all.filter((p) => `${p.reference} ${p.name} ${p.barcode ?? ""}`.toLowerCase().includes(q.toLowerCase())) : all;
  const p = all.find((x) => x.id === edit);
  const units = unitsOf(org);
  return (
    <>
      <PageHeader title="Produits" subtitle={`${all.length} produit(s) et service(s)`} />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card padded={false} className="xl:col-span-3">
          <form className="border-b border-slate-100 p-3"><input name="q" defaultValue={q} placeholder="Rechercher (référence, désignation, code-barres)…" className="input" /></form>
          {list.length === 0 ? <Empty>Aucun produit.</Empty> : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Réf.</th><th>Désignation</th><th>Catégorie</th><th className="num">Prix HT</th><th className="num">TVA</th><th className="num">Stock</th></tr></thead>
                <tbody>{list.map((x) => (
                  <tr key={x.id} className={x.active ? "" : "opacity-50"}>
                    <td className="font-mono text-xs">{x.reference}</td>
                    <td>
                      <Link href={`/facture/produits/${x.id}`} className="font-medium text-brand-700 hover:underline">{x.name}</Link>
                      <div className="space-x-1">{x.kind === "service" ? <Badge>Service</Badge> : <Badge tone="blue">Produit</Badge>}{x.fodec && <Badge tone="amber">FODEC</Badge>}</div>
                    </td>
                    <td className="text-xs">{cats.find((c) => c.id === x.categoryId)?.name ?? "—"}</td>
                    <td className="num">{formatTND(x.unitPrice, false)}</td>
                    <td className="num">{x.vatRate} %</td>
                    <td className={`num ${x.trackStock && x.stockQty <= x.minStock ? "font-semibold text-rose-700" : ""}`}>{x.trackStock ? `${x.stockQty} ${x.unit}` : "—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title={p ? `Modifier ${p.reference}` : "Nouveau produit"} className="xl:col-span-2" actions={p && <Link href="/facture/produits" className="text-xs text-brand-700">+ Nouveau</Link>}>
          <ActionForm key={p?.id ?? "new"} action={factureAction} hidden={{ op: "product.save", id: p?.id }} resetOnSuccess={!p} className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <Field label="Référence" hint="auto si vide"><input name="reference" className="input" defaultValue={p?.reference} /></Field>
              <Field label="Désignation *" className="col-span-2"><input name="name" required className="input" defaultValue={p?.name} /></Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Type"><select name="kind" className="input" defaultValue={p?.kind ?? "product"}><option value="product">Produit</option><option value="service">Service</option></select></Field>
              <Field label="Catégorie"><select name="categoryId" className="input" defaultValue={p?.categoryId ?? ""}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
              <Field label="Unité"><select name="unit" className="input" defaultValue={p?.unit ?? "U"}>{units.map((u) => <option key={u}>{u}</option>)}</select></Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Prix de vente HT *"><input name="unitPrice" required inputMode="decimal" className="input" defaultValue={p?.unitPrice ?? ""} /></Field>
              <Field label="Prix d'achat HT"><input name="purchasePrice" inputMode="decimal" className="input" defaultValue={p?.purchasePrice ?? ""} /></Field>
              <Field label="TVA"><select name="vatRate" className="input" defaultValue={String(p?.vatRate ?? 19)}>{activeVatRates(org).map((r) => <option key={r} value={r}>{r} %</option>)}</select></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Stock minimum"><input name="minStock" inputMode="decimal" className="input" defaultValue={p?.minStock ?? ""} /></Field>
              <Field label="Code-barres"><input name="barcode" className="input" defaultValue={p?.barcode ?? ""} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="trackStock" defaultChecked={p ? p.trackStock : true} /> Géré en stock</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="fodec" defaultChecked={p?.fodec} /> Soumis au FODEC (1 %)</label>
            {p && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={p.active} /> Actif</label>}
            <SubmitButton>{p ? "Enregistrer" : "Créer le produit"}</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
