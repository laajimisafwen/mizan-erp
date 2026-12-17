import { ArrowRight } from "lucide-react";
import { syncOverview } from "@/server/sync";
import { pageCtx } from "@/lib/page";
import { APPS } from "@/lib/nav";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { hubAction } from "@/app/actions/hub";

export const metadata = { title: "Synchronisation" };

export default async function SyncPage() {
  const { s, db } = await pageCtx();
  const o = await syncOverview(db, s);
  const isAdmin = s.role === "admin";
  return (
    <>
      <PageHeader
        title="Synchronisation entre les applications"
        subtitle="Facturation · Paie & RH · Projets restent indépendantes ; ces liens les font travailler ensemble."
        actions={isAdmin && <ActionButton action={hubAction} fields={{ op: "sync.run" }} className="btn-primary">Synchroniser maintenant</ActionButton>}
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Clients partagés" value={o.stats.customers} hint={`${o.stats.customersInProjects} utilisés dans des projets`} />
        <Stat label="Ressources (salariés)" value={o.stats.resources} />
        <Stat label="Ressources sans rôle" value={o.stats.resourcesWithoutRole} tone={o.stats.resourcesWithoutRole ? "warn" : "good"} />
        <Stat label="Sans coût horaire" value={o.stats.resourcesWithoutCost} hint="Validez une paie pour le calculer" tone={o.stats.resourcesWithoutCost ? "warn" : "good"} />
      </div>
      <Card title="Liens de synchronisation" className="mb-6">
        <ActionForm action={hubAction} hidden={{ op: "sync.save" }} className="space-y-3">
          {o.links.map((l) => (
            <label key={l.key} className="flex flex-wrap items-start gap-4 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
              <input type="checkbox" name={l.key} defaultChecked={l.enabled} disabled={!isAdmin} className="mt-1 h-4 w-4" />
              <span className="min-w-56 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span style={{ color: APPS[l.source].color }}>{APPS[l.source].name.replace("Mizan ", "")}</span>
                  <ArrowRight size={14} />
                  <span style={{ color: APPS[l.target].color }}>{APPS[l.target].name.replace("Mizan ", "")}</span>
                  <span className="text-slate-800">· {l.label}</span>
                </span>
                <span className="block text-xs text-slate-500">{l.description}</span>
              </span>
              <span className="text-right text-xs text-slate-500">
                {l.enabled ? <Badge tone="green">Actif</Badge> : <Badge>Inactif</Badge>}
                <span className="mt-1 block">{l.last ? `Dernier échange : ${l.last.createdAt.toISOString().slice(0, 16).replace("T", " ")}` : "Aucun échange"}</span>
              </span>
            </label>
          ))}
          {isAdmin && <SubmitButton>Enregistrer les liens</SubmitButton>}
        </ActionForm>
      </Card>
      <Card title="Journal de synchronisation" padded={false}>
        {o.logs.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Aucun échange pour l&apos;instant.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Date</th><th>Flux</th><th>Message</th><th className="num">Éléments</th><th>Statut</th></tr></thead>
              <tbody>
                {o.logs.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap text-xs">{l.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                    <td className="whitespace-nowrap text-xs">{APPS[l.source].name.replace("Mizan ", "")} → {APPS[l.target].name.replace("Mizan ", "")}</td>
                    <td>{l.message}</td>
                    <td className="num">{l.count}</td>
                    <td><Badge tone={l.status === "success" ? "green" : l.status === "warning" ? "amber" : "red"}>{l.status === "success" ? "OK" : l.status}</Badge></td>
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
