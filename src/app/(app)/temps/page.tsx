import Link from "next/link";
import { listTimeEntries, pendingApprovals } from "@/server/projects";
import { pageCtx } from "@/lib/page";
import { addDays, today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { BUDGET_CATEGORY, ENTRY_STATUS, fmtDate } from "@/lib/labels";
import { Card, Empty, PageHeader, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { entriesAction } from "@/app/actions/projects";

export const metadata = { title: "Temps & approbations" };

export default async function TimePage() {
  const { s, db } = await pageCtx();
  const pending = await pendingApprovals(db, s);
  const recent = await listTimeEntries(db, s, addDays(today(), -30), today());
  const totalHours = recent.reduce((a, r) => a + r.entry.hours, 0);
  return (
    <>
      <PageHeader title="Temps & approbations" subtitle="Workflow : brouillon → soumis → approuvé / rejeté" />
      <Card title={`Temps à approuver (${pending.times.length})`} padded={false} className="mb-6">
        {pending.times.length === 0 ? <Empty>Rien à approuver.</Empty> : (
          <ActionForm action={entriesAction} hidden={{ kind: "time" }}>
            <div className="flex gap-2 border-b border-slate-100 p-3">
              <SubmitButton name="op" value="approve">Approuver la sélection</SubmitButton>
              <SubmitButton name="op" value="reject" className="btn-danger">Rejeter</SubmitButton>
            </div>
            <table className="data-table">
              <thead><tr><th /><th>Date</th><th>Collaborateur</th><th>Projet</th><th>Description</th><th className="num">Heures</th></tr></thead>
              <tbody>
                {pending.times.map(({ entry: t, firstName, lastName, projectCode, projectName }) => (
                  <tr key={t.id}>
                    <td><input type="checkbox" name="ids" value={t.id} defaultChecked aria-label="Sélection" /></td>
                    <td>{fmtDate(t.date)}</td>
                    <td>{firstName} {lastName}</td>
                    <td><Link className="text-brand-700 hover:underline" href={`/projets/${t.projectId}?tab=temps`}>{projectCode}</Link> <span className="text-xs text-slate-500">{projectName}</span></td>
                    <td className="text-xs">{t.description ?? "—"}</td>
                    <td className="num">{t.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ActionForm>
        )}
      </Card>
      <Card title={`Dépenses à approuver (${pending.expenses.length})`} padded={false} className="mb-6">
        {pending.expenses.length === 0 ? <Empty>Rien à approuver.</Empty> : (
          <ActionForm action={entriesAction} hidden={{ kind: "expense" }}>
            <div className="flex gap-2 border-b border-slate-100 p-3">
              <SubmitButton name="op" value="approve">Approuver la sélection</SubmitButton>
              <SubmitButton name="op" value="reject" className="btn-danger">Rejeter</SubmitButton>
            </div>
            <table className="data-table">
              <thead><tr><th /><th>Date</th><th>Projet</th><th>Catégorie</th><th>Description</th><th className="num">Montant</th></tr></thead>
              <tbody>
                {pending.expenses.map(({ expense: e, projectCode }) => (
                  <tr key={e.id}>
                    <td><input type="checkbox" name="ids" value={e.id} defaultChecked aria-label="Sélection" /></td>
                    <td>{fmtDate(e.date)}</td>
                    <td>{projectCode}</td>
                    <td>{BUDGET_CATEGORY[e.category]}</td>
                    <td className="text-xs">{e.description}</td>
                    <td className="num">{formatTND(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ActionForm>
        )}
      </Card>
      <Card title={`Temps des 30 derniers jours — ${totalHours} h`} padded={false}>
        {recent.length === 0 ? <Empty>Aucune saisie récente. La saisie se fait depuis l&apos;onglet « Temps » d&apos;un projet.</Empty> : (
          <table className="data-table">
            <thead><tr><th>Date</th><th>Collaborateur</th><th>Projet</th><th className="num">Heures</th><th>Statut</th></tr></thead>
            <tbody>
              {recent.map(({ entry: t, firstName, lastName, projectCode }) => (
                <tr key={t.id}>
                  <td>{fmtDate(t.date)}</td><td>{firstName} {lastName}</td><td>{projectCode}</td><td className="num">{t.hours}</td>
                  <td><StatusBadge map={ENTRY_STATUS} value={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
