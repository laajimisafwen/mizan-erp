import Link from "next/link";
import { annualEmployeeData } from "@/server/payroll-reports";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { Card, Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Certificats de retenue" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string; employee?: string }> }) {
  const sp = await searchParams;
  const year = Number(sp.year) || currentYear();
  const { s, db } = await pageCtx();
  const data = (await annualEmployeeData(db, s, year)).filter((d) => !sp.employee || d.employee.id === sp.employee);
  return (
    <>
      <PageHeader title="Certificats de retenue d'impôt" subtitle={`Retenues IRPP et CSS opérées sur les salaires ${year} (à remettre à chaque salarié)`} actions={<form><input name="year" type="number" defaultValue={year} className="input w-28" aria-label="Année" /></form>} />
      <Card padded={false}>
        {data.length === 0 ? <Empty>Aucune paie validée sur {year}.</Empty> : (
          <table className="data-table">
            <thead><tr><th>Salarié</th><th>Période</th><th className="num">Brut</th><th className="num">Avantages</th><th className="num">Imposable</th><th className="num">IRPP</th><th className="num">CSS</th><th className="num">Net</th><th /></tr></thead>
            <tbody>{data.map((d) => (
              <tr key={d.employee.id}><td>{d.employee.lastName} {d.employee.firstName}<div className="text-xs text-slate-500">CIN {d.employee.cin ?? "—"}</div></td><td className="text-xs">{d.months} mois</td><td className="num">{formatTND(d.gross, false)}</td><td className="num">{formatTND(d.inKind, false)}</td><td className="num">{formatTND(d.taxable, false)}</td><td className="num">{formatTND(d.irpp, false)}</td><td className="num">{formatTND(d.css, false)}</td><td className="num">{formatTND(d.net, false)}</td>
                <td><Link href={`/imprimer/certificat-paie/${d.employee.id}?year=${year}`} target="_blank" className="text-xs font-medium text-brand-700 hover:underline">Imprimer</Link></td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
