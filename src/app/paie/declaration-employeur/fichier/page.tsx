import { employerDeclarationFiles } from "@/server/payroll-reports";
import { pageCtx, currentYear } from "@/lib/page";
import { AppError } from "@/server/core";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Déclaration d'employeur sur fichier" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const year = Number((await searchParams).year) || currentYear() - 1;
  const { s, db } = await pageCtx();
  let error: string | null = null;
  let files: Awaited<ReturnType<typeof employerDeclarationFiles>> | null = null;
  try {
    files = await employerDeclarationFiles(db, s, year);
  } catch (e) {
    error = e instanceof AppError || e instanceof Error ? e.message : "Erreur";
  }
  return (
    <>
      <PageHeader title="Déclaration d'employeur sur fichier" subtitle="Fichiers conformes au cahier des charges DGI de télédéclaration (Annexe I et récapitulatif)" actions={<form><input name="year" type="number" defaultValue={year} className="input w-28" aria-label="Année" /></form>} />
      {error ? (
        <Card><p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p></Card>
      ) : files && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={files.annex.filename}>
            <p className="mb-3 text-sm text-slate-600">Annexe I : enregistrement E1 (déclarant), L1 par bénéficiaire ({files.beneficiaries.length}), T1 (totaux) — 399 caractères par ligne, montants en millimes.</p>
            <a href={`/api/export/annexe?year=${year}`} className="btn-primary">Télécharger</a>
            <pre className="mt-4 max-h-48 overflow-auto rounded bg-slate-900 p-3 text-[10px] leading-4 text-slate-100">{files.annex.content.split("\r\n").slice(0, 4).map((l) => l.slice(0, 120) + "…").join("\n")}</pre>
          </Card>
          <Card title={files.recap.filename}>
            <p className="mb-3 text-sm text-slate-600">Récapitulatif DECEMP : 51 enregistrements de 38 caractères (assiettes et retenues par nature).</p>
            <a href={`/api/export/decemp?year=${year}`} className="btn-primary">Télécharger</a>
            <pre className="mt-4 max-h-48 overflow-auto rounded bg-slate-900 p-3 text-[10px] leading-4 text-slate-100">{files.recap.content.split("\r\n").slice(0, 8).join("\n")}</pre>
          </Card>
        </div>
      )}
    </>
  );
}
