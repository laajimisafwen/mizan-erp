import Link from "next/link";
import { listAllExpenses, listProjects } from "@/server/projects";
import { listEmployees } from "@/server/payroll";
import { listExpenseCategories } from "@/server/pricing";
import { pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { ENTRY_STATUS, fmtDate } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Dépenses" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [list, projs, emps, cats] = await Promise.all([listAllExpenses(db, s), listProjects(db, s), listEmployees(db, s, true), listExpenseCategories(db, s)]);
  const open = projs.filter((p) => ["active", "draft"].includes(p.project.status));
  return (
    <>
      <PageHeader title="Dépenses" subtitle="Notes de frais et achats projet — refacturables au client, remboursables sur la paie" />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Total" value={formatTND(list.reduce((a, x) => a + x.expense.amount, 0))} />
        <Stat label="En attente d'approbation" value={list.filter((x) => x.expense.status === "submitted").length} tone="warn" />
        <Stat label="À rembourser (paie)" value={formatTND(list.filter((x) => x.expense.reimbursable && !x.expense.reimbursedPayslipId && x.expense.status === "approved").reduce((a, x) => a + x.expense.amount, 0))} />
        <Stat label="Refacturables" value={formatTND(list.filter((x) => x.expense.billable).reduce((a, x) => a + x.expense.amount * (1 + x.expense.markupPct / 100), 0))} />
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucune dépense.</Empty> : (
            <ActionForm action={projetsAction} hidden={{ op: "entries", kind: "expense" }}>
              <div className="flex gap-2 border-b border-slate-100 p-3"><SubmitButton name="action" value="submit" className="btn-secondary">Soumettre</SubmitButton><SubmitButton name="action" value="approve">Approuver</SubmitButton><SubmitButton name="action" value="reject" className="btn-danger">Rejeter</SubmitButton></div>
              <table className="data-table">
                <thead><tr><th className="w-8" /><th>Date</th><th>Projet</th><th>Description</th><th>Avancé par</th><th className="num">Montant</th><th>Statut</th></tr></thead>
                <tbody>{list.map(({ expense: e, projectCode, firstName, lastName }) => (
                  <tr key={e.id}><td>{e.status !== "approved" && !e.invoiceId && <input type="checkbox" name="ids" value={e.id} aria-label="Sélection" />}</td><td>{fmtDate(e.date)}</td><td><Link className="text-brand-700 hover:underline" href={`/projets/projets/${e.projectId}?tab=depenses`}>{projectCode}</Link></td><td>{e.description}<span className="block text-xs text-slate-500">{cats.find((c) => c.id === e.categoryId)?.name ?? ""}</span></td><td className="text-xs">{firstName ? `${firstName} ${lastName}` : "Société"}{e.reimbursable && <span className="block text-sky-700">{e.reimbursedPayslipId ? "remboursé en paie" : "↻ à rembourser"}</span>}</td><td className="num">{formatTND(e.amount, false)}</td><td><StatusBadge map={ENTRY_STATUS} value={e.status} /></td></tr>
                ))}</tbody>
              </table>
            </ActionForm>
          )}
        </Card>
        <Card title="Nouvelle dépense">
          <ActionForm action={projetsAction} hidden={{ op: "expense.log" }} resetOnSuccess className="space-y-3">
            <Field label="Projet *"><select name="projectId" required className="input">{open.map((p) => <option key={p.project.id} value={p.project.id}>{p.project.code} · {p.project.name}</option>)}</select></Field>
            <Field label="Catégorie"><select name="categoryId" className="input"><option value="">— (frais divers)</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Description *"><input name="description" required className="input" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
              <Field label="Montant HT *"><input name="amount" inputMode="decimal" required className="input" /></Field>
            </div>
            <Field label="Avancée par"><select name="employeeId" className="input"><option value="">— (payée par la société)</option>{emps.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}</select></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reimbursable" /> Rembourser sur le bulletin (synchro Paie)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked /> Refacturable au client</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="submit" defaultChecked /> Soumettre pour approbation</label>
            <SubmitButton>Enregistrer</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
