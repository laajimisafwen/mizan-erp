import { payrollParamsFor } from "@/server/payroll";
import { getOrganization } from "@/server/accounts";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { paieAction } from "@/app/actions/paie";

export const metadata = { title: "Paramètres de paie" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const year = currentYear();
  const [p, org] = await Promise.all([payrollParamsFor(db, s, year), getOrganization(db, s)]);
  const leave = Number(org.payrollSettings?.leaveDaysPerMonth ?? 1);
  const rate = (name: keyof typeof p, label: string, hint?: string) => (
    <Field label={label} hint={hint}><input name={name} inputMode="decimal" className="input" defaultValue={String(p[name])} /></Field>
  );
  return (
    <>
      <PageHeader title="Paramètres de paie" subtitle={`Taux légaux ${year} — modifiables pour suivre les lois de finances`} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Cotisations et taxes" className="xl:col-span-2">
          <ActionForm action={paieAction} hidden={{ op: "params.save" }} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              {rate("cnssEmployeeRate", "CNSS salariale (%)", "9,68 % depuis 2025")}
              {rate("cnssEmployerRate", "CNSS patronale (%)", "17,07 % depuis 2025")}
              {rate("workAccidentRate", "Accident du travail (%)", "0,4 % à 4 % selon le secteur")}
              {rate("tfpRate", "TFP (%)", "1 % industrie, 2 % autres")}
              {rate("foprolosRate", "FOPROLOS (%)")}
              {rate("cssRate", "CSS (%)", "0,5 % en 2025-2026, 1 % dès 2027")}
              <Field label="Congé acquis par mois (jours)" hint="Code du travail art. 113 : 1 jour/mois"><input name="leaveDaysPerMonth" inputMode="decimal" className="input" defaultValue={leave} /></Field>
            </div>
            {s.role === "admin" || s.role === "hr" ? <SubmitButton>Enregistrer</SubmitButton> : null}
          </ActionForm>
        </Card>
        <Card title="Barème IRPP (LF 2025)" padded={false}>
          <table className="data-table">
            <thead><tr><th>Tranche annuelle</th><th className="num">Taux</th></tr></thead>
            <tbody>{p.brackets.map((b, i) => (
              <tr key={i}><td>{formatTND(i === 0 ? 0 : p.brackets[i - 1].upTo ?? 0, false)} → {b.upTo === null ? "∞" : formatTND(b.upTo, false)}</td><td className="num">{b.rate} %</td></tr>
            ))}</tbody>
          </table>
          <div className="space-y-1 p-4 text-xs text-slate-500">
            <p>Frais professionnels : {p.professionalExpensesRate} % plafonnés à {formatTND(p.professionalExpensesCap)}/an</p>
            <p>Chef de famille {formatTND(p.headOfFamilyDeduction)} · enfant {formatTND(p.childDeduction)} (max {p.maxChildren}) · étudiant {formatTND(p.studentChildDeduction)} · handicapé {formatTND(p.disabledChildDeduction)}</p>
            <p>CSS exonérée si revenu net imposable ≤ {formatTND(p.cssExemptionThreshold)}</p>
          </div>
        </Card>
      </div>
    </>
  );
}
