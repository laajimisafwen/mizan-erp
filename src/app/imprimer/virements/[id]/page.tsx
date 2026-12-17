import { bankTransfers } from "@/server/payroll-reports";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { MONTHS_FR } from "@/lib/labels";
import { PrintButton } from "@/components/print-button";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const t = await orNotFound(bankTransfers(db, s, id));
  return (
    <div className="mx-auto max-w-[210mm] bg-white p-8 text-[13px] text-slate-800 print:p-0">
      <PrintButton />
      <p className="font-semibold">{t.org.name}</p>
      <p>{[t.org.address, t.org.postalCode, t.org.city].filter(Boolean).join(" ")}</p>
      <p>MF : {t.org.taxId ?? "—"}</p>
      <p className="mt-6">À l&apos;attention de Monsieur le Directeur de l&apos;agence bancaire,</p>
      <h1 className="my-4 text-center text-lg font-bold uppercase">Ordre de virement des salaires — {MONTHS_FR[t.run.month - 1]} {t.run.year}</h1>
      <p>Par le débit de notre compte <strong>RIB {t.org.bankRib ?? "………………………………"}</strong>, nous vous prions de bien vouloir virer les montants ci-dessous aux bénéficiaires suivants :</p>
      <table className="mt-4 w-full border-collapse text-sm">
        <thead><tr className="bg-slate-100"><th className="border border-slate-300 p-2 text-left">Matricule</th><th className="border border-slate-300 p-2 text-left">Bénéficiaire</th><th className="border border-slate-300 p-2 text-left">RIB</th><th className="border border-slate-300 p-2 text-right">Montant (TND)</th></tr></thead>
        <tbody>
          {t.lines.map((l) => <tr key={l.matricule}><td className="border border-slate-300 p-2">{l.matricule}</td><td className="border border-slate-300 p-2">{l.name}</td><td className="border border-slate-300 p-2 font-mono text-xs">{l.rib ?? "—"}</td><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(l.amount, false)}</td></tr>)}
          <tr className="font-bold"><td colSpan={3} className="border border-slate-300 p-2">Total ({t.lines.length} virements)</td><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(t.total, false)}</td></tr>
        </tbody>
      </table>
      <p className="mt-4">Soit la somme de : <strong>{amountToWordsTND(t.total)}</strong>.</p>
      <div className="mt-12 flex justify-end"><div className="w-60 border-t border-slate-400 pt-1 text-center text-xs">Cachet et signature autorisée</div></div>
    </div>
  );
}
