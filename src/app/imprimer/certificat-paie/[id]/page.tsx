import { withholdingCertificate } from "@/server/payroll-reports";
import { orNotFound, pageCtx, currentYear } from "@/lib/page";
import { round3 } from "@/lib/money";
import { CertificateSheet } from "@/components/cert-sheet";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string }> }) {
  const { id } = await params;
  const year = Number((await searchParams).year) || currentYear();
  const { s, db } = await pageCtx();
  const d = await orNotFound(withholdingCertificate(db, s, id, year));
  const e = d.employee;
  const withheld = round3(d.irpp + d.css);
  return (
    <CertificateSheet
      year={year}
      date={`${year + 1 > new Date().getFullYear() ? new Date().toISOString().slice(0, 10) : `${year}-12-31`}`}
      payer={{ name: d.org.name, taxId: d.org.taxId, address: [d.org.address, d.org.postalCode, d.org.city].filter(Boolean).join(" "), extra: <p>N° employeur CNSS : {d.org.cnssEmployerNumber ?? "—"}</p> }}
      beneficiary={{ name: `${e.lastName} ${e.firstName}`, taxId: e.cin, address: e.address, extra: <p>Emploi : {e.position ?? "—"} · période du {d.periodStart.split("-").reverse().join("/")} au {d.periodEnd.split("-").reverse().join("/")}</p> }}
      rows={[
        { label: "Traitements et salaires — revenu net imposable", gross: d.taxable, rate: "barème", withheld: d.irpp, net: round3(d.taxable - d.irpp) },
        { label: "Contribution sociale de solidarité (CSS)", gross: d.taxable, rate: "0,5 % / 1 %", withheld: d.css, net: 0 },
        ...(d.inKind ? [{ label: "dont avantages en nature", gross: d.inKind, withheld: 0, net: 0 }] : []),
      ]}
      total={{ gross: d.gross, withheld, net: d.net }}
      note={`Salaire brut ${d.gross.toFixed(3)} TND · retenues CNSS ${d.cnss.toFixed(3)} TND · ${d.months} mois de paie validés.`}
    />
  );
}
