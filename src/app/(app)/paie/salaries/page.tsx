import Link from "next/link";
import { listEmployees } from "@/server/payroll";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { fmtDate } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Salariés" };

export default async function EmployeesPage() {
  const { s, db } = await pageCtx();
  const list = await listEmployees(db, s);
  const active = list.filter((e) => e.active);
  return (
    <>
      <PageHeader
        title="Salariés"
        subtitle={`${active.length} actif(s) · masse salariale de base : ${formatTND(active.reduce((a, e) => a + e.baseSalary, 0))} / mois`}
        actions={<Link href="/paie/salaries/nouveau" className="btn-primary">+ Nouveau salarié</Link>}
      />
      <Card padded={false}>
        {list.length === 0 ? (
          <Empty action={<Link href="/paie/salaries/nouveau" className="btn-primary">Ajouter un salarié</Link>}>Aucun salarié.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr><th>Matricule</th><th>Nom</th><th>Poste</th><th>Contrat</th><th>Embauche</th><th className="num">Salaire de base</th><th>Statut</th></tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id}>
                    <td className="font-mono text-xs">{e.matricule}</td>
                    <td><Link href={`/paie/salaries/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.lastName} {e.firstName}</Link></td>
                    <td>{e.position ?? "—"}</td>
                    <td><Badge>{e.contractType}</Badge></td>
                    <td>{fmtDate(e.hireDate)}</td>
                    <td className="num">{formatTND(e.baseSalary)}</td>
                    <td>{e.active ? <Badge tone="green">Actif</Badge> : <Badge>Inactif</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
