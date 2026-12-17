import { listPayrollRuns } from "@/server/payroll";
import { payrollJournal } from "@/server/payroll-reports";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR } from "@/lib/labels";
import { Card, Empty, PageHeader } from "@/components/ui";
import { RunPicker } from "@/components/run-picker";

export const metadata = { title: "Journal de paie" };

const COLS = [["base", "Base"], ["absence", "Absences"], ["overtime", "H. sup"], ["items", "Primes"], ["gross", "Brut"], ["cnss", "CNSS"], ["taxable", "Imposable"], ["irpp", "IRPP"], ["css", "CSS"], ["advance", "Avances / ret."], ["net", "Net"], ["employerCnss", "CNSS pat."], ["employerOther", "AT/TFP/FOP."], ["cost", "Coût"]] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { s, db } = await pageCtx();
  const runs = await listPayrollRuns(db, s);
  const runId = (await searchParams).run ?? runs[0]?.id;
  if (!runId) return (<><PageHeader title="Journal de paie" /><Card><Empty>Aucune paie calculée.</Empty></Card></>);
  const j = await payrollJournal(db, s, runId);
  return (
    <>
      <PageHeader title="Journal de paie" subtitle={`${MONTHS_FR[j.run.month - 1]} ${j.run.year} — récapitulatif des bulletins`} actions={<><RunPicker runs={runs} current={runId} /><a href={`/api/export/journal-paie?run=${runId}`} className="btn-primary">Exporter CSV</a></>} />
      <Card padded={false}>
        <div className="overflow-x-auto">
          <table className="data-table min-w-[1300px]">
            <thead><tr><th>Matricule</th><th>Salarié</th>{COLS.map(([, l]) => <th key={l} className="num">{l}</th>)}</tr></thead>
            <tbody>
              {j.lines.map((l) => <tr key={l.matricule}><td className="font-mono text-xs">{l.matricule}</td><td>{l.name}</td>{COLS.map(([k]) => <td key={k} className={`num ${k === "net" ? "font-semibold" : ""}`}>{formatTND(l[k], false)}</td>)}</tr>)}
              <tr className="bg-slate-50 font-semibold"><td colSpan={2}>Totaux</td>{COLS.map(([k]) => <td key={k} className="num">{formatTND(j.totals[k], false)}</td>)}</tr>
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
