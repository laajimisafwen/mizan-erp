import Link from "next/link";
import { getCustomer } from "@/server/catalog";
import { listDocuments } from "@/server/sales";
import { listProjects } from "@/server/projects";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { DOC_STATUS, fmtDate, PROJECT_STATUS, TYPE_LABEL } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { CustomerForm } from "@/components/customer-form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const c = await orNotFound(getCustomer(db, s, id));
  const docs = [...(await listDocuments(db, s, "invoice")), ...(await listDocuments(db, s, "fee_note")), ...(await listDocuments(db, s, "quote"))].filter((d) => d.customerId === id);
  const invoices = docs.filter((d) => d.status === "validated");
  const projects = (await listProjects(db, s)).filter((p) => p.project.customerId === id);
  const revenue = invoices.reduce((a, i) => a + i.totalHT, 0);
  const balance = invoices.reduce((a, i) => a + Math.max(0, i.netToPay - i.paidAmount), 0);
  return (
    <>
      <PageHeader title={c.name} subtitle={c.code} back={{ href: "/facture/clients", label: "Clients" }} actions={<Link href={`/facture/factures/nouveau?customerId=${c.id}`} className="btn-primary">Nouvelle facture</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="CA facturé HT" value={formatTND(revenue)} />
        <Stat label="Solde dû" value={formatTND(balance)} tone={balance > 0 ? "warn" : "good"} />
        <Stat label="Documents" value={docs.length} />
        <Stat label="Projets (synchro)" value={projects.length} />
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Fiche client" className="xl:col-span-2"><CustomerForm customer={c} /></Card>
        <div className="space-y-6 xl:col-span-3">
          <Card title="Documents" padded={false}>
            {docs.length === 0 ? <Empty>Aucun document.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Document</th><th>Date</th><th>Statut</th><th className="num">TTC</th><th className="num">Reste</th></tr></thead>
                <tbody>{docs.map((i) => (
                  <tr key={i.id}><td><Link className="text-brand-700 hover:underline" href={`/facture/document/${i.id}`}>{i.number ?? "Brouillon"}</Link></td><td>{fmtDate(i.issueDate)}</td><td><StatusBadge map={DOC_STATUS} value={i.status} /></td><td className="num">{formatTND(i.totalTTC)}</td><td className="num">{i.status === "validated" ? formatTND(Math.max(0, i.netToPay - i.paidAmount)) : "—"}</td></tr>
                ))}</tbody>
              </table>
            )}
          </Card>
          <Card title="Projets de ce client (application Projets)" padded={false}>
            {projects.length === 0 ? <Empty>Aucun projet.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">{projects.map(({ project: p }) => (
                <li key={p.id} className="flex justify-between px-5 py-2"><Link className="text-brand-700 hover:underline" href={`/projets/projets/${p.id}`}>{p.code} — {p.name}</Link><StatusBadge map={PROJECT_STATUS} value={p.status} /></li>
              ))}</ul>
            )}
          </Card>
        </div>
      </div>
      <p className="mt-4 text-xs text-slate-400">{TYPE_LABEL.invoice}s, notes d&apos;honoraires et devis.</p>
    </>
  );
}
