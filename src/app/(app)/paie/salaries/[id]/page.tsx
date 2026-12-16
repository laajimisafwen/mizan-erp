import { getEmployee, payrollParamsFor } from "@/server/payroll";
import { orNotFound, pageCtx, currentYear } from "@/lib/page";
import { computePayslip } from "@/lib/tax/payroll";
import { formatTND } from "@/lib/money";
import { Card, KV, PageHeader } from "@/components/ui";
import { EmployeeForm } from "@/components/employee-form";

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const { employee: e, items } = await orNotFound(getEmployee(db, s, id));
  const params2 = await payrollParamsFor(db, s, currentYear());
  const sim = computePayslip(
    {
      baseSalary: e.baseSalary,
      weeklyHours: e.weeklyHours,
      items: items.map(({ label, amount, cnss, taxable }) => ({ label, amount, cnss, taxable })),
      family: { headOfFamily: e.headOfFamily, children: e.children, studentChildren: e.studentChildren, disabledChildren: e.disabledChildren, dependentParents: e.dependentParents },
    },
    params2,
  );
  return (
    <>
      <PageHeader title={`${e.firstName} ${e.lastName}`} subtitle={`${e.matricule} · ${e.position ?? ""}`} back={{ href: "/paie/salaries", label: "Salariés" }} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Fiche salarié" className="xl:col-span-2">
          <EmployeeForm employee={e} items={items} />
        </Card>
        <Card title={`Bulletin type ${currentYear()} (simulation)`}>
          <KV
            items={[
              ["Salaire brut", formatTND(sim.grossSalary)],
              ["CNSS salariale", `− ${formatTND(sim.cnssEmployee)}`],
              ["Revenu net imposable annuel", formatTND(sim.annualTaxableIncome)],
              ["IRPP mensuel", `− ${formatTND(sim.irppMonthly)}`],
              ["CSS mensuelle", `− ${formatTND(sim.cssMonthly)}`],
              ["Net à payer", <strong key="n">{formatTND(sim.netSalary)}</strong>],
              ["Charges patronales", formatTND(sim.employerCharges)],
              ["Coût employeur", <strong key="c">{formatTND(sim.employerCost)}</strong>],
            ]}
          />
          <p className="mt-3 text-xs text-slate-500">
            Coût horaire réel estimé : {formatTND(sim.employerCost / ((e.weeklyHours * 52) / 12))} — à comparer au coût projet saisi ({formatTND(e.costRate)}).
          </p>
        </Card>
      </div>
    </>
  );
}
