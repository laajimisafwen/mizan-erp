import { cnssQuarterlyDeclaration } from "@/server/payroll";
import { pageCtx, currentYear } from "@/lib/page";
import { Badge, Card, PageHeader } from "@/components/ui";
import { QuarterPicker, currentQuarter } from "@/components/quarter-picker";

export const metadata = { title: "Déclaration CNSS sur fichier" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string; q?: string }> }) {
  const sp = await searchParams;
  const year = Number(sp.year) || currentYear();
  const q = Number(sp.q) || currentQuarter();
  const { s, db } = await pageCtx();
  const d = await cnssQuarterlyDeclaration(db, s, year, q);
  const missing = d.lines.filter((l) => !l.cnssNumber);
  return (
    <>
      <PageHeader title="Déclaration CNSS sur fichier" subtitle="Fichier texte à largeur fixe pour la télédéclaration (portail CNSS)" actions={<QuarterPicker year={year} quarter={q} />} />
      <Card>
        <ul className="mb-4 space-y-2 text-sm">
          <li className="flex items-center gap-2">{d.lines.length ? <Badge tone="green">OK</Badge> : <Badge tone="red">KO</Badge>} {d.lines.length} assuré(s) avec une paie validée</li>
          <li className="flex items-center gap-2">{missing.length ? <Badge tone="amber">{missing.length}</Badge> : <Badge tone="green">OK</Badge>} Numéros CNSS {missing.length ? `manquants : ${missing.map((m) => m.name).join(", ")}` : "renseignés"}</li>
        </ul>
        {d.lines.length > 0 && <a href={`/api/export/cnss?year=${year}&q=${q}`} className="btn-primary">Télécharger le fichier DS</a>}
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Le cahier des charges officiel du fichier CNSS n&apos;est pas public : le format produit (une ligne par assuré, 3 salaires mensuels en millimes) est à valider avec votre agence CNSS avant le premier dépôt.</p>
      </Card>
    </>
  );
}
