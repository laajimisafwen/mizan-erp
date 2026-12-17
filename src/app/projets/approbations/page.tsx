import { pendingApprovals } from "@/server/projects";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Approbations" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const { times, expenses } = await pendingApprovals(db, s);
  const bar = (
    <div className="flex gap-2 border-b border-slate-100 p-3">
      <SubmitButton name="action" value="approve">Approuver la sélection</SubmitButton>
      <SubmitButton name="action" value="reject" className="btn-danger">Rejeter</SubmitButton>
    </div>
  );
  return (
    <>
      <PageHeader title="Approbations" subtitle="Approuver comptabilise les réels (coût + vente non facturée) et alimente la paie (heures sup., remboursements)" />
      <div className="space-y-6">
        <Card title={`Temps soumis (${times.length})`} padded={false}>
          {times.length === 0 ? <Empty>Aucune saisie en attente.</Empty> : (
            <ActionForm action={projetsAction} hidden={{ op: "entries", kind: "time" }}>
              {bar}
              <table className="data-table">
                <thead><tr><th className="w-8" /><th>Date</th><th>Ressource</th><th>Projet</th><th>Description</th><th className="num">Heures</th><th className="num">Vente</th></tr></thead>
                <tbody>{times.map(({ entry: t, firstName, lastName, projectCode, projectName }) => (
                  <tr key={t.id}><td><input type="checkbox" name="ids" value={t.id} defaultChecked aria-label="Sélection" /></td><td>{fmtDate(t.date)}</td><td>{firstName} {lastName}</td><td>{projectCode} · {projectName}</td><td className="text-xs">{t.description ?? "—"}</td><td className="num">{t.hours}</td><td className="num">{t.billable ? formatTND(t.hours * t.billRate, false) : <Badge>non fact.</Badge>}</td></tr>
                ))}</tbody>
              </table>
            </ActionForm>
          )}
        </Card>
        <Card title={`Dépenses soumises (${expenses.length})`} padded={false}>
          {expenses.length === 0 ? <Empty>Aucune dépense en attente.</Empty> : (
            <ActionForm action={projetsAction} hidden={{ op: "entries", kind: "expense" }}>
              {bar}
              <table className="data-table">
                <thead><tr><th className="w-8" /><th>Date</th><th>Projet</th><th>Description</th><th className="num">Montant</th><th>Remboursable</th></tr></thead>
                <tbody>{expenses.map(({ expense: e, projectCode }) => (
                  <tr key={e.id}><td><input type="checkbox" name="ids" value={e.id} defaultChecked aria-label="Sélection" /></td><td>{fmtDate(e.date)}</td><td>{projectCode}</td><td>{e.description}</td><td className="num">{formatTND(e.amount, false)}</td><td>{e.reimbursable ? <Badge tone="blue">Paie</Badge> : "—"}</td></tr>
                ))}</tbody>
              </table>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
