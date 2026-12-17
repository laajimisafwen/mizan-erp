import { listPayrollRuns } from "@/server/payroll";
import { bankTransfers } from "@/server/payroll-reports";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { RunPicker } from "@/components/run-picker";

export const metadata = { title: "Virements bancaires" };

export default async function Page({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { s, db } = await pageCtx();
  const runs = await listPayrollRuns(db, s);
  const runId = (await searchParams).run ?? runs[0]?.id;
  if (!runId) return (<><PageHeader title="Virements bancaires" /><Card><Empty>Aucune paie calculée.</Empty></Card></>);
  const t = await bankTransfers(db, s, runId);
  return (
    <>
      <PageHeader title="Virements bancaires" subtitle={`Ordre de virement des salaires — ${MONTHS_FR[t.run.month - 1]} ${t.run.year}`} actions={<><RunPicker runs={runs} current={runId} /><a href={`/api/export/virements?run=${runId}`} className="btn-secondary">Fichier CSV</a><a href={`/imprimer/virements/${runId}`} target="_blank" className="btn-primary">Imprimer l&apos;ordre</a></>} />
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Stat label="Bénéficiaires" value={t.lines.length} />
        <Stat label="Montant total" value={formatTND(t.total)} tone="good" />
        <Stat label="RIB manquants" value={t.missingRib} tone={t.missingRib ? "bad" : "good"} />
      </div>
      <Card title={`Compte débité : ${t.org.bankRib ?? "RIB de l'entreprise non renseigné"}`} padded={false}>
        {t.lines.length === 0 ? <Empty>Aucun salarié payé par virement.</Empty> : (
          <table className="data-table">
            <thead><tr><th>Matricule</th><th>Bénéficiaire</th><th>RIB</th><th className="num">Montant</th></tr></thead>
            <tbody>
              {t.lines.map((l) => <tr key={l.matricule}><td className="font-mono text-xs">{l.matricule}</td><td>{l.name}</td><td className="font-mono text-xs">{l.rib ?? <Badge tone="red">manquant</Badge>}</td><td className="num font-medium">{formatTND(l.amount, false)}</td></tr>)}
              <tr className="bg-slate-50 font-semibold"><td colSpan={3}>Total</td><td className="num">{formatTND(t.total, false)}</td></tr>
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
