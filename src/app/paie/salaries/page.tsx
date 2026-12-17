import Link from "next/link";
import { listEmployees } from "@/server/payroll";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate, PAY_MODE } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Salariés" };

export default async function Page({ searchParams }: { searchParams: Promise<{ all?: string; q?: string }> }) {
  const { all, q } = await searchParams;
  const { s, db } = await pageCtx();
  let list = await listEmployees(db, s, !all);
  if (q) list = list.filter((e) => `${e.matricule} ${e.firstName} ${e.lastName} ${e.cin ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Salariés" subtitle={`${list.length} salarié(s) ${all ? "" : "actif(s)"} — partagés avec Projets (ressources)`} actions={<><Link href={all ? "/paie/salaries" : "/paie/salaries?all=1"} className="btn-secondary">{all ? "Actifs seulement" : "Inclure les sortis"}</Link><Link href="/paie/salaries/nouveau" className="btn-primary">+ Nouveau salarié</Link></>} />
      <Card padded={false}>
        <form className="border-b border-slate-100 p-3">{all && <input type="hidden" name="all" value="1" />}<input name="q" defaultValue={q} placeholder="Rechercher (matricule, nom, CIN)…" className="input" /></form>
        {list.length === 0 ? <Empty>Aucun salarié.</Empty> : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Matricule</th><th>Salarié</th><th>Poste</th><th>Contrat</th><th>Embauche</th><th>Paiement</th><th className="num">Salaire de base</th></tr></thead>
              <tbody>{list.map((e) => (
                <tr key={e.id} className={e.active ? "" : "opacity-50"}>
                  <td className="font-mono text-xs">{e.matricule}</td>
                  <td><Link href={`/paie/salaries/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.lastName} {e.firstName}</Link>{!e.cin && <span className="ml-1"><Badge tone="amber">CIN manquant</Badge></span>}</td>
                  <td>{e.position ?? "—"}</td>
                  <td><Badge tone={e.contractType === "CDI" ? "green" : "blue"}>{e.contractType}</Badge>{e.endDate && <span className="block text-xs text-slate-500">fin {fmtDate(e.endDate)}</span>}</td>
                  <td>{fmtDate(e.hireDate)}</td>
                  <td>{PAY_MODE[e.paymentMode]}</td>
                  <td className="num">{formatTND(e.baseSalary)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
