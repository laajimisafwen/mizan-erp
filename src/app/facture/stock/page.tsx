import Link from "next/link";
import { recentMovements, stockLevels } from "@/server/stock";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, MOVEMENT_KIND } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "Stock" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [levels, mv] = await Promise.all([stockLevels(db, s), recentMovements(db, s, 40)]);
  return (
    <>
      <PageHeader title="Stock" subtitle="Valorisation au coût moyen unitaire pondéré (CMUP)" actions={<><Link href="/facture/entrees/nouveau" className="btn-secondary">+ Bon d&apos;entrée</Link><Link href="/facture/inventaires" className="btn-primary">Inventaires</Link></>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Articles suivis" value={levels.length} />
        <Stat label="Valeur du stock" value={formatTND(levels.reduce((a, p) => a + p.value, 0))} />
        <Stat label="Sous le minimum" value={levels.filter((p) => p.belowMin).length} tone={levels.some((p) => p.belowMin) ? "bad" : "good"} />
        <Stat label="Ruptures" value={levels.filter((p) => p.stockQty <= 0).length} tone={levels.some((p) => p.stockQty <= 0) ? "bad" : undefined} />
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="État du stock" padded={false} className="xl:col-span-3">
          {levels.length === 0 ? <Empty>Aucun article géré en stock.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Réf.</th><th>Article</th><th className="num">Quantité</th><th className="num">Minimum</th><th className="num">CMUP</th><th className="num">Valeur</th></tr></thead>
              <tbody>{levels.map((p) => (
                <tr key={p.id}><td className="font-mono text-xs">{p.reference}</td><td><Link href={`/facture/produits/${p.id}`} className="text-brand-700 hover:underline">{p.name}</Link> {p.belowMin && <Badge tone="red">à réapprovisionner</Badge>}</td>
                  <td className="num font-medium">{p.stockQty} {p.unit}</td><td className="num">{p.minStock}</td><td className="num">{formatTND(p.purchasePrice, false)}</td><td className="num">{formatTND(p.value, false)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Derniers mouvements" padded={false} className="xl:col-span-2">
          {mv.length === 0 ? <Empty>Aucun mouvement.</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">{mv.map(({ mv: m, productName, unit }) => (
              <li key={m.id} className="flex justify-between gap-2 px-5 py-2">
                <span><span className="font-medium">{productName}</span><span className="block text-xs text-slate-500">{fmtDate(m.date)} · {m.documentId ? <Link className="text-brand-700 hover:underline" href={`/facture/document/${m.documentId}`}>{m.label ?? MOVEMENT_KIND[m.kind]}</Link> : m.label ?? MOVEMENT_KIND[m.kind]}</span></span>
                <span className={`whitespace-nowrap font-medium ${m.quantity < 0 ? "text-rose-700" : "text-emerald-700"}`}>{m.quantity > 0 ? "+" : ""}{m.quantity} {unit}</span>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
