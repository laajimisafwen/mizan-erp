import Link from "next/link";
import { getCustomer } from "@/server/catalog";
import { listDocuments } from "@/server/sales";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { DOC_STATUS, fmtDate } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { CustomerForm } from "@/components/customer-form";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const c = await orNotFound(getCustomer(db, s, id));
  const invoices = (await listDocuments(db, s, "invoice")).filter((d) => d.customerId === id);
  const validated = invoices.filter((i) => i.status === "validated");
  const revenue = validated.reduce((a, i) => a + i.totalHT, 0);
  const balance = validated.reduce((a, i) => a + Math.max(0, i.netToPay - i.paidAmount), 0);
  return (
    <>
      <PageHeader
        title={c.name}
        subtitle={c.code}
        back={{ href: "/ventes/clients", label: "Clients" }}
        actions={<Link href={`/ventes/factures/nouveau?customerId=${c.id}`} className="btn-primary">Nouvelle facture</Link>}
      />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3">
        <Stat label="CA facturé HT" value={formatTND(revenue)} />
        <Stat label="Solde dû" value={formatTND(balance)} tone={balance > 0 ? "warn" : "good"} />
        <Stat label="Factures" value={invoices.length} />
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Fiche client" className="xl:col-span-2">
          <CustomerForm customer={c} />
        </Card>
        <Card title="Factures" padded={false} className="xl:col-span-3">
          {invoices.length === 0 ? (
            <Empty>Aucune facture.</Empty>
          ) : (
            <table className="data-table">
              <thead>
                <tr><th>N°</th><th>Date</th><th>Statut</th><th className="num">TTC</th><th className="num">Reste</th></tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td><Link className="text-brand-700 hover:underline" href={`/ventes/document/${i.id}`}>{i.number ?? "Brouillon"}</Link></td>
                    <td>{fmtDate(i.issueDate)}</td>
                    <td><StatusBadge map={DOC_STATUS} value={i.status} /></td>
                    <td className="num">{formatTND(i.totalTTC)}</td>
                    <td className="num">{i.status === "validated" ? formatTND(Math.max(0, i.netToPay - i.paidAmount)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
