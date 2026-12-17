import Link from "next/link";
import { paieDashboard } from "@/server/dashboard";
import { pageCtx, currentYear } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { MONTHS_FR, RUN_STATUS } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { PayrollChart } from "@/components/charts";

export const metadata = { title: "Tableau de bord — Paie" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const year = Number((await searchParams).year) || currentYear();
  const { s, db } = await pageCtx();
  const d = await paieDashboard(db, s, year, today());
  return (
    <>
      <PageHeader title="Tableau de bord" subtitle={`Paie & RH ${year}`} actions={<>{[year - 1, year].map((y) => <Link key={y} href={`/paie?year=${y}`} className={y === year ? "btn-primary" : "btn-secondary"}>{y}</Link>)}<Link href="/paie/calcul" className="btn-primary">Calcul de la paie</Link></>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Effectif actif" value={d.headcount} hint={d.byContract.map((c) => `${c.count} ${c.type}`).join(" · ")} />
        <Stat label="Masse salariale brute" value={formatTND(d.totalGross)} />
        <Stat label="Net versé" value={formatTND(d.totalNet)} />
        <Stat label="Coût employeur" value={formatTND(d.totalCost)} />
        <Stat label="IRPP + CSS retenus" value={formatTND(d.totalIrpp)} />
        <Stat label="Cotisations CNSS" value={formatTND(d.totalCnss)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Évolution mensuelle" className="lg:col-span-2"><PayrollChart data={d.monthly} /></Card>
        <Card title="Ressources humaines">
          <ul className="space-y-3 text-sm">
            <li className="flex justify-between"><span>Salaire de base moyen</span><strong>{formatTND(d.averageGross)}</strong></li>
            <li className="flex justify-between"><span>Salariés en congé aujourd&apos;hui</span><strong>{d.onLeave}</strong></li>
            <li className="flex justify-between"><span>Demandes de congé en attente</span><Link href="/paie/conges" className="font-semibold text-brand-700">{d.pendingLeaves}</Link></li>
          </ul>
        </Card>
        <Card title="Paies de l'année" padded={false} className="lg:col-span-3">
          {d.runs.length === 0 ? <Empty action={<Link href="/paie/calcul" className="btn-primary">Calculer une paie</Link>}>Aucune paie sur {year}.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Mois</th><th>Statut</th><th className="num">Brut</th><th className="num">CNSS</th><th className="num">IRPP</th><th className="num">Net</th><th className="num">Coût employeur</th></tr></thead>
              <tbody>{d.runs.map((r) => (
                <tr key={r.id}><td><Link className="font-medium text-brand-700 hover:underline" href={`/paie/calcul/${r.id}`}>{MONTHS_FR[r.month - 1]} {r.year}</Link></td><td><StatusBadge map={RUN_STATUS} value={r.status} /></td><td className="num">{formatTND(r.totalGross, false)}</td><td className="num">{formatTND(r.totalCnssEmployee + r.totalCnssEmployer, false)}</td><td className="num">{formatTND(r.totalIrpp, false)}</td><td className="num font-medium">{formatTND(r.totalNet, false)}</td><td className="num">{formatTND(r.totalEmployerCost, false)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
