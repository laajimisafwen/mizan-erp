import { getOrganization } from "@/server/accounts";
import { pageCtx } from "@/lib/page";
import { parseTaxId } from "@/lib/declarations";
import { Badge, Card, KV, PageHeader } from "@/components/ui";
import Link from "next/link";
export const metadata = { title: "Identification" };
export default async function Page() {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  let mf: ReturnType<typeof parseTaxId> | null = null;
  try { mf = org.taxId ? parseTaxId(org.taxId) : null; } catch { mf = null; }
  const checks: [string, boolean][] = [
    ["Matricule fiscal valide", !!mf],
    ["N° employeur CNSS", !!org.cnssEmployerNumber],
    ["Adresse et code postal", !!org.address && !!org.postalCode],
    ["Activité", !!org.activity],
    ["RIB de l'entreprise (virements)", !!org.bankRib],
  ];
  return (
    <>
      <PageHeader title="Identification de l'employeur" subtitle="Identifiants utilisés par les télédéclarations DGI et CNSS" actions={<Link href="/paie/entreprise" className="btn-primary">Modifier la fiche</Link>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Identifiants fiscaux">
          <KV items={[["Raison sociale", org.name], ["Matricule fiscal", org.taxId ?? "—"], ["Identifiant", mf?.matricule ?? "—"], ["Clé", mf?.key ?? "—"], ["Catégorie", mf?.category ?? "—"], ["N° établissement secondaire", mf?.establishment ?? "—"], ["N° employeur CNSS", org.cnssEmployerNumber ?? "—"]]} />
        </Card>
        <Card title="Prêt pour les déclarations ?">
          <ul className="space-y-2">{checks.map(([l, ok]) => <li key={l} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">{l} {ok ? <Badge tone="green">OK</Badge> : <Badge tone="red">À compléter</Badge>}</li>)}</ul>
        </Card>
      </div>
    </>
  );
}
