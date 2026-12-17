import { listEmployees } from "@/server/payroll";
import { leaveStatement, listLeaves } from "@/server/hr";
import { pageCtx, currentYear } from "@/lib/page";
import { today } from "@/server/core";
import { fmtDate, LEAVE_KIND, LEAVE_STATUS } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, StatusBadge } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { paieAction } from "@/app/actions/paie";

export const metadata = { title: "État de congé" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const year = Number((await searchParams).year) || currentYear();
  const { s, db } = await pageCtx();
  const [emps, leaves, statement] = await Promise.all([listEmployees(db, s, true), listLeaves(db, s), leaveStatement(db, s, year)]);
  const pending = leaves.filter((l) => l.l.status === "pending");
  return (
    <>
      <PageHeader title="État de congé" subtitle="Demandes, approbations et soldes — un congé sans solde approuvé devient une absence sur la paie (synchro)" actions={<form><input name="year" type="number" defaultValue={year} className="input w-28" aria-label="Année" /></form>} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={`À approuver (${pending.length})`} padded={false} className="xl:col-span-2">
          {pending.length === 0 ? <Empty>Aucune demande en attente.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Salarié</th><th>Type</th><th>Période</th><th className="num">Jours</th><th /></tr></thead>
              <tbody>{pending.map(({ l, firstName, lastName }) => (
                <tr key={l.id}><td>{lastName} {firstName}</td><td>{LEAVE_KIND[l.kind]}</td><td>{fmtDate(l.startDate)} → {fmtDate(l.endDate)}{l.reason && <span className="block text-xs text-slate-500">{l.reason}</span>}</td><td className="num">{l.days}</td>
                  <td className="num space-x-1 whitespace-nowrap"><ActionButton action={paieAction} fields={{ op: "leave.reject", id: l.id }} className="btn-ghost text-xs text-rose-600">Refuser</ActionButton><ActionButton action={paieAction} fields={{ op: "leave.approve", id: l.id }} className="btn-primary text-xs">Approuver</ActionButton></td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouvelle demande">
          <ActionForm action={paieAction} hidden={{ op: "leave.request" }} resetOnSuccess className="space-y-3">
            <Field label="Salarié *"><select name="employeeId" required className="input">{emps.map((e) => <option key={e.id} value={e.id}>{e.lastName} {e.firstName}</option>)}</select></Field>
            <Field label="Type"><select name="kind" className="input">{Object.entries(LEAVE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Du"><input name="startDate" type="date" required className="input" defaultValue={today()} /></Field>
              <Field label="Au"><input name="endDate" type="date" required className="input" defaultValue={today()} /></Field>
            </div>
            <Field label="Motif"><input name="reason" className="input" /></Field>
            <SubmitButton>Enregistrer la demande</SubmitButton>
          </ActionForm>
          <p className="mt-2 text-xs text-slate-500">Jours ouvrables du lundi au samedi (Code du travail).</p>
        </Card>
        <Card title={`Soldes de congé annuel ${year}`} padded={false} className="xl:col-span-2">
          {statement.length === 0 ? <Empty>Aucun salarié.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Salarié</th><th className="num">Report initial</th><th className="num">Acquis</th><th className="num">Pris</th><th className="num">Solde</th></tr></thead>
              <tbody>{statement.map((r) => (
                <tr key={r.employee.id}><td>{r.employee.lastName} {r.employee.firstName}</td><td className="num">{r.initial}</td><td className="num">{r.acquired}</td><td className="num">{r.taken}</td><td className={`num font-semibold ${r.balance < 0 ? "text-rose-700" : ""}`}>{r.balance} j</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Historique" padded={false}>
          {leaves.length === 0 ? <Empty>Aucun congé.</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">{leaves.slice(0, 15).map(({ l, firstName, lastName }) => (
              <li key={l.id} className="flex items-center justify-between gap-2 px-5 py-2"><span>{lastName} {firstName}<span className="block text-xs text-slate-500">{LEAVE_KIND[l.kind]} · {fmtDate(l.startDate)} · {l.days} j</span></span><StatusBadge map={LEAVE_STATUS} value={l.status} /></li>
            ))}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
