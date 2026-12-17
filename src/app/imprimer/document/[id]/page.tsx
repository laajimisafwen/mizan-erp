import QRCode from "qrcode";
import { getDocument } from "@/server/sales";
import { getOrganization } from "@/server/accounts";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { fmtDate, TYPE_LABEL } from "@/lib/labels";
import { PrintButton } from "@/components/print-button";

const PHRASE: Record<string, string> = {
  quote: "Arrêté le présent devis",
  delivery: "Arrêté le présent bon de livraison",
  exit: "Arrêté le présent bon de sortie",
  invoice: "Arrêtée la présente facture",
  fee_note: "Arrêtée la présente note d'honoraires",
  credit_note: "Arrêté le présent avoir",
  receipt: "Arrêté le présent bon d'entrée",
};

export default async function PrintDocument({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const d = await orNotFound(getDocument(db, s, id));
  const org = await getOrganization(db, s);
  const { doc, customer, supplier, lines } = d;
  const party = doc.type === "receipt" ? supplier : customer;
  const label = TYPE_LABEL[doc.type];
  const L = { primaryColor: "#1e4f8f", showLogo: true, showQr: true, showAmountInWords: true, showBankDetails: true, signatureLabel: "Cachet et signature", ...org.layout };
  const fiscal = doc.type === "invoice" || doc.type === "fee_note";
  const qr = L.showQr
    ? await QRCode.toDataURL(
        [`${label} ${doc.number ?? "BROUILLON"}`, `Émetteur MF: ${org.taxId ?? "-"}`, `${doc.type === "receipt" ? "Fournisseur" : "Client"} MF: ${party?.taxId ?? "-"}`, `Date: ${doc.issueDate}`, `TTC: ${doc.totalTTC.toFixed(3)} TND`].join("\n"),
        { margin: 0, width: 110 },
      )
    : null;
  const c = L.primaryColor;

  return (
    <div className="mx-auto max-w-[210mm] bg-white p-8 text-[13px] text-slate-800 print:p-0">
      <PrintButton />
      {doc.status === "draft" && <p className="mb-4 rounded bg-amber-50 p-2 text-center text-amber-800">BROUILLON — document sans valeur fiscale</p>}
      <header className="flex items-start justify-between border-b-2 pb-4" style={{ borderColor: c }}>
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {L.showLogo && org.logo && <img src={org.logo} alt="" className="mb-2 max-h-16" />}
          <p className="text-base font-semibold">{org.name} {org.legalForm && <span className="font-normal text-slate-500">({org.legalForm})</span>}</p>
          {org.activity && <p className="text-xs text-slate-500">{org.activity}</p>}
          <p>{[org.address, org.postalCode, org.city].filter(Boolean).join(" ")}</p>
          <p>MF : {org.taxId ?? "—"} · RC : {org.tradeRegister ?? "—"}</p>
          <p>{[org.phone, org.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right">
          <h1 className="text-2xl font-bold uppercase tracking-wide" style={{ color: c }}>{label}</h1>
          <p className="text-base font-semibold">N° {doc.number ?? "—"}</p>
          <p>Date : {fmtDate(doc.issueDate)}</p>
          {doc.dueDate && <p>{doc.type === "quote" ? "Validité" : "Échéance"} : {fmtDate(doc.dueDate)}</p>}
          {d.sources.map((src) => <p key={src.id} className="text-xs text-slate-500">Réf. : {TYPE_LABEL[src.type]} {src.number}</p>)}
          {doc.supplierRef && <p className="text-xs text-slate-500">Réf. fournisseur : {doc.supplierRef}</p>}
        </div>
      </header>
      {L.headerNote && <p className="mt-2 text-xs italic text-slate-600">{L.headerNote}</p>}

      <section className="my-5 flex justify-between gap-6">
        <div className="w-1/2 rounded border border-slate-200 p-3">
          <p className="text-xs font-semibold uppercase text-slate-500">{doc.type === "receipt" ? "Fournisseur" : "Client"}</p>
          {party ? (
            <>
              <p className="text-base font-semibold">{party.name}</p>
              <p>{[party.address, party.city].filter(Boolean).join(", ")}</p>
              <p>MF : {party.taxId ?? "—"}</p>
              {customer?.vatExempt && <p className="text-xs font-semibold">Client en suspension de TVA</p>}
            </>
          ) : <p>Sortie interne</p>}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr && <img src={qr} alt="QR code" width={110} height={110} />}
      </section>

      <table className="w-full border-collapse">
        <thead>
          <tr className="text-white" style={{ background: c }}>
            <th className="p-2 text-left">Désignation</th><th className="p-2 text-right">Qté</th><th className="p-2 text-right">P.U. HT</th><th className="p-2 text-right">Rem.</th><th className="p-2 text-right">TVA</th><th className="p-2 text-right">Total HT</th>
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
          <thead><tr className="bg-slate-100"><th className="p-1.5 text-left">Taux TVA</th><th className="p-1.5 text-right">Base</th><th className="p-1.5 text-right">Montant</th></tr></thead>
          <tbody>{doc.vatSummary.map((r) => <tr key={r.rate} className="border-b border-slate-100"><td className="p-1.5">{r.rate} %</td><td className="p-1.5 text-right tabular-nums">{formatTND(r.base, false)}</td><td className="p-1.5 text-right tabular-nums">{formatTND(r.amount, false)}</td></tr>)}</tbody>
        </table>
        <table className="w-2/5 text-sm">
          <tbody>
            <Tr k="Total HT" v={doc.totalHT} />
            {doc.totalFodec > 0 && <Tr k="FODEC" v={doc.totalFodec} />}
            <Tr k="Total TVA" v={doc.totalVat} />
            {fiscal && <Tr k="Timbre fiscal" v={doc.stampDuty} />}
            <Tr k="Total TTC" v={doc.totalTTC} strong />
            {doc.withholdingAmount > 0 && <Tr k="Retenue à la source" v={-doc.withholdingAmount} />}
            {doc.vatWithholdingAmount > 0 && <Tr k="Retenue TVA" v={-doc.vatWithholdingAmount} />}
            {(doc.withholdingAmount > 0 || doc.vatWithholdingAmount > 0) && <Tr k="Net à payer" v={doc.netToPay} strong />}
          </tbody>
        </table>
      </section>

      {L.showAmountInWords && <p className="mt-6 rounded bg-slate-50 p-3 text-sm">{PHRASE[doc.type]} à la somme de : <strong>{amountToWordsTND(doc.totalTTC)}</strong>.</p>}
      {doc.notes && <p className="mt-3 text-sm">{doc.notes}</p>}

      <footer className="mt-10 flex justify-between text-xs text-slate-500">
        <div>{L.showBankDetails && org.bankRib && <p>RIB : {org.bankRib}</p>}</div>
        <div className="w-48 border-t border-slate-300 pt-1 text-center">{L.signatureLabel}</div>
      </footer>
      {L.footerText && <p className="mt-6 border-t border-slate-200 pt-2 text-center text-[10px] text-slate-500">{L.footerText}</p>}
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
