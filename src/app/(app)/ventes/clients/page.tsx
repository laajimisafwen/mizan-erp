import Link from "next/link";
import { listCustomers } from "@/server/catalog";
import { pageCtx } from "@/lib/page";
import { Card, Empty, PageHeader, Badge } from "@/components/ui";
import { CustomerForm } from "@/components/customer-form";

export const metadata = { title: "Clients" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { s, db } = await pageCtx();
  const { q } = await searchParams;
  const list = await listCustomers(db, s, q);
  return (
    <>
      <PageHeader title="Clients" subtitle={`${list.length} client(s)`} />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card padded={false} className="xl:col-span-3">
          <form className="border-b border-slate-100 p-3">
            <input name="q" defaultValue={q} placeholder="Rechercher par nom ou code…" className="input" />
          </form>
          {list.length === 0 ? (
            <Empty>Aucun client. Créez votre premier client avec le formulaire.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Client</th>
                    <th>Matricule fiscal</th>
                    <th>Ville</th>
                    <th>Fiscalité</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id}>
                      <td className="font-mono text-xs">{c.code}</td>
                      <td>
                        <Link href={`/ventes/clients/${c.id}`} className="font-medium text-brand-700 hover:underline">
                          {c.name}
                        </Link>
                      </td>
                      <td className="text-slate-600">{c.taxId ?? "—"}</td>
                      <td className="text-slate-600">{c.city ?? "—"}</td>
                      <td className="space-x-1">
                        {c.vatExempt && <Badge tone="blue">TVA suspendue</Badge>}
                        {c.withholdingRate > 0 && <Badge tone="amber">RS {c.withholdingRate} %</Badge>}
                        {c.vatWithholdingRate > 0 && <Badge tone="amber">RS TVA {c.vatWithholdingRate} %</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Nouveau client" className="xl:col-span-2">
          <CustomerForm />
        </Card>
      </div>
    </>
  );
}
