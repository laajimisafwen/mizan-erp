import { listEmployees } from "@/server/payroll";
import { pageCtx } from "@/lib/page";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Export des salariés" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const list = await listEmployees(db, s);
  return (
    <>
      <PageHeader title="Export des salariés" subtitle="Fichier CSV (séparateur ;) lisible par Excel — identité, contrat, situation familiale, paiement" />
      <Card>
        <p className="mb-4 text-sm text-slate-600">{list.length} salarié(s), dont {list.filter((e) => e.active).length} actif(s).</p>
        <div className="flex gap-3">
          <a href="/api/export/salaries" className="btn-primary">Télécharger tous les salariés</a>
          <a href="/api/export/salaries?active=1" className="btn-secondary">Actifs uniquement</a>
        </div>
      </Card>
    </>
  );
}
