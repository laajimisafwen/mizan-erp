import Link from "next/link";
import { salesJournal, vatSummary } from "@/server/sales";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, TYPE_LABEL } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "Journal de vente" };

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const sp = await searchParams;
  const y = currentYear();
  const from = sp.from || `${y}-01-01`;
  const to = sp.to || `${y}-12-31`;
  const { s, db } = await pageCtx();
  const [j, vat] = await Promise.all([salesJournal(db, s, from, to), vatSummary(db, s, from, to)]);
  const t = j.totals;
  const n = (v: number) => formatTND(v, false);
  return (
    <>
      <PageHeader
        title="Journal de vente"
        subtitle="Factures, notes d'honoraires et avoirs validés — ventilation par taux de TVA"
        actions={
          <>
            <form className="flex items-end gap-2">
              <input type="date" name="from" defaultValue={from} className="input" aria-label="Du" />
              <input type="date" name="to" defaultValue={to} className="input" aria-label="Au" />
              <button className="btn-secondary">Filtrer</button>
            </form>
            <a href={`/api/export/journal-vente?from=${from}&to=${to}`} className="btn-primary">Exporter CSV</a>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Chiffre d'affaires HT" value={formatTND(t.totalHT)} />
        <Stat label="TVA collectée" value={formatTND(vat.collected)} />
        <Stat label="TVA déductible (achats)" value={formatTND(vat.deductible)} />
        <Stat label="TVA à payer" value={formatTND(vat.payable)} tone={vat.payable > 0 ? "warn" : "good"} />
        <Stat label="Droits de timbre" value={formatTND(vat.stamps)} />
      </div>
      <Card padded={false}>
        {j.lines.length === 0 ? <Empty>Aucune vente validée sur la période.</Empty> : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[1100px]">
              <thead><tr><th>Date</th><th>N°</th><th>Type</th><th>Client</th><th>MF</th><th className="num">HT</th><th className="num">FODEC</th><th className="num">TVA 19</th><th className="num">TVA 13</th><th className="num">TVA 7</th><th className="num">Timbre</th><th className="num">TTC</th><th className="num">RS</th></tr></thead>
              <tbody>
                {j.lines.map((l) => (
                  <tr key={l.id}>
                    <td>{fmtDate(l.date)}</td>
                    <td><Link className="text-brand-700 hover:underline" href={`/facture/document/${l.id}`}>{l.number}</Link></td>
                    <td className="text-xs">{TYPE_LABEL[l.type]}</td>
                    <td>{l.customerName}</td>
                    <td className="text-xs">{l.customerTaxId ?? "—"}</td>
                    <td className="num">{n(l.totalHT)}</td><td className="num">{n(l.fodec)}</td><td className="num">{n(l.vat19)}</td><td className="num">{n(l.vat13)}</td><td className="num">{n(l.vat7)}</td><td className="num">{n(l.stamp)}</td><td className="num font-medium">{n(l.totalTTC)}</td><td className="num">{n(l.withholding)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td colSpan={5}>Totaux</td>
                  <td className="num">{n(t.totalHT)}</td><td className="num">{n(t.fodec)}</td><td className="num">{n(t.vat19)}</td><td className="num">{n(t.vat13)}</td><td className="num">{n(t.vat7)}</td><td className="num">{n(t.stamp)}</td><td className="num">{n(t.totalTTC)}</td><td className="num">{n(t.withholding)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
