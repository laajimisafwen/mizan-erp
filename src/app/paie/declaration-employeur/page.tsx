import Link from "next/link";
import { annualEmployeeData } from "@/server/payroll-reports";
import { getOrganization } from "@/server/accounts";
import { pageCtx, currentYear } from "@/lib/page";
import { formatTND, round3 } from "@/lib/money";
import { Badge, Card, Empty, KV, PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "Déclaration d'employeur" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const year = Number((await searchParams).year) || currentYear() - 1;
  const { s, db } = await pageCtx();
  const [data, org] = await Promise.all([annualEmployeeData(db, s, year), getOrganization(db, s)]);
  const t = (k: "gross" | "taxable" | "irpp" | "css" | "net" | "inKind") => round3(data.reduce((a, d) => a + d[k], 0));
  return (
    <>
      <PageHeader title="Déclaration d'employeur" subtitle={`Annexe I — traitements, salaires et retenues ${year} (dépôt avant le 28 février ${year + 1})`} actions={<><form><input name="year" type="number" defaultValue={year} className="input w-28" aria-label="Année" /></form><Link href={`/paie/declaration-employeur/fichier?year=${year}`} className="btn-primary">Fichiers de télédéclaration</Link></>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Bénéficiaires" value={data.length} />
        <Stat label="Revenu imposable" value={formatTND(t("taxable"))} />
        <Stat label="Avantages en nature" value={formatTND(t("inKind"))} />
        <Stat label="IRPP retenu" value={formatTND(t("irpp"))} />
        <Stat label="CSS retenue" value={formatTND(t("css"))} />
      </div>
      <div className="grid gap-6 xl:grid-cols-4">
        <Card title="Déclarant"><KV items={[["Raison sociale", org.name], ["Matricule fiscal", org.taxId ?? "—"], ["Activité", org.activity ?? "—"], ["Adresse", [org.address, org.postalCode, org.city].filter(Boolean).join(" ") || "—"]]} /></Card>
        <Card title="Annexe I — bénéficiaires" padded={false} className="xl:col-span-3">
          {data.length === 0 ? <Empty>Aucune paie validée sur {year}.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Bénéficiaire</th><th>CIN</th><th>Période</th><th className="num">Imposable</th><th className="num">Avantages</th><th className="num">IRPP</th><th className="num">CSS</th><th className="num">Net servi</th></tr></thead>
              <tbody>{data.map((d) => (
                <tr key={d.employee.id}><td>{d.employee.lastName} {d.employee.firstName}</td><td>{d.employee.cin ?? <Badge tone="red">manquant</Badge>}</td><td className="text-xs">{d.periodStart} → {d.periodEnd}</td><td className="num">{formatTND(d.taxable, false)}</td><td className="num">{formatTND(d.inKind, false)}</td><td className="num">{formatTND(d.irpp, false)}</td><td className="num">{formatTND(d.css, false)}</td><td className="num">{formatTND(d.net, false)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
