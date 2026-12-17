import type { ReactNode } from "react";
import { formatTND } from "@/lib/money";
import { amountToWordsTND } from "@/lib/amount-in-words";
import { PrintButton } from "./print-button";

interface Party { name: string; taxId?: string | null; address?: string | null; extra?: ReactNode }

/** Certificat de retenue d'impôt sur le revenu ou d'impôt sur les sociétés (modèle DGI). */
export function CertificateSheet({
  number,
  year,
  date,
  payer,
  beneficiary,
  rows,
  total,
  note,
}: {
  number?: string;
  year: number;
  date: string;
  payer: Party;
  beneficiary: Party;
  rows: { label: string; gross: number; rate?: string; withheld: number; net: number }[];
  total: { gross: number; withheld: number; net: number };
  note?: string;
}) {
  return (
    <div className="mx-auto max-w-[210mm] bg-white p-8 text-[13px] text-slate-800 print:p-0">
      <PrintButton />
      <div className="text-center">
        <p className="text-xs uppercase tracking-wide text-slate-500">République Tunisienne — Ministère des Finances</p>
        <h1 className="mt-2 text-xl font-bold uppercase">Certificat de retenue d&apos;impôt</h1>
        <p className="text-sm">sur le revenu ou d&apos;impôt sur les sociétés — Année {year}{number && <> · N° <strong>{number}</strong></>}</p>
      </div>
      <section className="mt-6 grid grid-cols-2 gap-4">
        {[["A — Personne ou organisme payeur", payer], ["B — Bénéficiaire", beneficiary]].map(([t, p]) => {
          const party = p as Party;
          return (
            <div key={t as string} className="rounded border border-slate-300 p-3">
              <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{t as string}</p>
              <p className="font-semibold">{party.name}</p>
              <p>Matricule fiscal / CIN : {party.taxId ?? "—"}</p>
              <p>Adresse : {party.address ?? "—"}</p>
              {party.extra}
            </div>
          );
        })}
      </section>
      <table className="mt-6 w-full border-collapse text-sm">
        <thead><tr className="bg-slate-100"><th className="border border-slate-300 p-2 text-left">Nature des montants payés</th><th className="border border-slate-300 p-2 text-right">Montant brut</th><th className="border border-slate-300 p-2 text-right">Taux</th><th className="border border-slate-300 p-2 text-right">Retenue</th><th className="border border-slate-300 p-2 text-right">Montant net servi</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.label}><td className="border border-slate-300 p-2">{r.label}</td><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(r.gross, false)}</td><td className="border border-slate-300 p-2 text-right">{r.rate ?? "—"}</td><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(r.withheld, false)}</td><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(r.net, false)}</td></tr>)}
          <tr className="font-bold"><td className="border border-slate-300 p-2">Total général</td><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(total.gross, false)}</td><td className="border border-slate-300 p-2" /><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(total.withheld, false)}</td><td className="border border-slate-300 p-2 text-right tabular-nums">{formatTND(total.net, false)}</td></tr>
        </tbody>
      </table>
      <p className="mt-4 text-sm">Montant total retenu : <strong>{amountToWordsTND(total.withheld)}</strong>.</p>
      {note && <p className="mt-2 text-xs text-slate-500">{note}</p>}
      <p className="mt-8 text-sm">Je soussigné, certifie exacts les renseignements figurant sur le présent certificat et m&apos;expose aux sanctions prévues par la loi pour toute inexactitude.</p>
      <div className="mt-6 flex justify-end"><div className="w-60 border-t border-slate-400 pt-1 text-center text-xs">Fait le {date.split("-").reverse().join("/")} — Cachet et signature du payeur</div></div>
    </div>
  );
}
