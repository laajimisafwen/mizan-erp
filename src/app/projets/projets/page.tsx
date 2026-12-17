import Link from "next/link";
import { listProjects } from "@/server/projects";
import { listCustomers } from "@/server/catalog";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { BILLING_METHOD, fmtDate, PROJECT_STATUS } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Projets" };

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const { s, db } = await pageCtx();
  const [all, customers] = await Promise.all([listProjects(db, s), listCustomers(db, s)]);
  const list = status ? all.filter((p) => p.project.status === status) : all;
  return (
    <>
      <PageHeader title="Projets" subtitle={`${all.length} projet(s)`} />
      <div className="mb-3 flex flex-wrap gap-2">
        {[["", "Tous"], ...Object.entries(PROJECT_STATUS).map(([k, v]) => [k, v.label])].map(([k, l]) => (
          <Link key={k} href={`/projets/projets${k ? `?status=${k}` : ""}`} className={`rounded-full px-3 py-1 text-xs font-medium ${(status ?? "") === k ? "bg-brand-700 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{l}</Link>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucun projet.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Code</th><th>Projet</th><th>Client</th><th>Facturation</th><th>Période</th><th>Statut</th><th className="num">Valeur</th></tr></thead>
              <tbody>{list.map(({ project: p, customerName }) => (
                <tr key={p.id}><td className="font-mono text-xs">{p.code}</td><td><Link href={`/projets/projets/${p.id}`} className="font-medium text-brand-700 hover:underline">{p.name}</Link></td><td>{customerName ?? "Interne"}</td><td className="text-xs">{BILLING_METHOD[p.billingMethod]}</td><td className="text-xs">{fmtDate(p.startDate)} → {fmtDate(p.endDate)}</td><td><StatusBadge map={PROJECT_STATUS} value={p.status} /></td><td className="num">{formatTND(p.contractValue, false)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouveau projet">
          <ActionForm action={projetsAction} hidden={{ op: "project.save" }} className="space-y-3" testId="project-form">
            <Field label="Nom du projet *"><input name="name" required className="input" /></Field>
            <Field label="Client"><select name="customerId" className="input"><option value="">Projet interne</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Mode de facturation"><select name="billingMethod" className="input"><option value="time_materials">Régie (temps passé)</option><option value="fixed_price">Forfait (jalons)</option></select></Field>
            <Field label="Valeur du contrat HT"><input name="contractValue" inputMode="decimal" className="input" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Début"><input name="startDate" type="date" className="input" /></Field>
              <Field label="Fin"><input name="endDate" type="date" className="input" /></Field>
            </div>
            <Field label="Description"><textarea name="description" rows={2} className="input" /></Field>
            <SubmitButton>Créer le projet</SubmitButton>
          </ActionForm>
          <p className="mt-3 text-xs text-slate-500">Pour un cycle complet (opportunité → devis → contrat), passez par <Link href="/projets/opportunites" className="text-brand-700">Opportunités</Link>.</p>
        </Card>
      </div>
    </>
  );
}
