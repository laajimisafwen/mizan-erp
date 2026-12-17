import Link from "next/link";
import { factureDashboard } from "@/server/dashboard";
import { pageCtx, currentYear } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { fmtDate } from "@/lib/labels";
import { Card, Empty, PageHeader, Progress, Stat } from "@/components/ui";
import { RevenueChart } from "@/components/charts";

export const metadata = { title: "Tableau de bord — Facturation" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const year = Number((await searchParams).year) || currentYear();
  const { s, db } = await pageCtx();
  const d = await factureDashboard(db, s, year, today());
  return (
    <>
      <PageHeader
        title="Tableau de bord"
        subtitle={`Facturation ${year}`}
        actions={
          <>
            {[year - 1, year].map((y) => <Link key={y} href={`/facture?year=${y}`} className={y === year ? "btn-primary" : "btn-secondary"}>{y}</Link>)}
            <Link href="/facture/factures/nouveau" className="btn-primary">+ Facture</Link>
            <Link href="/facture/devis/nouveau" className="btn-secondary">+ Devis</Link>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Chiffre d'affaires HT" value={formatTND(d.revenueHT)} />
        <Stat label="Encaissements" value={formatTND(d.cashIn)} tone="good" />
        <Stat label="Créances clients" value={formatTND(d.receivables)} hint={`en retard : ${formatTND(d.overdueTotal)}`} tone={d.overdueTotal > 0 ? "warn" : undefined} />
        <Stat label="TVA à payer" value={formatTND(d.vat.payable)} hint={`collectée ${formatTND(d.vat.collected)} − déductible ${formatTND(d.vat.deductible)}`} />
        <Stat label="Valeur du stock" value={formatTND(d.stockValue)} hint={`${d.lowStock.length} article(s) sous le minimum`} tone={d.lowStock.length ? "warn" : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Chiffre d'affaires et encaissements" className="lg:col-span-2"><RevenueChart data={d.monthly} /></Card>
        <Card title="Top clients">
          {d.topCustomers.length === 0 ? <Empty>Aucune vente validée.</Empty> : (
            <ul className="space-y-3">
              {d.topCustomers.map((c) => (
                <li key={c.name}>
                  <div className="mb-1 flex justify-between gap-2 text-sm"><span className="truncate font-medium">{c.name}</span><span className="whitespace-nowrap tabular-nums">{formatTND(c.revenue)}</span></div>
                  <Progress value={(c.revenue / d.topCustomers[0].revenue) * 100} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Factures en retard" padded={false} className="lg:col-span-2">
          {d.overdue.length === 0 ? <Empty>Aucune facture en retard 🎉</Empty> : (
            <table className="data-table">
              <thead><tr><th>N°</th><th>Client</th><th>Échéance</th><th className="num">Reste dû</th></tr></thead>
              <tbody>{d.overdue.slice(0, 10).map((o) => (
                <tr key={o.id}><td><Link className="text-brand-700 hover:underline" href={`/facture/document/${o.id}`}>{o.number}</Link></td><td>{o.customerName}</td><td>{fmtDate(o.dueDate)}</td><td className="num font-medium text-rose-700">{formatTND(o.balance)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Stock bas" padded={false}>
          {d.lowStock.length === 0 ? <Empty>Aucun article sous le minimum.</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">{d.lowStock.map((p) => (
              <li key={p.id} className="flex justify-between px-5 py-2"><Link href={`/facture/produits/${p.id}`} className="text-brand-700 hover:underline">{p.name}</Link><span className="text-rose-700">{p.qty} / min {p.min} {p.unit}</span></li>
            ))}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
