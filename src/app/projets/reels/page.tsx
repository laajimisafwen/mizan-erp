import Link from "next/link";
import { listActuals } from "@/server/actuals";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { ACTUAL_CLASS, ACTUAL_TYPE, fmtDate } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";

export const metadata = { title: "Réels" };

export default async function Page({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  const { s, db } = await pageCtx();
  const all = await listActuals(db, s, undefined, 500);
  const live = all.filter((x) => !x.a.reversed);
  const list = type ? all.filter((x) => x.a.type === type) : all;
  const sum = (t: string) => live.filter((x) => x.a.type === t).reduce((a, x) => a + x.a.amount, 0);
  return (
    <>
      <PageHeader title="Réels (comptabilisation)" subtitle="Journal des coûts et revenus projet : approbations, jalons, factures validées, avoirs et ajustements de paie" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Coûts" value={formatTND(sum("cost"))} />
        <Stat label="Ventes non facturées (WIP)" value={formatTND(live.filter((x) => x.a.type === "unbilled_sales" && !x.a.invoiceId).reduce((a, x) => a + x.a.amount, 0))} tone="warn" />
        <Stat label="Ventes facturées" value={formatTND(sum("billed_sales"))} tone="good" />
      </div>
      <div className="mb-3 flex gap-2">
        {[["", "Tous"], ...Object.entries(ACTUAL_TYPE).map(([k, v]) => [k, v.label])].map(([k, l]) => <Link key={k} href={`/projets/reels${k ? `?type=${k}` : ""}`} className={`rounded-full px-3 py-1 text-xs font-medium ${(type ?? "") === k ? "bg-brand-700 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{l}</Link>)}
      </div>
      <Card padded={false}>
        {list.length === 0 ? <Empty>Aucun réel.</Empty> : (
          <table className="data-table">
            <thead><tr><th>Date</th><th>Projet</th><th>Type</th><th>Classe</th><th>Description</th><th className="num">Montant</th><th>Facture</th></tr></thead>
            <tbody>{list.map(({ a, projectCode, invoiceNumber }) => (
              <tr key={a.id} className={a.reversed ? "opacity-50 line-through" : ""}><td>{fmtDate(a.date)}</td><td><Link className="text-brand-700 hover:underline" href={`/projets/projets/${a.projectId}?tab=reels`}>{projectCode}</Link></td><td><StatusBadge map={ACTUAL_TYPE} value={a.type} /></td><td>{ACTUAL_CLASS[a.transactionClass]}</td><td className="text-xs">{a.description}</td><td className={`num ${a.amount < 0 ? "text-rose-700" : ""}`}>{formatTND(a.amount, false)}</td><td>{a.invoiceId ? <Link className="text-xs text-brand-700" href={`/facture/document/${a.invoiceId}`}>{invoiceNumber ?? "brouillon"}</Link> : "—"}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
