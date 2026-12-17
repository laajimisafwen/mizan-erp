import Link from "next/link";
import { listPayments, overdueInvoices } from "@/server/sales";
import { pageCtx, currentYear } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { fmtDate, PAYMENT_METHOD, TYPE_LABEL } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "Règlements" };

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const from = sp.from || `${currentYear()}-01-01`;
  const to = sp.to || `${currentYear()}-12-31`;
  const { s, db } = await pageCtx();
  const asOf = today();
  const [pays, overdue] = await Promise.all([listPayments(db, s, from, to), overdueInvoices(db, s, asOf)]);
  const byMethod = Object.keys(PAYMENT_METHOD).map((m) => ({ m, total: pays.filter((p) => p.payment.method === m).reduce((a, p) => a + p.payment.amount, 0) }));
  const pending = pays.filter((p) => p.payment.dueDate && p.payment.dueDate >= asOf);
  return (
    <>
      <PageHeader title="Règlements" subtitle="Encaissements clients, chèques et traites à échéance" actions={<form className="flex gap-2"><input type="date" name="from" defaultValue={from} className="input" /><input type="date" name="to" defaultValue={to} className="input" /><button className="btn-secondary">Filtrer</button></form>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Total encaissé" value={formatTND(pays.reduce((a, p) => a + p.payment.amount, 0))} tone="good" />
        {byMethod.map((b) => <Stat key={b.m} label={PAYMENT_METHOD[b.m]} value={formatTND(b.total)} />)}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={`${pays.length} règlement(s)`} padded={false} className="xl:col-span-2">
          {pays.length === 0 ? <Empty>Aucun règlement sur la période.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Date</th><th>Document</th><th>Client</th><th>Mode</th><th>Banque / réf.</th><th>Échéance</th><th className="num">Montant</th></tr></thead>
              <tbody>{pays.map(({ payment: p, number, type, customerName, documentId }) => (
                <tr key={p.id}><td>{fmtDate(p.date)}</td><td><Link className="text-brand-700 hover:underline" href={`/facture/document/${documentId}`}>{TYPE_LABEL[type]} {number}</Link></td><td>{customerName}</td><td>{PAYMENT_METHOD[p.method]}</td><td className="text-xs">{[p.bank, p.reference].filter(Boolean).join(" · ") || "—"}</td><td>{fmtDate(p.dueDate)}</td><td className="num font-medium">{formatTND(p.amount, false)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="Factures en retard" padded={false}>
            {overdue.length === 0 ? <Empty>Aucune facture en retard.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">{overdue.map((o) => (
                <li key={o.id} className="flex justify-between gap-2 px-5 py-2"><span><Link className="text-brand-700 hover:underline" href={`/facture/document/${o.id}`}>{o.number}</Link><span className="block text-xs text-slate-500">{o.customerName} · échue le {fmtDate(o.dueDate)}</span></span><span className="font-medium text-rose-700">{formatTND(o.netToPay - o.paidAmount)}</span></li>
              ))}</ul>
            )}
          </Card>
          <Card title="Chèques / traites à encaisser" padded={false}>
            {pending.length === 0 ? <Empty>Aucun effet en portefeuille.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">{pending.map(({ payment: p, customerName }) => (
                <li key={p.id} className="flex justify-between px-5 py-2"><span>{customerName}<span className="block text-xs text-slate-500">{PAYMENT_METHOD[p.method]} {p.reference} · {fmtDate(p.dueDate)}</span></span><span>{formatTND(p.amount)}</span></li>
              ))}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
