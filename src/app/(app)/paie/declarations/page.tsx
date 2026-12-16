import Link from "next/link";
import { annualTaxReport, cnssQuarterlyDeclaration } from "@/server/payroll";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "Déclarations sociales et fiscales" };

export default async function DeclarationsPage({ searchParams }: { searchParams: Promise<{ year?: string; q?: string }> }) {
  const sp = await searchParams;
  const year = Number(sp.year) || currentYear();
  const quarter = Number(sp.q) || Math.ceil((new Date().getMonth() + 1) / 3);
  const { s, db } = await pageCtx();
  const cnss = await cnssQuarterlyDeclaration(db, s, year, quarter);
  const tax = await annualTaxReport(db, s, year);
  const months = [1, 2, 3].map((i) => MONTHS_FR[(quarter - 1) * 3 + i - 1]);

  return (
    <>
      <PageHeader
        title="Déclarations CNSS & IRPP"
        subtitle="Établies à partir des paies validées"
        actions={
          <form className="flex gap-2">
            <select name="q" defaultValue={quarter} className="input w-36">
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>{q}ᵉ trimestre</option>)}
            </select>
            <input name="year" type="number" defaultValue={year} className="input w-24" />
            <button className="btn-secondary">Afficher</button>
          </form>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={`Salaires déclarés T${quarter}`} value={formatTND(cnss.totals.base)} />
        <Stat label="Cotisations CNSS à payer" value={formatTND(cnss.totals.employee + cnss.totals.employer)} hint={`salariales ${formatTND(cnss.totals.employee)} · patronales ${formatTND(cnss.totals.employer)}`} />
        <Stat label={`IRPP retenu ${year}`} value={formatTND(tax.totals.irpp)} />
        <Stat label={`CSS retenue ${year}`} value={formatTND(tax.totals.css)} />
      </div>
      <Card
        title={`Déclaration trimestrielle des salaires CNSS — T${quarter} ${year}`}
        padded={false}
        className="mb-6"
        actions={<a className="btn-secondary" href={`/api/export/cnss?year=${year}&q=${quarter}`}>Export CSV</a>}
      >
        {cnss.lines.length === 0 ? (
          <Empty>Aucune paie validée sur ce trimestre. <Link className="text-brand-700 underline" href="/paie/periodes">Gérer les paies</Link></Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr><th>Matricule</th><th>Nom et prénom</th><th>N° CNSS</th><th>CIN</th>{months.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Total</th><th className="num">Cotisations</th></tr>
              </thead>
              <tbody>
                {cnss.lines.map((l) => (
                  <tr key={l.matricule}>
                    <td className="font-mono text-xs">{l.matricule}</td><td>{l.name}</td><td>{l.cnssNumber ?? "—"}</td><td>{l.cin ?? "—"}</td>
                    {l.months.map((m, i) => <td key={i} className="num">{m ? formatTND(m, false) : "—"}</td>)}
                    <td className="num font-medium">{formatTND(l.total, false)}</td>
                    <td className="num">{formatTND(l.employee + l.employer, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title={`État annuel des retenues à la source sur salaires — ${year}`} padded={false} actions={<a className="btn-secondary" href={`/api/export/irpp?year=${year}`}>Export CSV</a>}>
        {tax.lines.length === 0 ? (
          <Empty>Aucune paie validée sur {year}.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr><th>Salarié</th><th className="num">Mois</th><th className="num">Brut</th><th className="num">CNSS</th><th className="num">Imposable</th><th className="num">IRPP</th><th className="num">CSS</th><th className="num">Net</th></tr>
              </thead>
              <tbody>
                {tax.lines.map((l) => (
                  <tr key={l.matricule}>
                    <td>{l.name} <span className="font-mono text-xs text-slate-400">{l.matricule}</span></td>
                    <td className="num">{l.months}</td>
                    <td className="num">{formatTND(l.gross, false)}</td>
                    <td className="num">{formatTND(l.cnss, false)}</td>
                    <td className="num">{formatTND(l.taxable, false)}</td>
                    <td className="num">{formatTND(l.irpp, false)}</td>
                    <td className="num">{formatTND(l.css, false)}</td>
                    <td className="num font-medium">{formatTND(l.net, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
