import Link from "next/link";
import { listProducts } from "@/server/catalog";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { saveProductAction } from "@/app/actions/sales";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";

export const metadata = { title: "Articles & services" };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { s, db } = await pageCtx();
  const { edit } = await searchParams;
  const list = await listProducts(db, s);
  const p = list.find((x) => x.id === edit);
  return (
    <>
      <PageHeader title="Articles & services" subtitle="Catalogue utilisé dans les devis et factures" />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card padded={false} className="xl:col-span-3">
          {list.length === 0 ? (
            <Empty>Aucun article.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Réf.</th>
                    <th>Désignation</th>
                    <th>Unité</th>
                    <th className="num">Prix HT</th>
                    <th className="num">TVA</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id} className={x.active ? "" : "opacity-50"}>
                      <td className="font-mono text-xs">{x.reference}</td>
                      <td>
                        <Link href={`/ventes/articles?edit=${x.id}`} className="font-medium text-brand-700 hover:underline">
                          {x.name}
                        </Link>
                        <div className="space-x-1">
                          <Badge>{x.kind === "service" ? "Service" : "Produit"}</Badge>
                          {x.fodec && <Badge tone="amber">FODEC</Badge>}
                        </div>
                      </td>
                      <td>{x.unit}</td>
                      <td className="num">{formatTND(x.unitPrice)}</td>
                      <td className="num">{x.vatRate} %</td>
                      <td className="num">
                        <Link href={`/ventes/articles?edit=${x.id}`} className="text-xs text-slate-500 hover:underline">
                          Modifier
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card
          title={p ? `Modifier ${p.reference}` : "Nouvel article"}
          className="xl:col-span-2"
          actions={p && <Link href="/ventes/articles" className="text-xs text-brand-700 hover:underline">+ Nouveau</Link>}
        >
          <ActionForm key={p?.id ?? "new"} action={saveProductAction} hidden={{ id: p?.id }} resetOnSuccess={!p} className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <Field label="Référence" hint="auto si vide">
                <input name="reference" className="input" defaultValue={p?.reference} />
              </Field>
              <Field label="Désignation *" className="col-span-2">
                <input name="name" required className="input" defaultValue={p?.name} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <select name="kind" className="input" defaultValue={p?.kind ?? "service"}>
                  <option value="service">Service</option>
                  <option value="product">Produit</option>
                </select>
              </Field>
              <Field label="Unité">
                <select name="unit" className="input" defaultValue={p?.unit ?? "U"}>
                  {["U", "H", "J", "Mois", "Forfait", "Kg", "m", "m²", "L"].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prix unitaire HT (TND) *">
                <input name="unitPrice" required inputMode="decimal" className="input" defaultValue={p?.unitPrice ?? ""} />
              </Field>
              <Field label="TVA">
                <select name="vatRate" className="input" defaultValue={String(p?.vatRate ?? 19)}>
                  {[19, 13, 7, 0].map((r) => (
                    <option key={r} value={r}>{r} %</option>
                  ))}
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="fodec" defaultChecked={p?.fodec} /> Soumis au FODEC (produit industriel)
            </label>
            {p && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={p.active} /> Actif
              </label>
            )}
            <SubmitButton>{p ? "Enregistrer" : "Créer l'article"}</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
