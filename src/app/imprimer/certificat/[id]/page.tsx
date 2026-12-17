import { getCertificate } from "@/server/facture-admin";
import { orNotFound, pageCtx } from "@/lib/page";
import { round3 } from "@/lib/money";
import { CertificateSheet } from "@/components/cert-sheet";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const { c, supplier, org } = await orNotFound(getCertificate(db, s, id));
  return (
    <CertificateSheet
      number={c.number}
      year={Number(c.date.slice(0, 4))}
      date={c.date}
      payer={{ name: org.name, taxId: org.taxId, address: [org.address, org.postalCode, org.city].filter(Boolean).join(" ") }}
      beneficiary={{ name: supplier.name, taxId: supplier.taxId, address: [supplier.address, supplier.city].filter(Boolean).join(" ") }}
      rows={[{ label: c.nature, gross: c.grossAmount, rate: `${c.rate} %`, withheld: c.amount, net: round3(c.grossAmount - c.amount) }]}
      total={{ gross: c.grossAmount, withheld: c.amount, net: round3(c.grossAmount - c.amount) }}
    />
  );
}
