import Link from "next/link";
import { listProjects, getProject } from "@/server/projects";
import { pageCtx } from "@/lib/page";
import { formatPct, formatTND } from "@/lib/money";
import { HEALTH, PROJECT_STATUS } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";

export const metadata = { title: "Rentabilité" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const projs = (await listProjects(db, s)).filter((p) => p.project.status !== "cancelled");
  const rows = await Promise.all(
    projs.map(async (p) => {
      const d = await getProject(db, s, p.project.id);
      return { p: p.project, customer: p.customerName, f: d.financials, a: d.actuals };
    }),
  );
  const tot = (fn: (r: (typeof rows)[number]) => number) => rows.reduce((x, r) => x + fn(r), 0);
  const revenue = tot((r) => r.f.recognizedRevenue);
  const cost = tot((r) => r.f.actualCost);
  return (
    <>
      <PageHeader title="Rentabilité" subtitle="Indicateurs de performance par projet (équivalent des tableaux Power BI de Project Operations)" actions={<a href="/api/export/rentabilite" className="btn-secondary">Exporter CSV (Power BI / Excel)</a>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Revenu reconnu" value={formatTND(revenue)} />
        <Stat label="Coût réel" value={formatTND(cost)} />
        <Stat label="Marge brute" value={formatTND(revenue - cost)} tone={revenue - cost >= 0 ? "good" : "bad"} hint={revenue ? formatPct(((revenue - cost) / revenue) * 100) : undefined} />
        <Stat label="Facturé" value={formatTND(tot((r) => r.a.billed))} />
        <Stat label="Non facturé" value={formatTND(tot((r) => r.a.unbilled))} tone="warn" />
      </div>
      <Card padded={false}>
        {rows.length === 0 ? <Empty>Aucun projet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[1100px]">
              <thead><tr><th>Projet</th><th>Statut</th><th>Santé</th><th className="num">Budget coût</th><th className="num">Coût réel</th><th className="num">Revenu</th><th className="num">Marge</th><th className="num">Marge %</th><th className="num">Avanc.</th><th className="num">CPI</th><th className="num">SPI</th><th className="num">EAC</th></tr></thead>
              <tbody>{rows.map(({ p, customer, f }) => (
                <tr key={p.id}>
                  <td><Link href={`/projets/projets/${p.id}`} className="font-medium text-brand-700 hover:underline">{p.code} · {p.name}</Link><span className="block text-xs text-slate-500">{customer ?? "Interne"}</span></td>
                  <td><StatusBadge map={PROJECT_STATUS} value={p.status} /></td><td><StatusBadge map={HEALTH} value={f.health} /></td>
                  <td className="num">{formatTND(f.budgetCost, false)}</td><td className="num">{formatTND(f.actualCost, false)}</td><td className="num">{formatTND(f.recognizedRevenue, false)}</td>
                  <td className={`num font-medium ${f.grossMargin < 0 ? "text-rose-700" : ""}`}>{formatTND(f.grossMargin, false)}</td><td className="num">{formatPct(f.marginPct)}</td><td className="num">{formatPct(f.progressPct, 0)}</td>
                  <td className={`num ${f.cpi !== null && f.cpi < 0.9 ? "text-rose-700" : ""}`}>{f.cpi ?? "—"}</td><td className={`num ${f.spi !== null && f.spi < 0.9 ? "text-rose-700" : ""}`}>{f.spi ?? "—"}</td><td className="num">{formatTND(f.estimateAtCompletion, false)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
