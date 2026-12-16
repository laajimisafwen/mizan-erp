import QRCode from "qrcode";
import { getDocument } from "@/server/sales";
import { getOrganization } from "@/server/accounts";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { fmtDate, TYPE_LABEL } from "@/lib/labels";
import { PrintButton } from "@/components/print-button";
import { Logo } from "@/components/logo";

export default async function PrintDocument({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const d = await orNotFound(getDocument(db, s, id));
  const org = await getOrganization(db, s);
  const { doc, customer, lines } = d;
  const label = TYPE_LABEL[doc.type];
  const qr = await QRCode.toDataURL(
    [`${label} ${doc.number ?? "BROUILLON"}`, `Vendeur MF: ${org.taxId ?? "-"}`, `Client MF: ${customer.taxId ?? "-"}`, `Date: ${doc.issueDate}`, `TTC: ${doc.totalTTC.toFixed(3)} TND`].join("\n"),
    { margin: 0, width: 110 },
  );

  return (
    <div className="mx-auto max-w-[210mm] bg-white p-8 text-[13px] text-slate-800 print:p-0">
      <PrintButton />
      {doc.status === "draft" && <p className="mb-4 rounded bg-amber-50 p-2 text-center text-amber-800">BROUILLON — document sans valeur fiscale</p>}
      <header className="flex items-start justify-between border-b-2 border-brand-600 pb-4">
        <div>
          <Logo />
          <p className="mt-3 text-base font-semibold">{org.name} {org.legalForm && <span className="font-normal text-slate-500">({org.legalForm})</span>}</p>
          <p>{[org.address, org.city].filter(Boolean).join(", ")}</p>
          <p>MF : {org.taxId ?? "—"} · RC : {org.tradeRegister ?? "—"}</p>
          <p>{[org.phone, org.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right">
          <h1 className="text-2xl font-bold uppercase tracking-wide text-brand-700">{label}</h1>
          <p className="text-base font-semibold">N° {doc.number ?? "—"}</p>
          <p>Date : {fmtDate(doc.issueDate)}</p>
          {doc.dueDate && <p>Échéance : {fmtDate(doc.dueDate)}</p>}
          {d.source && <p className="text-xs text-slate-500">Réf. : {d.source.number}</p>}
        </div>
      </header>

      <section className="my-5 flex justify-between gap-6">
        <div className="w-1/2 rounded border border-slate-200 p-3">
          <p className="text-xs font-semibold uppercase text-slate-500">Client</p>
          <p className="text-base font-semibold">{customer.name}</p>
          <p>{[customer.address, customer.city].filter(Boolean).join(", ")}</p>
          <p>MF : {customer.taxId ?? "—"}</p>
          {customer.vatExempt && <p className="text-xs font-semibold">Client en suspension de TVA</p>}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR code" width={110} height={110} />
      </section>

      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-brand-600 text-white">
            <th className="p-2 text-left">Désignation</th>
            <th className="p-2 text-right">Qté</th>
            <th className="p-2 text-right">P.U. HT</th>
            <th className="p-2 text-right">Rem.</th>
            <th className="p-2 text-right">TVA</th>
            <th className="p-2 text-right">Total HT</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="border-b border-slate-200">
              <td className="p-2">{l.description}{l.fodec && " *"}</td>
              <td className="p-2 text-right tabular-nums">{l.quantity} {l.unit}</td>
              <td className="p-2 text-right tabular-nums">{formatTND(l.unitPrice, false)}</td>
              <td className="p-2 text-right">{l.discountPct ? `${l.discountPct}%` : ""}</td>
              <td className="p-2 text-right">{l.vatRate}%</td>
              <td className="p-2 text-right tabular-nums">{formatTND(l.totalHT, false)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {lines.some((l) => l.fodec) && <p className="mt-1 text-xs text-slate-500">* Article soumis au FODEC ({org.fodecRate} %)</p>}

      <section className="mt-5 flex justify-between gap-6">
        <table className="h-fit w-1/2 border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100">
              <th className="p-1.5 text-left">Taux TVA</th>
              <th className="p-1.5 text-right">Base</th>
              <th className="p-1.5 text-right">Montant</th>
            </tr>
          </thead>
          <tbody>
            {doc.vatSummary.map((r) => (
              <tr key={r.rate} className="border-b border-slate-100">
                <td className="p-1.5">{r.rate} %</td>
                <td className="p-1.5 text-right tabular-nums">{formatTND(r.base, false)}</td>
                <td className="p-1.5 text-right tabular-nums">{formatTND(r.amount, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="w-2/5 text-sm">
          <tbody>
            <Tr k="Total HT" v={doc.totalHT} />
            {doc.totalFodec > 0 && <Tr k="FODEC" v={doc.totalFodec} />}
            <Tr k="Total TVA" v={doc.totalVat} />
            {doc.type === "invoice" && <Tr k="Timbre fiscal" v={doc.stampDuty} />}
            <Tr k="Total TTC" v={doc.totalTTC} strong />
            {doc.withholdingAmount > 0 && <Tr k="Retenue à la source" v={-doc.withholdingAmount} />}
            {doc.vatWithholdingAmount > 0 && <Tr k="Retenue TVA" v={-doc.vatWithholdingAmount} />}
            {(doc.withholdingAmount > 0 || doc.vatWithholdingAmount > 0) && <Tr k="Net à payer" v={doc.netToPay} strong />}
          </tbody>
        </table>
      </section>

      <p className="mt-6 rounded bg-slate-50 p-3 text-sm">
        Arrêté{doc.type === "invoice" ? "e la présente facture" : doc.type === "quote" ? " le présent devis" : " le présent avoir"} à la somme de :{" "}
        <strong>{amountToWordsTND(doc.totalTTC)}</strong>.
      </p>
      {doc.notes && <p className="mt-3 text-sm">{doc.notes}</p>}

      <footer className="mt-10 flex justify-between text-xs text-slate-500">
        <div>
          {org.bankRib && <p>RIB : {org.bankRib}</p>}
          <p>Document généré par Mizan ERP</p>
        </div>
        <div className="w-48 border-t border-slate-300 pt-1 text-center">Cachet et signature</div>
      </footer>
    </div>
  );
}

function Tr({ k, v, strong }: { k: string; v: number; strong?: boolean }) {
  return (
    <tr className={strong ? "border-t border-slate-300 font-bold" : ""}>
      <td className="py-1">{k}</td>
      <td className="py-1 text-right tabular-nums">{formatTND(v)}</td>
    </tr>
  );
}
