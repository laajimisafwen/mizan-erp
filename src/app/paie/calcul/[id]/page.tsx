import Link from "next/link";
import { getPayrollRun } from "@/server/payroll";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { MONTHS_FR, RUN_STATUS, PAY_MODE } from "@/lib/labels";
import { Card, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { paieAction } from "@/app/actions/paie";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const { run, slips } = await orNotFound(getPayrollRun(db, s, id));
  const draft = run.status === "draft";
  const label = `${MONTHS_FR[run.month - 1]} ${run.year}`;
  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-3">Paie {label} <StatusBadge map={RUN_STATUS} value={run.status} /></span>}
        back={{ href: "/paie/calcul", label: "Calcul de la paie" }}
        actions={
          <>
            <Link href={`/paie/journal?run=${id}`} className="btn-secondary">Journal</Link>
            <Link href={`/paie/virements?run=${id}`} className="btn-secondary">Virements</Link>
            <Link href={`/paie/caisse?run=${id}`} className="btn-secondary">État de caisse</Link>
            {draft && (
              <>
                <ActionButton action={paieAction} fields={{ op: "run.delete", id }} className="btn-danger" confirm="Supprimer cette paie ?">Supprimer</ActionButton>
                <ActionButton action={paieAction} fields={{ op: "run.validate", id }} className="btn-primary" confirm="Valider la paie ? Les bulletins seront figés et les coûts envoyés aux projets.">Valider la paie</ActionButton>
              </>
            )}
            {run.status === "validated" && <ActionButton action={paieAction} fields={{ op: "run.paid", id }} className="btn-primary">Marquer comme payée</ActionButton>}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Salaires bruts" value={formatTND(run.totalGross)} />
        <Stat label="CNSS (sal. + pat.)" value={formatTND(run.totalCnssEmployee + run.totalCnssEmployer)} />
        <Stat label="IRPP retenu" value={formatTND(run.totalIrpp)} hint={`CSS : ${formatTND(run.totalCss)}`} />
        <Stat label="Net à payer" value={formatTND(run.totalNet)} tone="good" />
        <Stat label="Coût employeur" value={formatTND(run.totalEmployerCost)} />
      </div>
      <Card title={`Bulletins (${slips.length})`} padded={false}>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead><tr><th>Salarié</th><th className="num">Brut</th><th className="num">CNSS</th><th className="num">IRPP</th><th className="num">CSS</th><th className="num">Net</th><th>Éléments variables</th><th /></tr></thead>
            <tbody>
              {slips.map(({ slip, firstName, lastName, matricule, paymentMode }) => {
                const v = ((slip.inputs as Record<string, unknown>).variables ?? {}) as Record<string, unknown>;
                const extra = (v.extraItems as { label: string; amount: number; cnss: boolean }[] | undefined) ?? [];
                const auto = (v.autoNotes as string[] | undefined) ?? [];
                const num = (k: string) => Number(v[k] ?? 0);
                return (
                  <tr key={slip.id}>
                    <td><span className="font-medium">{lastName} {firstName}</span><div className="font-mono text-xs text-slate-500">{matricule} · {PAY_MODE[paymentMode]}</div></td>
                    <td className="num">{formatTND(slip.grossSalary, false)}</td>
                    <td className="num">{formatTND(slip.cnssEmployee, false)}</td>
                    <td className="num">{formatTND(slip.irpp, false)}</td>
                    <td className="num">{formatTND(slip.css, false)}</td>
                    <td className="num font-semibold">{formatTND(slip.netSalary, false)}</td>
                    <td className="min-w-72">
                      {auto.length > 0 && <ul className="mb-1 space-y-0.5 text-[11px] text-sky-700">{auto.map((n) => <li key={n}>↻ {n}</li>)}</ul>}
                      {draft ? (
                        <details>
                          <summary className="cursor-pointer text-xs text-brand-700">Saisir absences, heures sup., primes…</summary>
                          <ActionForm action={paieAction} hidden={{ op: "slip.update", payslipId: slip.id }} className="mt-2 grid grid-cols-2 gap-2 text-xs" inlineMessages>
                            <label>Jours d&apos;absence<input name="absenceDays" type="number" step="0.5" min="0" className="input" defaultValue={num("absenceDays")} /></label>
                            <label>Heures sup.<input name="overtimeHours" type="number" step="0.5" min="0" className="input" defaultValue={num("overtimeHours")} /></label>
                            <label>Libellé prime<input name="bonusLabel" className="input" defaultValue={extra.find((x) => x.cnss)?.label ?? "Prime exceptionnelle"} /></label>
                            <label>Prime imposable<input name="bonus" inputMode="decimal" className="input" defaultValue={extra.find((x) => x.cnss)?.amount ?? ""} /></label>
                            <label>Indemnité non imposable<input name="allowance" inputMode="decimal" className="input" defaultValue={extra.find((x) => !x.cnss)?.amount ?? ""} /></label>
                            <label>Avance sur salaire<input name="advance" inputMode="decimal" className="input" defaultValue={num("advance") || ""} /></label>
                            <label>Autres retenues<input name="otherDeductions" inputMode="decimal" className="input" defaultValue={num("otherDeductions") || ""} /></label>
                            <div className="col-span-2"><SubmitButton className="btn-secondary w-full">Recalculer</SubmitButton></div>
                          </ActionForm>
                        </details>
                      ) : (
                        <span className="text-xs text-slate-500">{[num("absenceDays") && `${num("absenceDays")} j absence`, num("overtimeHours") && `${num("overtimeHours")} h sup`, extra.length && `${extra.length} prime(s)`, num("reimbursement") && `frais ${formatTND(num("reimbursement"))}`].filter(Boolean).join(" · ") || "—"}</span>
                      )}
                    </td>
                    <td><Link href={`/imprimer/bulletin/${slip.id}`} target="_blank" className="text-xs font-medium text-brand-700 hover:underline">Bulletin</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
