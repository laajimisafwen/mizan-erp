import { listPayrollRuns } from "@/server/payroll";
import { cashStatement } from "@/server/payroll-reports";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR, PAY_MODE } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";
import { RunPicker } from "@/components/run-picker";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "État de caisse" };

export default async function Page({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { s, db } = await pageCtx();
  const runs = await listPayrollRuns(db, s);
  const runId = (await searchParams).run ?? runs[0]?.id;
  if (!runId) return (<><PageHeader title="État de caisse" /><Card><Empty>Aucune paie calculée.</Empty></Card></>);
  const c = await cashStatement(db, s, runId);
  return (
    <>
      <PageHeader title="État de caisse" subtitle={`Salariés payés en espèces ou par chèque — ${MONTHS_FR[c.run.month - 1]} ${c.run.year}`} actions={<><RunPicker runs={runs} current={runId} /><PrintButton /></>} />
      <div className="mb-6 grid grid-cols-2 gap-4"><Stat label="Salariés" value={c.lines.length} /><Stat label="Total à décaisser" value={formatTND(c.total)} /></div>
      <Card padded={false}>
        {c.lines.length === 0 ? <Empty>Aucun salarié payé en espèces ou par chèque.</Empty> : (
          <table className="data-table">
            <thead><tr><th>Matricule</th><th>Salarié</th><th>Mode</th><th className="num">Net à payer</th><th className="w-48">Émargement</th></tr></thead>
            <tbody>
              {c.lines.map((l) => <tr key={l.matricule}><td className="font-mono text-xs">{l.matricule}</td><td>{l.name}</td><td>{PAY_MODE[l.mode]}</td><td className="num font-medium">{formatTND(l.amount, false)}</td><td className="border-b border-dashed" /></tr>)}
              <tr className="bg-slate-50 font-semibold"><td colSpan={3}>Total</td><td className="num">{formatTND(c.total, false)}</td><td /></tr>
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
