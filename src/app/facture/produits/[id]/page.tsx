import Link from "next/link";
import { notFound } from "next/navigation";
import { listProducts } from "@/server/catalog";
import { productMovements } from "@/server/stock";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, MOVEMENT_KIND } from "@/lib/labels";
import { Card, Empty, KV, PageHeader, Stat } from "@/components/ui";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const p = (await listProducts(db, s)).find((x) => x.id === id);
  if (!p) notFound();
  const mv = await productMovements(db, s, id);
  return (
    <>
      <PageHeader title={p.name} subtitle={p.reference} back={{ href: "/facture/produits", label: "Produits" }} actions={<Link href={`/facture/produits?edit=${p.id}`} className="btn-secondary">Modifier</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Stock" value={p.trackStock ? `${p.stockQty} ${p.unit}` : "Non géré"} tone={p.trackStock && p.stockQty <= p.minStock ? "bad" : undefined} />
        <Stat label="Coût moyen (CMUP)" value={formatTND(p.purchasePrice)} />
        <Stat label="Prix de vente HT" value={formatTND(p.unitPrice)} />
        <Stat label="Marge unitaire" value={formatTND(p.unitPrice - p.purchasePrice)} hint={p.unitPrice > 0 ? `${(((p.unitPrice - p.purchasePrice) / p.unitPrice) * 100).toFixed(1)} %` : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Fiche"><KV items={[["TVA", `${p.vatRate} %`], ["FODEC", p.fodec ? "Oui" : "Non"], ["Stock minimum", `${p.minStock} ${p.unit}`], ["Valeur du stock", formatTND(p.stockQty * p.purchasePrice)], ["Code-barres", p.barcode ?? "—"]]} /></Card>
        <Card title="Mouvements de stock" padded={false} className="lg:col-span-2">
          {mv.length === 0 ? <Empty>Aucun mouvement.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Date</th><th>Origine</th><th className="num">Quantité</th><th className="num">Coût unitaire</th></tr></thead>
              <tbody>{mv.map((m) => (
                <tr key={m.id}><td>{fmtDate(m.date)}</td><td>{m.documentId ? <Link className="text-brand-700 hover:underline" href={`/facture/document/${m.documentId}`}>{m.label ?? MOVEMENT_KIND[m.kind]}</Link> : m.label ?? MOVEMENT_KIND[m.kind]}</td>
                  <td className={`num font-medium ${m.quantity < 0 ? "text-rose-700" : "text-emerald-700"}`}>{m.quantity > 0 ? "+" : ""}{m.quantity}</td><td className="num">{formatTND(m.unitCost, false)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
