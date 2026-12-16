import Link from "next/link";
import { listPayrollRuns } from "@/server/payroll";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR, RUN_STATUS } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { createRunAction } from "@/app/actions/payroll";

export const metadata = { title: "Périodes de paie" };

export default async function RunsPage() {
  const { s, db } = await pageCtx();
  const runs = await listPayrollRuns(db, s);
  const now = new Date();
  return (
    <>
      <PageHeader title="Périodes de paie" subtitle="Calcul mensuel des bulletins (CNSS, IRPP, CSS)" />
      <div className="grid gap-6 xl:grid-cols-4">
        <Card padded={false} className="xl:col-span-3">
          {runs.length === 0 ? (
            <Empty>Aucune paie. Lancez la première période avec le formulaire.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr><th>Période</th><th>Statut</th><th className="num">Brut</th><th className="num">CNSS</th><th className="num">IRPP + CSS</th><th className="num">Net</th><th className="num">Coût employeur</th></tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <td><Link href={`/paie/periodes/${r.id}`} className="font-medium text-brand-700 hover:underline">{MONTHS_FR[r.month - 1]} {r.year}</Link></td>
                      <td><StatusBadge map={RUN_STATUS} value={r.status} /></td>
                      <td className="num">{formatTND(r.totalGross)}</td>
                      <td className="num">{formatTND(r.totalCnssEmployee + r.totalCnssEmployer)}</td>
                      <td className="num">{formatTND(r.totalIrpp + r.totalCss)}</td>
                      <td className="num font-medium">{formatTND(r.totalNet)}</td>
                      <td className="num">{formatTND(r.totalEmployerCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Nouvelle période">
          <ActionForm action={createRunAction} className="space-y-3">
            <Field label="Mois">
              <select name="month" className="input" defaultValue={now.getMonth() + 1}>
                {MONTHS_FR.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </Field>
            <Field label="Année">
              <input name="year" type="number" className="input" defaultValue={currentYear()} />
            </Field>
            <SubmitButton>Calculer la paie</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
