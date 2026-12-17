import { documentCounters, DOC_LABELS, type DocType } from "@/server/sales";
import { pageCtx, currentYear } from "@/lib/page";
import { Card, PageHeader, Progress, Stat } from "@/components/ui";

export const metadata = { title: "Compteur des documents" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const year = Number((await searchParams).year) || currentYear();
  const { s, db } = await pageCtx();
  const c = await documentCounters(db, s, year);
  return (
    <>
      <PageHeader title="Compteur des documents" subtitle={`Documents émis en ${year} au regard de votre abonnement`} actions={<form><input name="year" type="number" defaultValue={year} className="input w-28" /></form>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Documents validés" value={c.used} />
        <Stat label="Quota annuel" value={c.quota} />
        <Stat label="Restants" value={c.remaining} tone={c.remaining < 50 ? "warn" : "good"} />
      </div>
      <Card title="Consommation"><Progress value={(c.used / c.quota) * 100} /></Card>
      <Card title="Détail par type" padded={false} className="mt-6">
        <table className="data-table">
          <thead><tr><th>Document</th><th className="num">Validés / émis</th><th className="num">Brouillons</th></tr></thead>
          <tbody>{(Object.keys(DOC_LABELS) as DocType[]).map((t) => <tr key={t}><td>{DOC_LABELS[t]}</td><td className="num">{c.byType[t].validated}</td><td className="num">{c.byType[t].drafts}</td></tr>)}</tbody>
        </table>
      </Card>
    </>
  );
}
