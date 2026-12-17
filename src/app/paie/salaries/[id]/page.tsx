import Link from "next/link";
import { getEmployee, listPayrollRuns } from "@/server/payroll";
import { leaveBalance, listLeaves, listRubrics } from "@/server/hr";
import { getPayrollRun, payrollParamsFor } from "@/server/payroll";
import { computePayslip } from "@/lib/tax/payroll";
import { orNotFound, pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, LEAVE_KIND, LEAVE_STATUS, MONTHS_FR } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { EmployeeForm } from "@/components/employee-form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const { employee: e, items } = await orNotFound(getEmployee(db, s, id));
  const year = currentYear();
  const [bal, leaves, rubrics, runs] = await Promise.all([leaveBalance(db, s, id, year), listLeaves(db, s), listRubrics(db, s), listPayrollRuns(db, s)]);
  const sim = computePayslip(
    {
      baseSalary: e.baseSalary,
      weeklyHours: e.weeklyHours,
      items: items.map((i) => ({ label: i.label, amount: i.amount, cnss: i.cnss, taxable: i.taxable, inKind: i.inKind })),
      family: { headOfFamily: e.headOfFamily, children: e.children, studentChildren: e.studentChildren, disabledChildren: e.disabledChildren, dependentParents: e.dependentParents },
    },
    await payrollParamsFor(db, s, year),
  );
  const mine = leaves.filter((l) => l.l.employeeId === id).slice(0, 8);
  const slips = [];
  for (const r of runs.slice(0, 12)) {
    const { slips: ss } = await getPayrollRun(db, s, r.id);
    const sl = ss.find((x) => x.slip.employeeId === id);
    if (sl) slips.push({ run: r, slip: sl.slip });
  }
  return (
    <>
      <PageHeader title={`${e.lastName} ${e.firstName}`} subtitle={`${e.matricule} · ${e.position ?? "—"} · ${e.contractType}`} back={{ href: "/paie/salaries", label: "Salariés" }} actions={<Link href={`/paie/certificats?employee=${id}`} className="btn-secondary">Certificat de retenue</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Salaire de base" value={formatTND(e.baseSalary)} />
        <Stat label="Net mensuel estimé" value={formatTND(sim.netSalary)} hint={`brut ${formatTND(sim.grossSalary)} · coût ${formatTND(sim.employerCost)}`} />
        <Stat label="Dernier net" value={slips[0] ? formatTND(slips[0].slip.netSalary) : "—"} />
        <Stat label={`Congés acquis ${year}`} value={`${bal.acquired} j`} hint={`initial ${bal.initial} j`} />
        <Stat label="Congés pris" value={`${bal.taken} j`} />
        <Stat label="Solde de congé" value={`${bal.balance} j`} tone={bal.balance < 0 ? "bad" : "good"} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Fiche salarié" className="xl:col-span-2"><EmployeeForm employee={e} items={items} rubrics={rubrics} /></Card>
        <div className="space-y-6">
          <Card title="Bulletins" padded={false}>
            {slips.length === 0 ? <Empty>Aucun bulletin.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">{slips.map(({ run, slip }) => (
                <li key={slip.id} className="flex justify-between px-5 py-2"><Link href={`/imprimer/bulletin/${slip.id}`} target="_blank" className="text-brand-700 hover:underline">{MONTHS_FR[run.month - 1]} {run.year}</Link><span className="tabular-nums">{formatTND(slip.netSalary)}</span></li>
              ))}</ul>
            )}
          </Card>
          <Card title="Congés" padded={false} actions={<Link href="/paie/conges" className="text-xs text-brand-700">Gérer</Link>}>
            {mine.length === 0 ? <Empty>Aucun congé.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">{mine.map(({ l }) => (
                <li key={l.id} className="flex items-center justify-between px-5 py-2"><span>{LEAVE_KIND[l.kind]}<span className="block text-xs text-slate-500">{fmtDate(l.startDate)} → {fmtDate(l.endDate)} · {l.days} j</span></span><StatusBadge map={LEAVE_STATUS} value={l.status} /></li>
              ))}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
