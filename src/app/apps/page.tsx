import Link from "next/link";
import { ArrowRight, Briefcase, FileCheck2, RefreshCw, Wallet } from "lucide-react";
import { getOrganization, modulesOf, subscriptionOf } from "@/server/accounts";
import { computeAlerts } from "@/server/alerts";
import { factureDashboard, paieDashboard, projetsDashboard } from "@/server/dashboard";
import { syncOverview } from "@/server/sync";
import { pageCtx, currentYear } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { APPS, type AppKey } from "@/lib/nav";
import { Badge, Card } from "@/components/ui";
import { ActionButton } from "@/components/action-form";
import { hubAction } from "@/app/actions/hub";

export const metadata = { title: "Applications" };

const ICON = { facture: FileCheck2, paie: Wallet, projets: Briefcase };
const DESC: Record<AppKey, string> = {
  facture: "Devis, bons de livraison et de sortie, factures, notes d'honoraires, avoirs, achats, stock, journal de vente, TVA.",
  paie: "Salariés, primes, avantages en nature, calcul de la paie, CNSS, IRPP, congés, certificats et déclaration d'employeur.",
  projets: "Opportunités, devis projet, contrats, planification, ressources, temps, dépenses, réels, facturation et rentabilité.",
};

export default async function AppsPage({ searchParams }: { searchParams: Promise<{ inactive?: string }> }) {
  const { s, db } = await pageCtx();
  const { inactive } = await searchParams;
  const org = await getOrganization(db, s);
  const modules = modulesOf(org);
  const sub = subscriptionOf(org);
  const year = currentYear();
  const [f, p, pr, alerts, sync] = await Promise.all([
    factureDashboard(db, s, year, today()),
    paieDashboard(db, s, year, today()),
    projetsDashboard(db, s, today()),
    computeAlerts(db, s, today()),
    syncOverview(db, s),
  ]);
  const kpi: Record<AppKey, [string, string][]> = {
    facture: [["CA HT " + year, formatTND(f.revenueHT)], ["Créances", formatTND(f.receivables)], ["TVA à payer", formatTND(f.vat.payable)]],
    paie: [["Effectif", String(p.headcount)], ["Masse salariale " + year, formatTND(p.totalGross)], ["Coût employeur", formatTND(p.totalCost)]],
    projets: [["Projets actifs", String(pr.activeProjects)], ["Non facturé", formatTND(pr.unbilledTotal)], ["Taux d'occupation", `${pr.avgUtilization} %`]],
  };
  const isAdmin = s.role === "admin";

  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-slate-900">Bonjour {s.name.split(" ")[0]}, choisissez votre application</h1>
        <p className="mt-1 text-sm text-slate-500">
          Offre <strong>{sub.plan}</strong> — trois applications indépendantes, reliées par la synchronisation. Aucun paiement requis.
        </p>
        {inactive && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">L&apos;application « {APPS[inactive as AppKey]?.name} » n&apos;est pas activée pour votre société.</p>}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {(Object.keys(APPS) as AppKey[]).map((k) => {
          const Icon = ICON[k];
          const enabled = modules[k];
          return (
            <div key={k} className={`card flex flex-col overflow-hidden ${enabled ? "" : "opacity-60"}`}>
              <div className="h-2" style={{ background: APPS[k].color }} />
              <div className="flex flex-1 flex-col p-6">
                <div className="mb-3 flex items-center gap-3">
                  <span className="rounded-xl p-2.5 text-white" style={{ background: APPS[k].color }}><Icon size={22} /></span>
                  <div>
                    <h2 className="text-lg font-bold" style={{ color: APPS[k].color }}>{APPS[k].name}</h2>
                    <p className="text-xs italic" style={{ color: APPS[k].accent }}>{APPS[k].tagline}</p>
                  </div>
                </div>
                <p className="mb-4 text-sm text-slate-600">{DESC[k]}</p>
                <dl className="mb-5 space-y-1.5 text-sm">
                  {kpi[k].map(([a, b]) => (
                    <div key={a} className="flex justify-between border-b border-dashed border-slate-100 pb-1"><dt className="text-slate-500">{a}</dt><dd className="font-semibold tabular-nums">{b}</dd></div>
                  ))}
                </dl>
                <div className="mt-auto flex items-center justify-between gap-2">
                  {enabled ? (
                    <Link href={APPS[k].home} aria-label={`Ouvrir ${APPS[k].name}`} className="btn text-white" style={{ background: APPS[k].color }}>Ouvrir <ArrowRight size={16} /></Link>
                  ) : (
                    <Badge>Désactivée</Badge>
                  )}
                  {isAdmin && (
                    <ActionButton action={hubAction} fields={{ op: "module.toggle", module: k, enabled: enabled ? "false" : "true" }} className="btn-ghost text-xs">
                      {enabled ? "Désactiver" : "Activer"}
                    </ActionButton>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card title={`Alertes (${alerts.length})`} actions={<Link href="/alertes" className="text-xs text-brand-700 hover:underline">Tout voir</Link>} padded={false}>
          {alerts.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Rien à signaler 🎉</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {alerts.slice(0, 6).map((a, i) => (
                <li key={i}>
                  <Link href={a.href} className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50">
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.severity === "high" ? "#e11d48" : a.severity === "medium" ? "#f59e0b" : "#94a3b8" }} />
                    <span className="text-sm">
                      <span className="font-medium">{a.title}</span>
                      <span className="block text-xs text-slate-500">{APPS[a.app].name} · {a.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Synchronisation entre applications" actions={<Link href="/synchronisation" className="text-xs text-brand-700 hover:underline">Configurer</Link>}>
          <div className="mb-3 flex items-center gap-2 text-sm text-slate-600">
            <RefreshCw size={16} /> {sync.links.filter((l) => l.enabled).length} / {sync.links.length} liens actifs
          </div>
          <ul className="space-y-1.5 text-sm">
            {sync.logs.slice(0, 5).map((l) => (
              <li key={l.id} className="flex justify-between gap-3">
                <span className="truncate">{l.message}</span>
                <span className="shrink-0 text-xs text-slate-400">{l.createdAt.toISOString().slice(0, 10)}</span>
              </li>
            ))}
            {!sync.logs.length && <li className="text-slate-500">Aucun échange pour l&apos;instant.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
