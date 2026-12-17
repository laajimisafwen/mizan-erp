import Link from "next/link";
import { getProject } from "@/server/projects";
import { listEmployees } from "@/server/payroll";
import { listExpenseCategories, listRoles } from "@/server/pricing";
import { listSkills } from "@/server/resources";
import { listActuals } from "@/server/actuals";
import { orNotFound, pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatPct, formatTND } from "@/lib/money";
import { PROJECT_TRANSITIONS } from "@/lib/project/profitability";
import {
  ACTUAL_CLASS,
  ACTUAL_TYPE,
  BILLING_METHOD,
  BUDGET_CATEGORY,
  DOC_STATUS,
  ENTRY_STATUS,
  fmtDate,
  HEALTH,
  MILESTONE_STATUS,
  PROJECT_STATUS,
  TYPE_LABEL,
} from "@/lib/labels";
import { Badge, Card, Empty, Field, KV, PageHeader, Progress, Stat, StatusBadge, Tabs } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";
import { BudgetChart } from "@/components/charts";

const STATUS_ACTIONS: Record<string, string> = {
  active: "Démarrer / reprendre",
  on_hold: "Suspendre",
  completed: "Terminer",
  closed: "Clôturer",
  cancelled: "Annuler",
};

function days(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const tab = (await searchParams).tab ?? "apercu";
  const { s, db } = await pageCtx();
  const d = await orNotFound(getProject(db, s, id));
  const [employees, roles, expCats, skills, actuals] = await Promise.all([
    listEmployees(db, s, true),
    listRoles(db, s),
    listExpenseCategories(db, s),
    listSkills(db, s),
    tab === "reels" || tab === "facturation" ? listActuals(db, s, id) : Promise.resolve([]),
  ]);
  const { project: p, financials: f, actuals: a } = d;
  const open = ["draft", "active", "on_hold"].includes(p.status);
  const act = (op: string, extra: Record<string, string> = {}) => ({ op, projectId: id, ...extra });
  const href = (t: string) => `/projets/projets/${id}?tab=${t}`;
  const roleName = (rid: string | null) => roles.find((r) => r.id === rid)?.name;
  const empName = (eid: string | null) => {
    const e = employees.find((x) => x.id === eid);
    return e ? `${e.firstName} ${e.lastName}` : "—";
  };
  const unbilled = actuals.filter((x) => x.a.type === "unbilled_sales" && !x.a.reversed && !x.a.invoiceId);

  // Gantt : bornes du planning
  const dated = d.tasks.filter((t) => t.startDate && t.endDate);
  const gStart = p.startDate ?? dated.map((t) => t.startDate!).sort()[0];
  const gEnd = p.endDate ?? dated.map((t) => t.endDate!).sort().at(-1);
  const span = gStart && gEnd ? Math.max(1, days(gStart, gEnd) + 1) : 0;
  const todayPos = gStart && span ? Math.min(100, Math.max(0, (days(gStart, today()) / span) * 100)) : null;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{p.name} <StatusBadge map={PROJECT_STATUS} value={p.status} /> <StatusBadge map={HEALTH} value={f.health} /></span>}
        subtitle={`${p.code} · ${d.customer?.name ?? "Projet interne"} · ${BILLING_METHOD[p.billingMethod]}`}
        back={{ href: "/projets/projets", label: "Projets" }}
        actions={(PROJECT_TRANSITIONS[p.status] ?? []).map((to) => (
          <ActionButton
            key={to}
            action={projetsAction}
            fields={act("project.status", { to })}
            className={to === "cancelled" ? "btn-danger" : to === "active" || to === "completed" ? "btn-primary" : "btn-secondary"}
            confirm={to === "closed" || to === "cancelled" ? `Confirmer : ${STATUS_ACTIONS[to]} ?` : undefined}
          >
            {STATUS_ACTIONS[to]}
          </ActionButton>
        ))}
      />

      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Avancement" value={formatPct(f.progressPct, 0)} hint={`planifié : ${formatPct(f.plannedProgressPct, 0)}`} />
        <Stat label="Coût réel / budget" value={formatTND(f.actualCost)} hint={`${formatPct(f.budgetConsumedPct, 0)} de ${formatTND(f.budgetCost)}`} tone={f.budgetConsumedPct > 100 ? "bad" : undefined} />
        <Stat label="Revenu reconnu" value={formatTND(f.recognizedRevenue)} />
        <Stat label="Facturé (réels)" value={formatTND(a.billed)} tone="good" />
        <Stat label="Non facturé" value={formatTND(a.unbilled)} tone={a.unbilled > 0 ? "warn" : undefined} />
        <Stat label="Marge brute" value={formatTND(f.grossMargin)} hint={formatPct(f.marginPct)} tone={f.grossMargin >= 0 ? "good" : "bad"} />
      </div>

      <Tabs
        active={tab}
        items={[
          { key: "apercu", label: "Aperçu", href: href("apercu") },
          { key: "planification", label: "Planification", href: href("planification"), count: d.tasks.length },
          { key: "budget", label: "Budget", href: href("budget"), count: d.budget.length },
          { key: "equipe", label: "Équipe & ressources", href: href("equipe"), count: d.members.length },
          { key: "temps", label: "Temps", href: href("temps"), count: d.times.length },
          { key: "depenses", label: "Dépenses", href: href("depenses"), count: d.expenses.length },
          { key: "facturation", label: "Facturation", href: href("facturation"), count: d.invoices.length },
          { key: "reels", label: "Réels", href: href("reels") },
        ]}
      />

      {tab === "apercu" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Budget prévisionnel vs réel par catégorie" className="lg:col-span-2">
            <BudgetChart data={Object.entries(f.budgetByCategory).map(([k, v]) => ({ label: BUDGET_CATEGORY[k], planned: v.planned, actual: v.actual }))} />
          </Card>
          <Card title="Valeur acquise (EVM)">
            <KV
              items={[
                ["Valeur planifiée (PV)", formatTND(f.plannedValue)],
                ["Valeur acquise (EV)", formatTND(f.earnedValue)],
                ["Coût réel (AC)", formatTND(f.actualCost)],
                ["CPI (performance coûts)", f.cpi ?? "—"],
                ["SPI (performance délais)", f.spi ?? "—"],
                ["Estimation à terminaison", formatTND(f.estimateAtCompletion)],
                ["Heures approuvées", `${f.approvedHours} h`],
                ["Taux facturable", formatPct(f.utilizationPct)],
              ]}
            />
          </Card>
          <Card title="Comptabilisation des coûts et revenus">
            <KV
              items={[
                ["Coût temps", formatTND(a.costTime)],
                ["Coût dépenses", formatTND(a.costExpense)],
                ["Ajustement paie (synchro)", formatTND(a.payrollAdjustment)],
                ["Coût total comptabilisé", <strong key="c">{formatTND(a.cost)}</strong>],
                ["Ventes non facturées", formatTND(a.unbilled)],
                ["Ventes facturées", formatTND(a.billed)],
              ]}
            />
          </Card>
          <Card title="Fiche projet" className="lg:col-span-2">
            <ActionForm action={projetsAction} hidden={{ op: "project.save", id, customerId: p.customerId }} className="grid gap-3 md:grid-cols-4">
              <Field label="Nom" className="md:col-span-2"><input name="name" className="input" defaultValue={p.name} disabled={!open} /></Field>
              <Field label="Facturation">
                <select name="billingMethod" className="input" defaultValue={p.billingMethod} disabled={!open}><option value="time_materials">Régie</option><option value="fixed_price">Forfait</option></select>
              </Field>
              <Field label="Montant du contrat HT"><input name="contractValue" className="input" defaultValue={p.contractValue} disabled={!open} /></Field>
              <Field label="Début"><input name="startDate" type="date" className="input" defaultValue={p.startDate ?? ""} disabled={!open} /></Field>
              <Field label="Fin"><input name="endDate" type="date" className="input" defaultValue={p.endDate ?? ""} disabled={!open} /></Field>
              <Field label="Description" className="md:col-span-2"><input name="description" className="input" defaultValue={p.description ?? ""} disabled={!open} /></Field>
              {open && <div><SubmitButton className="btn-secondary">Enregistrer</SubmitButton></div>}
            </ActionForm>
          </Card>
        </div>
      )}

      {tab === "planification" && (
        <div className="space-y-6">
          <Card title="Diagramme de Gantt" actions={gStart && gEnd ? <span className="text-xs text-slate-500">{fmtDate(gStart)} → {fmtDate(gEnd)}</span> : null}>
            {!span || !dated.length ? <Empty>Ajoutez des tâches datées (et les dates du projet) pour afficher le Gantt.</Empty> : (
              <div className="relative space-y-1.5">
                {todayPos !== null && <div className="pointer-events-none absolute inset-y-0 w-px bg-rose-400" style={{ left: `calc(12rem + (100% - 12rem) * ${todayPos / 100})` }} title="Aujourd'hui" />}
                {d.tasks.map((t) => {
                  if (!t.startDate || !t.endDate) return null;
                  const left = (days(gStart!, t.startDate) / span) * 100;
                  const width = Math.max(1.5, ((days(t.startDate, t.endDate) + 1) / span) * 100);
                  return (
                    <div key={t.id} className="flex items-center gap-2 text-xs">
                      <span className="w-48 shrink-0 truncate"><span className="font-mono text-slate-400">{t.wbs}</span> {t.name}</span>
                      <div className="relative h-6 flex-1 rounded bg-slate-50">
                        <div className="absolute top-0 h-6 overflow-hidden rounded bg-brand-200" style={{ left: `${left}%`, width: `${width}%` }} title={`${fmtDate(t.startDate)} → ${fmtDate(t.endDate)}`}>
                          <div className="h-full bg-brand-600" style={{ width: `${t.progressPct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card padded={false} className="lg:col-span-2">
              {d.tasks.length === 0 ? <Empty>Aucune tâche.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>WBS</th><th>Tâche</th><th>Rôle / ressource</th><th className="num">Heures</th><th>Dates</th><th className="w-48">Avancement</th></tr></thead>
                  <tbody>
                    {d.tasks.map((t) => (
                      <tr key={t.id}>
                        <td className="font-mono text-xs">{t.wbs}</td>
                        <td className="font-medium">{t.name}{t.predecessorId && <span className="block text-[11px] text-slate-400">après {d.tasks.find((x) => x.id === t.predecessorId)?.wbs}</span>}</td>
                        <td className="text-xs">{roleName(t.roleId) ?? "—"}<span className="block text-slate-500">{t.assigneeId ? empName(t.assigneeId) : ""}</span></td>
                        <td className="num">{t.plannedHours} h</td>
                        <td className="text-xs">{fmtDate(t.startDate)} → {fmtDate(t.endDate)}</td>
                        <td>
                          <Progress value={t.progressPct} />
                          {open ? (
                            <ActionForm action={projetsAction} hidden={act("task.progress", { taskId: t.id })} className="mt-1 flex gap-1" inlineMessages>
                              <input name="progressPct" type="number" min={0} max={100} defaultValue={t.progressPct} className="input py-1" aria-label="Avancement %" />
                              <SubmitButton className="btn-secondary py-1">%</SubmitButton>
                            </ActionForm>
                          ) : <span className="text-xs">{t.progressPct} %</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
            {open && (
              <Card title="Nouvelle tâche">
                <ActionForm action={projetsAction} hidden={act("task.add")} resetOnSuccess className="space-y-3">
                  <Field label="Nom *"><input name="name" required className="input" /></Field>
                  <Field label="Heures prévues"><input name="plannedHours" type="number" min={0} className="input" /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Début"><input name="startDate" type="date" className="input" /></Field>
                    <Field label="Fin"><input name="endDate" type="date" className="input" /></Field>
                  </div>
                  <Field label="Prédécesseur (fin → début)"><select name="predecessorId" className="input"><option value="">—</option>{d.tasks.map((t) => <option key={t.id} value={t.id}>{t.wbs} {t.name}</option>)}</select></Field>
                  <Field label="Rôle"><select name="roleId" className="input"><option value="">—</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
                  <Field label="Ressource"><select name="assigneeId" className="input"><option value="">—</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}</select></Field>
                  <SubmitButton>Ajouter</SubmitButton>
                </ActionForm>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === "budget" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            <table className="data-table">
              <thead><tr><th>Catégorie</th><th className="num">Budget</th><th className="num">Réel</th><th className="num">Écart</th><th className="w-40">Consommation</th></tr></thead>
              <tbody>
                {Object.entries(f.budgetByCategory).map(([k, v]) => (
                  <tr key={k}><td>{BUDGET_CATEGORY[k]}</td><td className="num">{formatTND(v.planned, false)}</td><td className="num">{formatTND(v.actual, false)}</td><td className={`num ${v.variance < 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatTND(v.variance, false)}</td><td><Progress value={v.planned ? (v.actual / v.planned) * 100 : 0} tone={v.actual > v.planned ? "red" : "brand"} /></td></tr>
                ))}
                <tr className="bg-slate-50 font-semibold"><td>Total</td><td className="num">{formatTND(f.budgetCost, false)}</td><td className="num">{formatTND(f.actualCost, false)}</td><td className="num">{formatTND(f.costVariance, false)}</td><td /></tr>
              </tbody>
            </table>
            <div className="border-t border-slate-100">
              {d.budget.length === 0 ? <Empty>Aucune ligne budgétaire.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Ligne</th><th>Catégorie</th><th className="num">Coût prévu</th><th className="num">Revenu prévu</th><th /></tr></thead>
                  <tbody>{d.budget.map((b) => (
                    <tr key={b.id}><td>{b.description}</td><td>{BUDGET_CATEGORY[b.category]}</td><td className="num">{formatTND(b.plannedCost, false)}</td><td className="num">{formatTND(b.plannedRevenue, false)}</td>
                      <td className="num">{open && <ActionButton action={projetsAction} fields={act("budget.delete", { lineId: b.id })} className="btn-ghost text-xs text-rose-600" confirm="Supprimer cette ligne ?">Supprimer</ActionButton>}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </div>
          </Card>
          {open && (
            <Card title="Nouvelle ligne budgétaire">
              <ActionForm action={projetsAction} hidden={act("budget.add")} resetOnSuccess className="space-y-3">
                <Field label="Catégorie"><select name="category" className="input">{Object.entries(BUDGET_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <Field label="Description *"><input name="description" required className="input" /></Field>
                <Field label="Coût prévu (TND)"><input name="plannedCost" inputMode="decimal" required className="input" /></Field>
                <Field label="Revenu prévu (TND)"><input name="plannedRevenue" inputMode="decimal" className="input" /></Field>
                <SubmitButton>Ajouter</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}

      {tab === "equipe" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card title="Équipe projet" padded={false}>
              {d.members.length === 0 ? <Empty>Aucune ressource affectée.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Ressource</th><th>Rôle</th><th className="num">Coût / h</th><th className="num">Prix / h</th></tr></thead>
                  <tbody>{d.members.map((m) => (
                    <tr key={m.member.employeeId}><td>{m.firstName} {m.lastName}</td><td>{roleName(m.member.roleId) ?? m.member.role}</td><td className="num">{formatTND(m.member.costRate, false)}</td><td className="num">{formatTND(m.member.billRate, false)}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </Card>
            <Card title="Demandes de ressources" padded={false} actions={<Link href="/projets/ressources/demandes" className="text-xs text-brand-700">Rechercher / réserver →</Link>}>
              {d.requests.length === 0 ? <Empty>Aucune demande.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Rôle</th><th className="num">Heures</th><th>Période</th><th>Statut</th></tr></thead>
                  <tbody>{d.requests.map(({ r, roleName: rn }) => (
                    <tr key={r.id}><td>{rn ?? "—"}</td><td className="num">{r.hours}</td><td className="text-xs">{fmtDate(r.startDate)} → {fmtDate(r.endDate)}</td><td>{r.status === "open" ? <Badge tone="amber">Ouverte</Badge> : r.status === "fulfilled" ? <Badge tone="green">Pourvue</Badge> : <Badge>Annulée</Badge>}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </Card>
            <Card title="Réservations" padded={false}>
              {d.bookings.length === 0 ? <Empty>Aucune réservation.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Ressource</th><th>Période</th><th className="num">h / jour</th><th>Type</th></tr></thead>
                  <tbody>{d.bookings.map(({ b, firstName, lastName }) => (
                    <tr key={b.id}><td>{firstName} {lastName}</td><td className="text-xs">{fmtDate(b.startDate)} → {fmtDate(b.endDate)}</td><td className="num">{b.hoursPerDay}</td><td>{b.status === "hard" ? <Badge tone="green">Ferme</Badge> : <Badge>Provisoire</Badge>}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </Card>
          </div>
          {open && (
            <div className="space-y-6">
              <Card title="Affecter une ressource">
                <ActionForm action={projetsAction} hidden={act("member.add")} resetOnSuccess className="space-y-3">
                  <Field label="Salarié (synchro Paie) *"><select name="employeeId" required className="input">{employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} — {e.position ?? ""}</option>)}</select></Field>
                  <Field label="Rôle" hint="tarifs repris des listes de prix"><select name="roleId" className="input"><option value="">—</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Coût / h" hint="vide = automatique"><input name="costRate" inputMode="decimal" className="input" /></Field>
                    <Field label="Prix / h" hint="vide = automatique"><input name="billRate" inputMode="decimal" className="input" /></Field>
                  </div>
                  <SubmitButton>Affecter</SubmitButton>
                </ActionForm>
              </Card>
              <Card title="Demander une ressource">
                <ActionForm action={projetsAction} hidden={act("request.create")} resetOnSuccess className="space-y-3">
                  <Field label="Rôle"><select name="roleId" className="input"><option value="">—</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
                  <Field label="Compétence"><select name="skillId" className="input"><option value="">—</option>{skills.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
                  <Field label="Heures *"><input name="hours" inputMode="decimal" required className="input" /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Du"><input name="startDate" type="date" required className="input" defaultValue={p.startDate ?? today()} /></Field>
                    <Field label="Au"><input name="endDate" type="date" required className="input" defaultValue={p.endDate ?? today()} /></Field>
                  </div>
                  <SubmitButton>Créer la demande</SubmitButton>
                </ActionForm>
              </Card>
            </div>
          )}
        </div>
      )}

      {tab === "temps" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            {d.times.length === 0 ? <Empty>Aucune saisie de temps.</Empty> : (
              <ActionForm action={projetsAction} hidden={{ op: "entries", kind: "time" }}>
                <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
                  <SubmitButton name="action" value="submit" className="btn-secondary">Soumettre</SubmitButton>
                  <SubmitButton name="action" value="approve" className="btn-primary">Approuver</SubmitButton>
                  <SubmitButton name="action" value="reject" className="btn-danger">Rejeter</SubmitButton>
                </div>
                <table className="data-table">
                  <thead><tr><th className="w-8" /><th>Date</th><th>Ressource</th><th>Description</th><th className="num">Heures</th><th className="num">Coût</th><th className="num">Vente</th><th>Statut</th></tr></thead>
                  <tbody>{d.times.map(({ entry: t, firstName, lastName }) => (
                    <tr key={t.id}><td>{!t.invoiceId && t.status !== "approved" && <input type="checkbox" name="ids" value={t.id} aria-label="Sélection" />}</td><td>{fmtDate(t.date)}</td><td>{firstName} {lastName}</td><td className="text-xs">{t.description ?? "—"}{!t.billable && <Badge>non facturable</Badge>}</td><td className="num">{t.hours}</td><td className="num">{formatTND(t.hours * t.costRate, false)}</td><td className="num">{t.billable ? formatTND(t.hours * t.billRate, false) : "—"}</td><td><StatusBadge map={ENTRY_STATUS} value={t.status} />{t.invoiceId && <Badge tone="green">facturé</Badge>}</td></tr>
                  ))}</tbody>
                </table>
              </ActionForm>
            )}
          </Card>
          {open && (
            <Card title="Saisir du temps" actions={<Link href="/projets/temps" className="text-xs text-brand-700">Feuille hebdo →</Link>}>
              <ActionForm action={projetsAction} hidden={act("time.log")} resetOnSuccess className="space-y-3">
                <Field label="Ressource *"><select name="employeeId" required className="input">{d.members.map((m) => <option key={m.member.employeeId} value={m.member.employeeId}>{m.firstName} {m.lastName}</option>)}</select></Field>
                <Field label="Tâche"><select name="taskId" className="input"><option value="">—</option>{d.tasks.map((t) => <option key={t.id} value={t.id}>{t.wbs} {t.name}</option>)}</select></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
                  <Field label="Heures *"><input name="hours" type="number" step="0.25" min="0.25" max="24" required className="input" /></Field>
                </div>
                <Field label="Description"><input name="description" className="input" /></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked /> Facturable</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="submit" defaultChecked /> Soumettre pour approbation</label>
                <SubmitButton>Enregistrer</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}

      {tab === "depenses" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            {d.expenses.length === 0 ? <Empty>Aucune dépense.</Empty> : (
              <ActionForm action={projetsAction} hidden={{ op: "entries", kind: "expense" }}>
                <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
                  <SubmitButton name="action" value="submit" className="btn-secondary">Soumettre</SubmitButton>
                  <SubmitButton name="action" value="approve" className="btn-primary">Approuver</SubmitButton>
                  <SubmitButton name="action" value="reject" className="btn-danger">Rejeter</SubmitButton>
                </div>
                <table className="data-table">
                  <thead><tr><th className="w-8" /><th>Date</th><th>Description</th><th>Catégorie</th><th className="num">Montant</th><th className="num">Refacturé</th><th>Statut</th></tr></thead>
                  <tbody>{d.expenses.map((e) => (
                    <tr key={e.id}><td>{!e.invoiceId && e.status !== "approved" && <input type="checkbox" name="ids" value={e.id} aria-label="Sélection" />}</td><td>{fmtDate(e.date)}</td><td>{e.description}{e.reimbursable && <span className="block text-[11px] text-sky-700">↻ remboursé en paie à {empName(e.employeeId)}</span>}</td><td className="text-xs">{expCats.find((c) => c.id === e.categoryId)?.name ?? BUDGET_CATEGORY[e.category]}</td><td className="num">{formatTND(e.amount, false)}</td><td className="num">{e.billable ? formatTND(e.amount * (1 + e.markupPct / 100), false) : "—"}</td><td><StatusBadge map={ENTRY_STATUS} value={e.status} /></td></tr>
                  ))}</tbody>
                </table>
              </ActionForm>
            )}
          </Card>
          {open && (
            <Card title="Nouvelle dépense">
              <ActionForm action={projetsAction} hidden={act("expense.log")} resetOnSuccess className="space-y-3">
                <Field label="Catégorie de dépense"><select name="categoryId" className="input"><option value="">— (frais divers)</option>{expCats.map((c) => <option key={c.id} value={c.id}>{c.name} (+{c.defaultMarkupPct} %)</option>)}</select></Field>
                <Field label="Description *"><input name="description" required className="input" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
                  <Field label="Montant HT *"><input name="amount" inputMode="decimal" required className="input" /></Field>
                </div>
                <Field label="Avancée par"><select name="employeeId" className="input"><option value="">— (payée par la société)</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}</select></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reimbursable" /> À rembourser sur le bulletin de paie</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked /> Refacturable au client</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="submit" defaultChecked /> Soumettre pour approbation</label>
                <SubmitButton>Enregistrer</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}

      {tab === "facturation" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card title="Ventes non facturées → proposition de facture" padded={false}>
              {unbilled.length === 0 ? <Empty>Rien à facturer : approuvez du temps, des dépenses ou marquez un jalon prêt.</Empty> : (
                <ActionForm action={projetsAction} hidden={act("proposal.create")}>
                  <table className="data-table">
                    <thead><tr><th className="w-8" /><th>Date</th><th>Origine</th><th>Description</th><th className="num">Qté</th><th className="num">Montant HT</th></tr></thead>
                    <tbody>{unbilled.map(({ a: x }) => (
                      <tr key={x.id}><td><input type="checkbox" name="ids" value={x.id} defaultChecked aria-label="Inclure" /></td><td>{fmtDate(x.date)}</td><td>{ACTUAL_CLASS[x.transactionClass]}</td><td className="text-xs">{x.description}</td><td className="num">{x.quantity}</td><td className="num">{formatTND(x.amount, false)}</td></tr>
                    ))}</tbody>
                  </table>
                  <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 p-3">
                    <Field label="TVA"><select name="vatRate" className="input w-28" defaultValue="19">{[19, 13, 7, 0].map((r) => <option key={r} value={r}>{r} %</option>)}</select></Field>
                    <SubmitButton>Créer la facture brouillon (Facturation)</SubmitButton>
                  </div>
                </ActionForm>
              )}
            </Card>
            <Card title="Jalons de facturation" padded={false}>
              {d.milestones.length === 0 ? <Empty>Aucun jalon.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Jalon</th><th>Échéance</th><th className="num">Montant HT</th><th>Statut</th><th /></tr></thead>
                  <tbody>{d.milestones.map((m) => (
                    <tr key={m.id}><td>{m.name}</td><td>{fmtDate(m.dueDate)}</td><td className="num">{formatTND(m.amount, false)}</td><td><StatusBadge map={MILESTONE_STATUS} value={m.status} /></td>
                      <td className="num">{m.status === "pending" && open && <ActionButton action={projetsAction} fields={act("milestone.ready", { milestoneId: m.id })} className="btn-secondary text-xs">Prêt à facturer</ActionButton>}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </Card>
            <Card title="Factures du projet (application Facturation)" padded={false}>
              {d.invoices.length === 0 ? <Empty>Aucune facture.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Document</th><th>Date</th><th>Statut</th><th className="num">HT</th><th className="num">TTC</th></tr></thead>
                  <tbody>{d.invoices.map((i) => (
                    <tr key={i.id}><td><Link href={`/facture/document/${i.id}`} className="text-brand-700 hover:underline">{TYPE_LABEL[i.type]} {i.number ?? "(brouillon)"}</Link></td><td>{fmtDate(i.issueDate)}</td><td><StatusBadge map={DOC_STATUS} value={i.status} /></td><td className="num">{formatTND(i.totalHT, false)}</td><td className="num">{formatTND(i.totalTTC, false)}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </Card>
          </div>
          {open && (
            <Card title="Nouveau jalon">
              <ActionForm action={projetsAction} hidden={act("milestone.add")} resetOnSuccess className="space-y-3">
                <Field label="Nom *"><input name="name" required className="input" placeholder="Recette validée" /></Field>
                <Field label="Montant HT *"><input name="amount" inputMode="decimal" required className="input" /></Field>
                <Field label="Échéance"><input name="dueDate" type="date" className="input" /></Field>
                <SubmitButton>Ajouter</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}

      {tab === "reels" && (
        <Card title="Journal des réels du projet" padded={false}>
          {actuals.length === 0 ? <Empty>Aucun réel comptabilisé.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Date</th><th>Type</th><th>Classe</th><th>Description</th><th className="num">Qté</th><th className="num">P.U.</th><th className="num">Montant</th><th>Facture</th></tr></thead>
              <tbody>{actuals.map(({ a: x, invoiceNumber }) => (
                <tr key={x.id} className={x.reversed ? "opacity-50 line-through" : ""}><td>{fmtDate(x.date)}</td><td><StatusBadge map={ACTUAL_TYPE} value={x.type} /></td><td>{ACTUAL_CLASS[x.transactionClass]}</td><td className="text-xs">{x.description}</td><td className="num">{x.quantity}</td><td className="num">{formatTND(x.unitPrice, false)}</td><td className={`num font-medium ${x.amount < 0 ? "text-rose-700" : ""}`}>{formatTND(x.amount, false)}</td><td>{x.invoiceId ? <Link className="text-xs text-brand-700 hover:underline" href={`/facture/document/${x.invoiceId}`}>{invoiceNumber ?? "brouillon"}</Link> : "—"}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      )}
    </>
  );
}
