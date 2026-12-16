import Link from "next/link";
import { listProjects } from "@/server/projects";
import { listCustomers } from "@/server/catalog";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { BILLING_METHOD, fmtDate, PROJECT_STATUS } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { saveProjectAction } from "@/app/actions/projects";

export const metadata = { title: "Projets" };

export default async function ProjectsPage() {
  const { s, db } = await pageCtx();
  const [list, customers] = await Promise.all([listProjects(db, s), listCustomers(db, s)]);
  return (
    <>
      <PageHeader title="Projets" subtitle="Cycle de vie, budget, temps, facturation et rentabilité" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? (
            <Empty>Aucun projet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr><th>Code</th><th>Projet</th><th>Client</th><th>Facturation</th><th>Période</th><th>Statut</th></tr>
                </thead>
                <tbody>
                  {list.map(({ project: p, customerName }) => (
                    <tr key={p.id}>
                      <td className="font-mono text-xs">{p.code}</td>
                      <td><Link href={`/projets/${p.id}`} className="font-medium text-brand-700 hover:underline">{p.name}</Link></td>
                      <td>{customerName ?? "Interne"}</td>
                      <td className="text-xs">{BILLING_METHOD[p.billingMethod]}{p.billingMethod === "fixed_price" && <div className="text-slate-500">{formatTND(p.contractValue)}</div>}</td>
                      <td className="text-xs">{fmtDate(p.startDate)} → {fmtDate(p.endDate)}</td>
                      <td><StatusBadge map={PROJECT_STATUS} value={p.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Nouveau projet">
          <ActionForm action={saveProjectAction} className="space-y-3">
            <Field label="Nom du projet *"><input name="name" required className="input" /></Field>
            <Field label="Client">
              <select name="customerId" className="input">
                <option value="">Projet interne</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Mode de facturation">
              <select name="billingMethod" className="input">
                <option value="time_materials">Régie (temps passé)</option>
                <option value="fixed_price">Forfait (jalons)</option>
              </select>
            </Field>
            <Field label="Montant du contrat HT (forfait)"><input name="contractValue" inputMode="decimal" className="input" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Début"><input name="startDate" type="date" className="input" /></Field>
              <Field label="Fin"><input name="endDate" type="date" className="input" /></Field>
            </div>
            <Field label="Description"><textarea name="description" rows={2} className="input" /></Field>
            <SubmitButton>Créer le projet</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
