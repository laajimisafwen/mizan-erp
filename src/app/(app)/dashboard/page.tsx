import Link from "next/link";
import { getDashboard } from "@/server/dashboard";
import { pendingApprovals } from "@/server/projects";
import { pageCtx, currentYear } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND, formatPct } from "@/lib/money";
import { fmtDate, HEALTH } from "@/lib/labels";
import { Card, Empty, PageHeader, Progress, Stat, StatusBadge } from "@/components/ui";
import { RevenueChart } from "@/components/charts";

export const metadata = { title: "Tableau de bord" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { s, db } = await pageCtx();
  const year = Number((await searchParams).year) || currentYear();
  const d = await getDashboard(db, s, year, today());
  const pending = await pendingApprovals(db, s);

  return (
    <>
      <PageHeader
        title={`Bonjour ${s.name.split(" ")[0]} 👋`}
        subtitle={`Vue d'ensemble ${year} — ${s.orgName}`}
        actions={
          <>
            {[year - 1, year].map((y) => (
              <Link key={y} href={`/dashboard?year=${y}`} className={y === year ? "btn-primary" : "btn-secondary"}>
                {y}
              </Link>
            ))}
            <a href={`/api/export/dashboard?year=${year}`} className="btn-secondary">
              Export CSV (Power BI)
            </a>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Chiffre d'affaires HT" value={formatTND(d.revenueHT)} hint={`TVA collectée : ${formatTND(d.vatCollected)}`} />
        <Stat label="Encaissements" value={formatTND(d.cashIn)} tone="good" />
        <Stat
          label="Créances clients"
          value={formatTND(d.receivables)}
          hint={`dont en retard : ${formatTND(d.overdueTotal)}`}
          tone={d.overdueTotal > 0 ? "warn" : undefined}
        />
        <Stat label="Coût salarial" value={formatTND(d.payrollCost)} hint={`Net versé : ${formatTND(d.payrollNet)}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Activité mensuelle" className="lg:col-span-2">
          <RevenueChart data={d.monthly} />
        </Card>
        <Card title="Top clients (CA HT)">
          {d.topCustomers.length === 0 ? (
            <Empty>Aucune facture validée sur {year}.</Empty>
          ) : (
            <ul className="space-y-3">
              {d.topCustomers.map((c) => (
                <li key={c.name}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="truncate font-medium">{c.name}</span>
                    <span className="whitespace-nowrap tabular-nums text-slate-600">{formatTND(c.revenue)}</span>
                  </div>
                  <Progress value={d.revenueHT > 0 ? (c.revenue / d.topCustomers[0].revenue) * 100 : 0} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title={`Projets en cours (${d.activeProjects})`}
          className="lg:col-span-2"
          padded={false}
          actions={<span className="text-xs text-slate-500">À facturer : {formatTND(d.unbilledTotal)}</span>}
        >
          {d.projectKpis.length === 0 ? (
            <Empty action={<Link href="/projets" className="btn-primary">Créer un projet</Link>}>Aucun projet actif.</Empty>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Projet</th>
                  <th>Santé</th>
                  <th>Avancement</th>
                  <th className="num">Budget consommé</th>
                  <th className="num">Marge</th>
                </tr>
              </thead>
              <tbody>
                {d.projectKpis.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/projets/${p.id}`} className="font-medium text-brand-700 hover:underline">
                        {p.code}
                      </Link>
                      <div className="text-xs text-slate-500">{p.name}</div>
                    </td>
                    <td>
                      <StatusBadge map={HEALTH} value={p.health} />
                    </td>
                    <td className="w-40">
                      <Progress value={p.progressPct} />
                      <span className="text-xs text-slate-500">{formatPct(p.progressPct, 0)}</span>
                    </td>
                    <td className="num">{formatPct(p.budgetConsumedPct, 0)}</td>
                    <td className="num">
                      {formatTND(p.grossMargin)}
                      <div className="text-xs text-slate-500">{formatPct(p.marginPct)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <div className="space-y-6">
          <Card title="Factures en retard" padded={false}>
            {d.overdue.length === 0 ? (
              <Empty>Aucune facture en retard 🎉</Empty>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {d.overdue.slice(0, 6).map((o) => (
                  <li key={o.id} className="flex justify-between gap-2 px-5 py-2.5">
                    <Link href={`/ventes/document/${o.id}`} className="truncate text-brand-700 hover:underline">
                      {o.customerName}
                      <span className="block text-xs text-slate-500">échéance {fmtDate(o.dueDate)}</span>
                    </Link>
                    <span className="whitespace-nowrap tabular-nums font-medium text-rose-700">{formatTND(o.balance)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="À approuver">
            <p className="text-sm text-slate-600">
              <strong>{pending.times.length}</strong> saisie(s) de temps et <strong>{pending.expenses.length}</strong> dépense(s)
              en attente.
            </p>
            <Link href="/temps" className="btn-secondary mt-3">
              Ouvrir les approbations
            </Link>
          </Card>
        </div>
      </div>
    </>
  );
}
