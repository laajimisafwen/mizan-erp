import Link from "next/link";
import { unbilledActuals } from "@/server/actuals";
import { listProjects } from "@/server/projects";
import { listDocuments } from "@/server/sales";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { ACTUAL_CLASS, DOC_STATUS, fmtDate } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Facturation projet" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [rows, projs, invoices] = await Promise.all([unbilledActuals(db, s), listProjects(db, s), listDocuments(db, s, "invoice")]);
  const byProject = new Map<string, typeof rows>();
  for (const r of rows) byProject.set(r.a.projectId, [...(byProject.get(r.a.projectId) ?? []), r]);
  const projectInvoices = invoices.filter((i) => i.projectId);
  return (
    <>
      <PageHeader title="Facturation projet" subtitle="Propositions de facture à partir des ventes non facturées — la facture est créée en brouillon dans l'application Facturation" />
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Stat label="Non facturé total" value={formatTND(rows.reduce((a, r) => a + r.a.amount, 0))} tone="warn" />
        <Stat label="Projets à facturer" value={byProject.size} />
        <Stat label="Factures projet" value={projectInvoices.length} />
      </div>
      <div className="space-y-6">
        {byProject.size === 0 ? <Card><Empty>Aucune vente non facturée.</Empty></Card> : [...byProject.entries()].map(([pid, list]) => {
          const p = projs.find((x) => x.project.id === pid);
          return (
            <Card key={pid} title={<Link href={`/projets/projets/${pid}?tab=facturation`} className="text-brand-700 hover:underline">{p?.project.code} · {p?.project.name}</Link>} actions={<span className="text-sm text-slate-500">{p?.customerName ?? "—"} · <strong className="text-slate-800">{formatTND(list.reduce((a, r) => a + r.a.amount, 0))}</strong></span>} padded={false}>
              <ActionForm action={projetsAction} hidden={{ op: "proposal.create", projectId: pid }}>
                <table className="data-table">
                  <thead><tr><th className="w-8" /><th>Date</th><th>Origine</th><th>Description</th><th className="num">Qté</th><th className="num">Montant HT</th></tr></thead>
                  <tbody>{list.map(({ a }) => <tr key={a.id}><td><input type="checkbox" name="ids" value={a.id} defaultChecked aria-label="Inclure" /></td><td>{fmtDate(a.date)}</td><td>{ACTUAL_CLASS[a.transactionClass]}</td><td className="text-xs">{a.description}</td><td className="num">{a.quantity}</td><td className="num">{formatTND(a.amount, false)}</td></tr>)}</tbody>
                </table>
                <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 p-3">
                  <Field label="TVA"><select name="vatRate" className="input w-28" defaultValue="19">{[19, 13, 7, 0].map((r) => <option key={r} value={r}>{r} %</option>)}</select></Field>
                  <SubmitButton>Créer la proposition de facture</SubmitButton>
                </div>
              </ActionForm>
            </Card>
          );
        })}
        <Card title="Factures de projets" padded={false}>
          {projectInvoices.length === 0 ? <Empty>Aucune facture de projet.</Empty> : (
            <table className="data-table">
              <thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Statut</th><th className="num">HT</th><th className="num">Reste dû</th></tr></thead>
              <tbody>{projectInvoices.map((i) => <tr key={i.id}><td><Link href={`/facture/document/${i.id}`} className="text-brand-700 hover:underline">{i.number ?? "Brouillon"}</Link></td><td>{fmtDate(i.issueDate)}</td><td>{i.customerName}</td><td><StatusBadge map={DOC_STATUS} value={i.status} /></td><td className="num">{formatTND(i.totalHT, false)}</td><td className="num">{i.status === "validated" ? formatTND(i.netToPay - i.paidAmount, false) : "—"}</td></tr>)}</tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
