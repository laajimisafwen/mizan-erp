import { advancedJournal } from "@/server/payroll-reports";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR } from "@/lib/labels";
import { Card, Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Journal de paie avancé" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const year = Number(sp.year) || currentYear();
  const from = Number(sp.from) || 1;
  const to = Number(sp.to) || 12;
  const { s, db } = await pageCtx();
  const j = await advancedJournal(db, s, year, from, to);
  return (
    <>
      <PageHeader
        title="Journal de paie avancé"
        subtitle={`Cumul par salarié et par rubrique — ${j.runs} paie(s)`}
        actions={
          <form className="flex items-center gap-2">
            <input name="year" type="number" defaultValue={year} className="input w-24" aria-label="Année" />
            <select name="from" defaultValue={from} className="input w-36" aria-label="Du mois">{MONTHS_FR.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
            <select name="to" defaultValue={to} className="input w-36" aria-label="Au mois">{MONTHS_FR.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
            <button className="btn-secondary">Afficher</button>
          </form>
        }
      />
      <Card padded={false}>
        {j.lines.length === 0 ? <Empty>Aucune paie sur la période.</Empty> : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[1100px]">
              <thead><tr><th>Salarié</th><th className="num">Mois</th>{j.rubrics.map((r) => <th key={r} className="num">{r}</th>)}<th className="num">Brut</th><th className="num">CNSS</th><th className="num">IRPP</th><th className="num">CSS</th><th className="num">Net</th><th className="num">Coût</th></tr></thead>
              <tbody>
                {j.lines.map((l) => (
                  <tr key={l.matricule}><td>{l.name}<div className="font-mono text-xs text-slate-500">{l.matricule}</div></td><td className="num">{l.months}</td>{j.rubrics.map((r) => <td key={r} className="num">{l.rubrics[r] ? formatTND(l.rubrics[r], false) : "—"}</td>)}<td className="num">{formatTND(l.gross, false)}</td><td className="num">{formatTND(l.cnss, false)}</td><td className="num">{formatTND(l.irpp, false)}</td><td className="num">{formatTND(l.css, false)}</td><td className="num font-semibold">{formatTND(l.net, false)}</td><td className="num">{formatTND(l.cost, false)}</td></tr>
                ))}
                <tr className="bg-slate-50 font-semibold"><td colSpan={2 + j.rubrics.length}>Totaux</td>{(["gross", "cnss", "irpp", "css", "net", "cost"] as const).map((k) => <td key={k} className="num">{formatTND(j.lines.reduce((a, l) => a + l[k], 0), false)}</td>)}</tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
