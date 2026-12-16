import Link from "next/link";
import { notFound } from "next/navigation";
import { listDocuments } from "@/server/sales";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { DOC_STATUS, fmtDate, KIND_TO_TYPE, PAY_STATUS } from "@/lib/labels";
import { paymentStatus } from "@/lib/tax/invoice";
import { Empty, PageHeader, Card, StatusBadge, Tabs } from "@/components/ui";

const TITLES = { devis: "Devis", factures: "Factures", avoirs: "Avoirs" } as const;
const STATUSES = {
  devis: ["draft", "sent", "accepted", "rejected"],
  factures: ["draft", "validated"],
  avoirs: ["draft", "validated"],
} as const;

export default async function DocumentsPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ status?: string }> }) {
  const { kind } = await params;
  if (!(kind in KIND_TO_TYPE)) notFound();
  const k = kind as keyof typeof KIND_TO_TYPE;
  const { status } = await searchParams;
  const { s, db } = await pageCtx();
  const all = await listDocuments(db, s, KIND_TO_TYPE[k]);
  const rows = status ? all.filter((d) => d.status === status) : all;
  const totalTTC = rows.reduce((a, d) => a + d.totalTTC, 0);

  return (
    <>
      <PageHeader
        title={TITLES[k]}
        subtitle={`${rows.length} document(s) · ${formatTND(totalTTC)} TTC`}
        actions={
          k !== "avoirs" ? (
            <Link href={`/ventes/${k}/nouveau`} className="btn-primary">
              + {k === "devis" ? "Nouveau devis" : "Nouvelle facture"}
            </Link>
          ) : (
            <span className="text-xs text-slate-500">Un avoir se crée depuis une facture validée</span>
          )
        }
      />
      <Tabs
        active={status ?? "all"}
        items={[
          { key: "all", label: "Tous", href: `/ventes/${k}`, count: all.length },
          ...STATUSES[k].map((st) => ({
            key: st,
            label: DOC_STATUS[st].label,
            href: `/ventes/${k}?status=${st}`,
            count: all.filter((d) => d.status === st).length,
          })),
        ]}
      />
      <Card padded={false}>
        {rows.length === 0 ? (
          <Empty>Aucun document.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Numéro</th>
                  <th>Client</th>
                  <th>Date</th>
                  {k === "factures" && <th>Échéance</th>}
                  <th>Statut</th>
                  <th className="num">Total HT</th>
                  <th className="num">Total TTC</th>
                  {k === "factures" && <th>Paiement</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <Link href={`/ventes/document/${d.id}`} className="font-medium text-brand-700 hover:underline">
                        {d.number ?? "Brouillon"}
                      </Link>
                    </td>
                    <td>{d.customerName}</td>
                    <td>{fmtDate(d.issueDate)}</td>
                    {k === "factures" && <td>{fmtDate(d.dueDate)}</td>}
                    <td>
                      <StatusBadge map={DOC_STATUS} value={d.status} />
                    </td>
                    <td className="num">{formatTND(d.totalHT)}</td>
                    <td className="num font-medium">{formatTND(d.totalTTC)}</td>
                    {k === "factures" && (
                      <td>{d.status === "validated" ? <StatusBadge map={PAY_STATUS} value={paymentStatus(d.netToPay, d.paidAmount)} /> : "—"}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
