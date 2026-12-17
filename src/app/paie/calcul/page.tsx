import Link from "next/link";
import { listPayrollRuns } from "@/server/payroll";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR, RUN_STATUS } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { paieAction } from "@/app/actions/paie";

export const metadata = { title: "Calcul de la paie" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const runs = await listPayrollRuns(db, s);
  const now = new Date();
  return (
    <>
      <PageHeader title="Calcul de la paie" subtitle="Un bulletin par salarié actif, pré-rempli par la synchronisation (congés sans solde, heures sup., notes de frais)" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {runs.length === 0 ? <Empty>Aucune paie calculée.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Période</th><th>Statut</th><th className="num">Brut</th><th className="num">IRPP + CSS</th><th className="num">Net</th><th className="num">Coût employeur</th></tr></thead>
              <tbody>{runs.map((r) => (
                <tr key={r.id}><td><Link href={`/paie/calcul/${r.id}`} className="font-medium text-brand-700 hover:underline">{MONTHS_FR[r.month - 1]} {r.year}</Link></td><td><StatusBadge map={RUN_STATUS} value={r.status} /></td><td className="num">{formatTND(r.totalGross, false)}</td><td className="num">{formatTND(r.totalIrpp + r.totalCss, false)}</td><td className="num font-medium">{formatTND(r.totalNet, false)}</td><td className="num">{formatTND(r.totalEmployerCost, false)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouvelle paie">
          <ActionForm action={paieAction} hidden={{ op: "run.create" }} className="space-y-3" testId="new-run-form">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mois"><select name="month" className="input" defaultValue={now.getMonth() + 1}>{MONTHS_FR.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Field>
              <Field label="Année"><input name="year" type="number" className="input" defaultValue={now.getFullYear()} /></Field>
            </div>
            <SubmitButton>Calculer la paie</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
