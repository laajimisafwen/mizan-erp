import { cnssQuarterlyDeclaration } from "@/server/payroll";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { QuarterPicker, currentQuarter } from "@/components/quarter-picker";

export const metadata = { title: "État CNSS" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string; q?: string }> }) {
  const sp = await searchParams;
  const year = Number(sp.year) || currentYear();
  const q = Number(sp.q) || currentQuarter();
  const { s, db } = await pageCtx();
  const d = await cnssQuarterlyDeclaration(db, s, year, q);
  const months = [0, 1, 2].map((i) => MONTHS_FR[(q - 1) * 3 + i]);
  return (
    <>
      <PageHeader title="État CNSS" subtitle={`Salaires soumis du ${q}${q === 1 ? "er" : "e"} trimestre ${year} (paies validées)`} actions={<QuarterPicker year={year} quarter={q} />} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Assurés" value={d.lines.length} />
        <Stat label="Assiette" value={formatTND(d.totals.base)} />
        <Stat label="Part salariale" value={formatTND(d.totals.employee)} />
        <Stat label="Part patronale" value={formatTND(d.totals.employer)} />
      </div>
      <Card padded={false}>
        {d.lines.length === 0 ? <Empty>Aucune paie validée sur ce trimestre.</Empty> : (
          <table className="data-table">
            <thead><tr><th>Matricule</th><th>Assuré</th><th>N° CNSS</th>{months.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Total</th><th className="num">Cotisations</th></tr></thead>
            <tbody>
              {d.lines.map((l) => <tr key={l.matricule}><td className="font-mono text-xs">{l.matricule}</td><td>{l.name}</td><td>{l.cnssNumber ?? <Badge tone="red">manquant</Badge>}</td>{l.months.map((m, i) => <td key={i} className="num">{m ? formatTND(m, false) : "—"}</td>)}<td className="num font-medium">{formatTND(l.total, false)}</td><td className="num">{formatTND(l.employee + l.employer, false)}</td></tr>)}
              <tr className="bg-slate-50 font-semibold"><td colSpan={6}>Total</td><td className="num">{formatTND(d.totals.base, false)}</td><td className="num">{formatTND(d.totals.employee + d.totals.employer, false)}</td></tr>
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
