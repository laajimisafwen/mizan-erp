import { getOrganization, listUsers, modulesOf, subscriptionOf } from "@/server/accounts";
import { documentCounters } from "@/server/sales";
import { listEmployees } from "@/server/payroll";
import { listProjects } from "@/server/projects";
import type { DB } from "@/db";
import type { Session } from "@/lib/session";
import { APPS, type AppKey } from "@/lib/nav";
import { ROLES, fmtDate } from "@/lib/labels";
import { Badge, Card, Field, PageHeader, Progress } from "./ui";
import { ActionButton, ActionForm, SubmitButton } from "./action-form";
import { hubAction } from "@/app/actions/hub";

/** Page « Abonnement » commune aux trois applications (offre gratuite, sans paiement). */
export async function SubscriptionView({ db, s, app }: { db: DB; s: Session; app: AppKey }) {
  const org = await getOrganization(db, s);
  const sub = subscriptionOf(org);
  const modules = modulesOf(org);
  const year = new Date().getFullYear();
  const counters = await documentCounters(db, s, year);
  const employees = (await listEmployees(db, s, true)).length;
  const projects = (await listProjects(db, s)).filter((p) => !["closed", "cancelled"].includes(p.project.status)).length;
  const rows: [string, number, number][] = [
    ["Documents validés en " + year, counters.used, sub.docQuota],
    ["Salariés actifs", employees, sub.employeeQuota],
    ["Projets ouverts", projects, sub.projectQuota],
  ];
  return (
    <>
      <PageHeader title="Abonnement" subtitle={APPS[app].name} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Votre abonnement">
          <table className="w-full text-sm">
            <tbody>
              {[
                ["Référence client", org.id.slice(0, 8).toUpperCase()],
                ["Offre", sub.plan],
                ["Début", fmtDate(sub.startedAt)],
                ["Date d'expiration", "Illimitée"],
                ["Tarif", "Gratuit — aucun moyen de paiement requis"],
              ].map(([k, v]) => (
                <tr key={k} className="border-b border-slate-100">
                  <td className="py-2 text-slate-500">{k}</td>
                  <td className="py-2 text-right font-medium">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-5 space-y-4">
            {rows.map(([label, used, quota]) => (
              <div key={label}>
                <div className="mb-1 flex justify-between text-sm"><span>{label}</span><span className="tabular-nums">{used} / {quota}</span></div>
                <Progress value={(used / quota) * 100} tone={used / quota > 0.9 ? "red" : used / quota > 0.7 ? "amber" : "brand"} />
              </div>
            ))}
          </div>
        </Card>
        <Card title="Applications de votre espace">
          <ul className="space-y-3">
            {(Object.keys(APPS) as AppKey[]).map((k) => (
              <li key={k} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                <span>
                  <span className="block font-semibold" style={{ color: APPS[k].color }}>{APPS[k].name}</span>
                  <span className="text-xs text-slate-500">{APPS[k].tagline}</span>
                </span>
                <span className="flex items-center gap-2">
                  {modules[k] ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                  {s.role === "admin" && (
                    <ActionButton action={hubAction} fields={{ op: "module.toggle", module: k, enabled: modules[k] ? "false" : "true" }} className="btn-ghost text-xs">
                      {modules[k] ? "Désactiver" : "Activer"}
                    </ActionButton>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-slate-500">Chaque application est indépendante ; la synchronisation les relie lorsque plusieurs sont actives.</p>
        </Card>
      </div>
    </>
  );
}

export async function UsersView({ db, s, app }: { db: DB; s: Session; app: AppKey }) {
  const users = await listUsers(db, s);
  return (
    <>
      <PageHeader title="Utilisateurs" subtitle={`Accès partagés aux applications — ${APPS[app].name}`} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          <table className="data-table">
            <thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th><th>Statut</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="font-medium">{u.name}</td>
                  <td>{u.email}</td>
                  <td><Badge tone={u.role === "admin" ? "blue" : "gray"}>{ROLES[u.role]}</Badge></td>
                  <td>{u.active ? <Badge tone="green">Actif</Badge> : <Badge>Inactif</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Nouvel utilisateur">
          {s.role !== "admin" ? (
            <p className="text-sm text-slate-500">Réservé à l&apos;administrateur.</p>
          ) : (
            <ActionForm action={hubAction} hidden={{ op: "user.create" }} resetOnSuccess className="space-y-3">
              <Field label="Nom *"><input name="name" required className="input" /></Field>
              <Field label="E-mail *"><input name="email" type="email" required className="input" /></Field>
              <Field label="Mot de passe initial *"><input name="password" type="password" minLength={8} required className="input" /></Field>
              <Field label="Rôle">
                <select name="role" className="input">{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </Field>
              <p className="text-xs text-slate-500">Administrateur : tout · Comptable : facturation et paie · RH : paie · Chef de projet : projets et approbations · Collaborateur : temps et dépenses.</p>
              <SubmitButton>Créer l&apos;utilisateur</SubmitButton>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}

export const CHANGELOG = [
  { date: "2026-12-16", version: "2.0", items: ["Trois applications indépendantes : Facturation, Paie & RH, Projets", "Synchronisation entre applications et journal des échanges", "Centre d'alertes transverse"] },
  { date: "2026-12-16", version: "2.0", items: ["Facturation : bons de livraison, bons de sortie, notes d'honoraires, bons d'entrée, stock (CMUP), inventaires", "Certificats de retenue, journal de vente, synthèse TVA, clôture d'exercice, numéros initiaux, mise en page"] },
  { date: "2026-12-16", version: "2.0", items: ["Paie : avantages en nature, congés (1 j/mois), journaux, virements, état de caisse", "Déclaration d'employeur (Annexe I + DECEMP) au format du cahier des charges DGI 2025, fichier CNSS"] },
  { date: "2026-12-16", version: "2.0", items: ["Projets : opportunités, devis projet avec estimations par rôle, contrats, listes de prix, ressources et réservations", "Réels (coût / vente non facturée / vente facturée), propositions de facture, ajustement du coût réel de la paie"] },
  { date: "2026-01-01", version: "1.1", items: ["Loi de finances 2026 : CSS des personnes physiques maintenue à 0,5 % en 2026 (1 % en 2027)", "Timbre fiscal des grandes surfaces : 1,500 / 2,000 TND (paramétrable)", "Généralisation de la facture électronique aux prestations de services (TTN)"] },
  { date: "2025-01-01", version: "1.0", items: ["Barème IRPP à 8 tranches (LF 2025)", "CNSS : +0,5 % salarial et patronal (fonds de perte d'emploi) — 9,68 % / 17,07 %"] },
];

export function ChangelogView({ app }: { app: AppKey }) {
  return (
    <>
      <PageHeader title="Historique des mises à jour" subtitle={APPS[app].name} />
      <div className="space-y-4">
        {CHANGELOG.map((c, i) => (
          <Card key={i}>
            <div className="mb-2 flex items-center gap-3">
              <Badge tone="blue">v{c.version}</Badge>
              <span className="text-sm text-slate-500">{fmtDate(c.date)}</span>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm">{c.items.map((x) => <li key={x}>{x}</li>)}</ul>
          </Card>
        ))}
      </div>
    </>
  );
}
