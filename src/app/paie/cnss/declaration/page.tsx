import { cnssQuarterlyDeclaration, payrollParamsFor } from "@/server/payroll";
import { getOrganization } from "@/server/accounts";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND, round3 } from "@/lib/money";
import { Card, KV, PageHeader } from "@/components/ui";
import { QuarterPicker, currentQuarter } from "@/components/quarter-picker";

export const metadata = { title: "Déclaration CNSS" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string; q?: string }> }) {
  const sp = await searchParams;
  const year = Number(sp.year) || currentYear();
  const q = Number(sp.q) || currentQuarter();
  const { s, db } = await pageCtx();
  const [d, org, p] = await Promise.all([cnssQuarterlyDeclaration(db, s, year, q), getOrganization(db, s), payrollParamsFor(db, s, year)]);
  const at = round3((d.totals.base * p.workAccidentRate) / 100);
  const due = round3(d.totals.employee + d.totals.employer + at);
  const deadline = `15/${String(q * 3 + 1 > 12 ? 1 : q * 3 + 1).padStart(2, "0")}/${q === 4 ? year + 1 : year}`;
  return (
    <>
      <PageHeader title="Déclaration CNSS" subtitle="Bordereau trimestriel de déclaration des salaires et de paiement des cotisations" actions={<QuarterPicker year={year} quarter={q} />} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Employeur"><KV items={[["Raison sociale", org.name], ["N° employeur", org.cnssEmployerNumber ?? "—"], ["Matricule fiscal", org.taxId ?? "—"], ["Période", `T${q} ${year}`], ["Date limite de dépôt", deadline]]} /></Card>
        <Card title="Montants à payer">
          <KV items={[
            ["Nombre d'assurés", String(d.lines.length)],
            ["Masse salariale déclarée", formatTND(d.totals.base)],
            [`Part salariale (${p.cnssEmployeeRate} %)`, formatTND(d.totals.employee)],
            [`Part patronale (${p.cnssEmployerRate} %)`, formatTND(d.totals.employer)],
            [`Accident du travail (${p.workAccidentRate} %)`, formatTND(at)],
            ["Total à payer", <strong key="t">{formatTND(due)}</strong>],
          ]} />
          <a href={`/paie/cnss/fichier?year=${year}&q=${q}`} className="btn-primary mt-4 inline-flex">Générer le fichier de télédéclaration</a>
        </Card>
      </div>
    </>
  );
}
