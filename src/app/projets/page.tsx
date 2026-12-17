import Link from "next/link";
import { projetsDashboard } from "@/server/dashboard";
import { pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND, formatPct } from "@/lib/money";
import { HEALTH, STAGE } from "@/lib/labels";
import { Card, Empty, PageHeader, Progress, Stat, StatusBadge } from "@/components/ui";
import { PipelineChart } from "@/components/charts";
import { Heatmap } from "@/components/heatmap";

export const metadata = { title: "Tableau de bord — Projets" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const d = await projetsDashboard(db, s, today());
  const open = d.pipeline.filter((p) => !["won", "lost"].includes(p.stage));
  return (
    <>
      <PageHeader title="Tableau de bord" subtitle="Project Operations : du pipeline commercial à la rentabilité" actions={<><Link href="/projets/opportunites" className="btn-secondary">+ Opportunité</Link><Link href="/projets/projets" className="btn-primary">Projets</Link></>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Projets actifs" value={d.activeProjects} hint={`${d.totalProjects} au total`} />
        <Stat label="Pipeline pondéré" value={formatTND(open.reduce((a, p) => a + p.weighted, 0))} />
        <Stat label="Coûts réels" value={formatTND(d.costTotal)} />
        <Stat label="Ventes facturées" value={formatTND(d.billedTotal)} tone="good" />
        <Stat label="Non facturé (WIP)" value={formatTND(d.unbilledTotal)} tone={d.unbilledTotal > 0 ? "warn" : undefined} hint={<Link href="/projets/facturation" className="text-brand-700">Facturer →</Link>} />
        <Stat label="Occupation moyenne" value={`${d.avgUtilization} %`} hint="4 prochaines semaines" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Pipeline par étape" className="lg:col-span-2">
          <PipelineChart data={d.pipeline.map((p) => ({ label: STAGE[p.stage].label, amount: p.value, weighted: p.weighted }))} />
        </Card>
        <Card title="Santé des projets" padded={false}>
          {d.kpis.length === 0 ? <Empty>Aucun projet actif.</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">{d.kpis.map((k) => (
              <li key={k.id} className="px-5 py-3">
                <div className="mb-1 flex items-center justify-between gap-2"><Link href={`/projets/projets/${k.id}`} className="truncate font-medium text-brand-700 hover:underline">{k.code} · {k.name}</Link><StatusBadge map={HEALTH} value={k.health} /></div>
                <div className="flex items-center gap-2 text-xs text-slate-500"><span className="w-20">Avancement</span><div className="flex-1"><Progress value={k.progressPct} /></div><span className="w-12 text-right">{formatPct(k.progressPct)}</span></div>
                <div className="flex items-center gap-2 text-xs text-slate-500"><span className="w-20">Budget</span><div className="flex-1"><Progress value={k.budgetConsumedPct} tone={k.budgetConsumedPct > 100 ? "red" : k.budgetConsumedPct > k.progressPct + 10 ? "amber" : "brand"} /></div><span className="w-12 text-right">{formatPct(k.budgetConsumedPct)}</span></div>
                <p className="mt-1 text-xs text-slate-500">Marge {formatTND(k.grossMargin)} ({formatPct(k.marginPct)})</p>
              </li>
            ))}</ul>
          )}
        </Card>
        <Card title="Occupation des ressources" className="lg:col-span-3" actions={<Link href="/projets/ressources/planning" className="text-xs text-brand-700">Planning complet →</Link>}>
          <Heatmap board={d.utilization} />
        </Card>
      </div>
    </>
  );
}
