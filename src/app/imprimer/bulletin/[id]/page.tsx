import { getPayslip } from "@/server/payroll";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, MONTHS_FR } from "@/lib/labels";
import type { PayItem, PayrollParams } from "@/lib/tax/payroll";
import { PrintButton } from "@/components/print-button";
import { Logo } from "@/components/logo";

export default async function PrintPayslip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const { slip, run, employee: e, org, result: r } = await orNotFound(getPayslip(db, s, id));
  const p = run.params as unknown as PayrollParams;
  const inputs = slip.inputs as { items?: PayItem[]; absenceDays?: number; overtimeHours?: number };
  const items = inputs.items ?? [];

  const rows: { label: string; base?: string; rate?: string; gain?: number; retenue?: number }[] = [
    { label: "Salaire de base", gain: r.baseSalary },
    ...(r.absenceDeduction ? [{ label: `Absences non rémunérées (${inputs.absenceDays} j)`, retenue: r.absenceDeduction }] : []),
    ...(r.overtimeAmount ? [{ label: `Heures supplémentaires (${inputs.overtimeHours} h)`, gain: r.overtimeAmount }] : []),
    ...items.map((i) => ({ label: `${i.inKind ? "Avantage en nature : " : ""}${i.label}${!i.cnss ? " (non soumis CNSS)" : ""}${!i.taxable ? " (non imposable)" : ""}`, gain: i.amount })),
  ];

  return (
    <div className="mx-auto max-w-[210mm] bg-white p-8 text-[12.5px] text-slate-800 print:p-0">
      <PrintButton />
      <header className="flex items-start justify-between border-b-2 border-brand-600 pb-3">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {org.logo ? <img src={org.logo} alt="" className="max-h-12" /> : <Logo />}
          <p className="mt-2 font-semibold">{org.name}</p>
          <p>{[org.address, org.city].filter(Boolean).join(", ")}</p>
          <p>MF : {org.taxId ?? "—"} · N° employeur CNSS : {org.cnssEmployerNumber ?? "—"}</p>
        </div>
        <div className="text-right">
          <h1 className="text-xl font-bold uppercase text-brand-700">Bulletin de paie</h1>
          <p className="text-base font-semibold">{MONTHS_FR[run.month - 1]} {run.year}</p>
        </div>
      </header>

      <section className="my-4 grid grid-cols-2 gap-4 rounded border border-slate-200 p-3">
        <div>
          <p><span className="text-slate-500">Salarié :</span> <strong>{e.lastName} {e.firstName}</strong></p>
          <p><span className="text-slate-500">Matricule :</span> {e.matricule}</p>
          <p><span className="text-slate-500">Emploi :</span> {e.position ?? "—"}</p>
          <p><span className="text-slate-500">Contrat :</span> {e.contractType} · {e.weeklyHours} h/sem.</p>
        </div>
        <div>
          <p><span className="text-slate-500">CIN :</span> {e.cin ?? "—"}</p>
          <p><span className="text-slate-500">N° CNSS :</span> {e.cnssNumber ?? "—"}</p>
          <p><span className="text-slate-500">Embauche :</span> {fmtDate(e.hireDate)}</p>
          <p><span className="text-slate-500">Situation :</span> {e.headOfFamily ? "Chef de famille" : "—"} · {e.children} enfant(s)</p>
        </div>
      </section>

      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-brand-600 text-white">
            <th className="p-1.5 text-left">Rubrique</th>
            <th className="p-1.5 text-right">Base</th>
            <th className="p-1.5 text-right">Taux</th>
            <th className="p-1.5 text-right">Gains</th>
            <th className="p-1.5 text-right">Retenues</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <Line key={i} {...row} />
          ))}
          <tr className="border-y-2 border-slate-300 font-semibold">
            <td className="p-1.5">Salaire brut</td><td /><td /><td className="p-1.5 text-right tabular-nums">{formatTND(r.grossSalary, false)}</td><td />
          </tr>
          <Line label="Cotisation CNSS (part salariale)" base={formatTND(r.cnssBase, false)} rate={`${p.cnssEmployeeRate} %`} retenue={r.cnssEmployee} />
          <Line label="Salaire imposable mensuel" base={formatTND(r.taxableMonthly, false)} />
          <Line label="IRPP (retenue à la source)" base={formatTND(r.annualTaxableIncome, false) + " /an"} rate="barème" retenue={r.irppMonthly} />
          <Line label="Contribution sociale de solidarité" rate={`${p.cssRate} %`} retenue={r.cssMonthly} />
          {r.advance > 0 && <Line label="Avance sur salaire" retenue={r.advance} />}
          {r.otherDeductions > 0 && <Line label="Autres retenues" retenue={r.otherDeductions} />}
          {(r.inKindTotal ?? 0) > 0 && <Line label="Avantages en nature (non versés en net)" retenue={r.inKindTotal} />}
          <tr className="border-t-2 border-slate-300 font-semibold">
            <td className="p-1.5">Totaux</td><td /><td />
            <td className="p-1.5 text-right tabular-nums">{formatTND(r.grossSalary, false)}</td>
            <td className="p-1.5 text-right tabular-nums">{formatTND(r.totalDeductions + (r.inKindTotal ?? 0), false)}</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-4 flex items-center justify-between rounded bg-brand-50 p-3">
        <span className="text-base font-semibold">Net à payer</span>
        <span className="text-xl font-bold tabular-nums text-brand-800">{formatTND(r.netSalary)}</span>
      </div>
      {e.bankRib && <p className="mt-1 text-xs text-slate-500">Virement sur RIB {e.bankRib}</p>}

      <section className="mt-5 grid grid-cols-2 gap-4 text-xs">
        <div className="rounded border border-slate-200 p-2">
          <p className="mb-1 font-semibold">Détail du calcul IRPP (annualisé)</p>
          <p className="flex justify-between"><span>Revenu imposable brut annuel</span><span>{formatTND(r.annualTaxableGross, false)}</span></p>
          <p className="flex justify-between"><span>Frais professionnels (10 %, plaf. 2 000)</span><span>− {formatTND(r.professionalExpenses, false)}</span></p>
          <p className="flex justify-between"><span>Déductions familiales</span><span>− {formatTND(r.familyDeductions, false)}</span></p>
          <p className="flex justify-between font-semibold"><span>Revenu net imposable</span><span>{formatTND(r.annualTaxableIncome, false)}</span></p>
          <p className="flex justify-between"><span>IRPP annuel / CSS annuelle</span><span>{formatTND(r.irppAnnual, false)} / {formatTND(r.cssAnnual, false)}</span></p>
        </div>
        <div className="rounded border border-slate-200 p-2">
          <p className="mb-1 font-semibold">Charges patronales</p>
          <p className="flex justify-between"><span>CNSS patronale ({p.cnssEmployerRate} %)</span><span>{formatTND(r.cnssEmployer, false)}</span></p>
          <p className="flex justify-between"><span>Accident du travail ({p.workAccidentRate} %)</span><span>{formatTND(r.workAccident, false)}</span></p>
          <p className="flex justify-between"><span>TFP ({p.tfpRate} %)</span><span>{formatTND(r.tfp, false)}</span></p>
          <p className="flex justify-between"><span>FOPROLOS ({p.foprolosRate} %)</span><span>{formatTND(r.foprolos, false)}</span></p>
          <p className="flex justify-between font-semibold"><span>Coût total employeur</span><span>{formatTND(r.employerCost, false)}</span></p>
        </div>
      </section>
      <p className="mt-6 text-[10px] text-slate-400">
        Dans votre intérêt et pour vous aider à faire valoir vos droits, conservez ce bulletin sans limitation de durée. Généré par Mizan ERP.
      </p>
    </div>
  );
}

function Line({ label, base, rate, gain, retenue }: { label: string; base?: string; rate?: string; gain?: number; retenue?: number }) {
  return (
    <tr className="border-b border-slate-100">
      <td className="p-1.5">{label}</td>
      <td className="p-1.5 text-right tabular-nums">{base ?? ""}</td>
      <td className="p-1.5 text-right">{rate ?? ""}</td>
      <td className="p-1.5 text-right tabular-nums">{gain !== undefined ? formatTND(gain, false) : ""}</td>
      <td className="p-1.5 text-right tabular-nums">{retenue !== undefined ? formatTND(retenue, false) : ""}</td>
    </tr>
  );
}
