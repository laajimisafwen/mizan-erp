import Link from "next/link";
import { getProject } from "@/server/projects";
import { listEmployees } from "@/server/payroll";
import { orNotFound, pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatPct, formatTND } from "@/lib/money";
import { PROJECT_TRANSITIONS } from "@/lib/project/profitability";
import {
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
import { Card, Empty, Field, KV, PageHeader, Progress, Stat, StatusBadge, Tabs } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { entriesAction, logExpenseAction, logTimeAction, projectAction, saveProjectAction } from "@/app/actions/projects";
import { BudgetChart } from "@/components/charts";

const STATUS_ACTIONS: Record<string, string> = {
  active: "Démarrer / reprendre",
  on_hold: "Suspendre",
  completed: "Terminer",
  closed: "Clôturer",
  cancelled: "Annuler",
};

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const tab = (await searchParams).tab ?? "apercu";
  const { s, db } = await pageCtx();
  const d = await orNotFound(getProject(db, s, id));
  const employees = await listEmployees(db, s, true);
  const { project: p, financials: f } = d;
  const open = ["draft", "active", "on_hold"].includes(p.status);
  const act = (op: string, extra: Record<string, string> = {}) => ({ op, projectId: id, ...extra });
  const href = (t: string) => `/projets/${id}?tab=${t}`;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{p.name} <StatusBadge map={PROJECT_STATUS} value={p.status} /> <StatusBadge map={HEALTH} value={f.health} /></span>}
        subtitle={`${p.code} · ${d.customer?.name ?? "Projet interne"} · ${BILLING_METHOD[p.billingMethod]}`}
        back={{ href: "/projets", label: "Projets" }}
        actions={(PROJECT_TRANSITIONS[p.status] ?? []).map((to) => (
          <ActionButton
            key={to}
            action={projectAction}
            fields={act("status", { to })}
            className={to === "cancelled" ? "btn-danger" : to === "active" || to === "completed" ? "btn-primary" : "btn-secondary"}
            confirm={to === "closed" || to === "cancelled" ? `Confirmer : ${STATUS_ACTIONS[to]} ?` : undefined}
          >
            {STATUS_ACTIONS[to]}
          </ActionButton>
        ))}
      />

      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Avancement" value={formatPct(f.progressPct, 0)} hint={`planifié : ${formatPct(f.plannedProgressPct, 0)}`} />
        <Stat label="Coût réel / budget" value={formatTND(f.actualCost)} hint={`${formatPct(f.budgetConsumedPct, 0)} de ${formatTND(f.budgetCost)}`} tone={f.budgetConsumedPct > 100 ? "bad" : undefined} />
        <Stat label="Revenu reconnu" value={formatTND(f.recognizedRevenue)} hint={`facturé : ${formatTND(f.invoicedHT)}`} />
        <Stat label="À facturer (WIP)" value={formatTND(f.unbilledRevenue)} tone={f.unbilledRevenue > 0 ? "warn" : undefined} />
        <Stat label="Marge brute" value={formatTND(f.grossMargin)} hint={formatPct(f.marginPct)} tone={f.grossMargin >= 0 ? "good" : "bad"} />
      </div>

      <Tabs
        active={tab}
        items={[
          { key: "apercu", label: "Aperçu", href: href("apercu") },
          { key: "taches", label: "Tâches (WBS)", href: href("taches"), count: d.tasks.length },
          { key: "budget", label: "Budget", href: href("budget"), count: d.budget.length },
          { key: "equipe", label: "Équipe", href: href("equipe"), count: d.members.length },
          { key: "temps", label: "Temps", href: href("temps"), count: d.times.length },
          { key: "depenses", label: "Dépenses", href: href("depenses"), count: d.expenses.length },
          { key: "facturation", label: "Facturation", href: href("facturation"), count: d.invoices.length },
        ]}
      />

      {tab === "apercu" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Budget vs réel par catégorie" className="lg:col-span-2">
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
          <Card title="Fiche projet" className="lg:col-span-3">
            <ActionForm action={saveProjectAction} hidden={{ id, customerId: p.customerId }} className="grid gap-3 md:grid-cols-4">
              <Field label="Nom" className="md:col-span-2"><input name="name" className="input" defaultValue={p.name} disabled={!open} /></Field>
              <Field label="Facturation">
                <select name="billingMethod" className="input" defaultValue={p.billingMethod} disabled={!open}>
                  <option value="time_materials">Régie</option><option value="fixed_price">Forfait</option>
                </select>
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

      {tab === "taches" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            {d.tasks.length === 0 ? <Empty>Aucune tâche.</Empty> : (
              <table className="data-table">
                <thead><tr><th>WBS</th><th>Tâche</th><th className="num">Heures prévues</th><th>Dates</th><th className="w-56">Avancement</th></tr></thead>
                <tbody>
                  {d.tasks.map((t) => (
                    <tr key={t.id}>
                      <td className="font-mono text-xs">{t.wbs}</td>
                      <td className="font-medium">{t.name}</td>
                      <td className="num">{t.plannedHours} h</td>
                      <td className="text-xs">{fmtDate(t.startDate)} → {fmtDate(t.endDate)}</td>
                      <td>
                        <Progress value={t.progressPct} />
                        {open ? (
                          <ActionForm action={projectAction} hidden={{ op: "progress", projectId: id, taskId: t.id }} className="mt-1 flex gap-1" inlineMessages>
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
            <Card title="Ajouter une tâche">
              <ActionForm action={projectAction} hidden={act("task")} resetOnSuccess className="space-y-3">
                <Field label="Nom *"><input name="name" required className="input" /></Field>
                <Field label="Heures prévues"><input name="plannedHours" type="number" min={0} className="input" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Début"><input name="startDate" type="date" className="input" /></Field>
                  <Field label="Fin"><input name="endDate" type="date" className="input" /></Field>
                </div>
                <Field label="Responsable">
                  <select name="assigneeId" className="input"><option value="">—</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName}</option>)}</select>
                </Field>
                <SubmitButton>Ajouter</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}

      {tab === "budget" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            {d.budget.length === 0 ? <Empty>Aucune ligne budgétaire.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Catégorie</th><th>Description</th><th className="num">Coût prévu</th><th className="num">Revenu prévu</th><th /></tr></thead>
                <tbody>
                  {d.budget.map((b) => (
                    <tr key={b.id}>
                      <td>{BUDGET_CATEGORY[b.category]}</td>
                      <td>{b.description}</td>
                      <td className="num">{formatTND(b.plannedCost)}</td>
                      <td className="num">{formatTND(b.plannedRevenue)}</td>
                      <td className="num">{open && <ActionButton action={projectAction} fields={act("budget-delete", { lineId: b.id })} className="btn-ghost text-xs text-rose-600">Supprimer</ActionButton>}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold"><td colSpan={2}>Total</td><td className="num">{formatTND(f.budgetCost)}</td><td className="num">{formatTND(f.budgetRevenue)}</td><td /></tr>
                </tbody>
              </table>
            )}
            <div className="border-t border-slate-100 p-5">
              <h3 className="mb-3 text-sm font-semibold">Budget prévisionnel vs réel</h3>
              <table className="data-table">
                <thead><tr><th>Catégorie</th><th className="num">Prévu</th><th className="num">Réel</th><th className="num">Écart</th></tr></thead>
                <tbody>
                  {Object.entries(f.budgetByCategory).map(([k, v]) => (
                    <tr key={k}><td>{BUDGET_CATEGORY[k]}</td><td className="num">{formatTND(v.planned)}</td><td className="num">{formatTND(v.actual)}</td><td className={`num ${v.variance < 0 ? "text-rose-600" : "text-emerald-700"}`}>{formatTND(v.variance)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {open && (
            <Card title="Ajouter une ligne budgétaire">
              <ActionForm action={projectAction} hidden={act("budget")} resetOnSuccess className="space-y-3">
                <Field label="Catégorie">
                  <select name="category" className="input">{Object.entries(BUDGET_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </Field>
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
          <Card padded={false} className="lg:col-span-2">
            {d.members.length === 0 ? <Empty>Aucun membre affecté.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Collaborateur</th><th>Rôle</th><th className="num">Coût horaire</th><th className="num">Prix de vente horaire</th><th className="num">Marge horaire</th></tr></thead>
                <tbody>
                  {d.members.map((m) => (
                    <tr key={m.member.employeeId}>
                      <td className="font-medium">{m.firstName} {m.lastName}</td>
                      <td>{m.member.role}</td>
                      <td className="num">{formatTND(m.member.costRate)}</td>
                      <td className="num">{formatTND(m.member.billRate)}</td>
                      <td className="num">{formatTND(m.member.billRate - m.member.costRate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          {open && (
            <Card title="Affecter un collaborateur">
              <ActionForm action={projectAction} hidden={act("member")} resetOnSuccess className="space-y-3">
                <Field label="Salarié *">
                  <select name="employeeId" required className="input">{employees.map((e) => <option key={e.id} value={e.id}>{e.firstName} {e.lastName} — {e.position ?? ""}</option>)}</select>
                </Field>
                <Field label="Rôle"><input name="role" className="input" placeholder="Consultant fonctionnel" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Coût horaire" hint="vide = fiche salarié"><input name="costRate" inputMode="decimal" className="input" /></Field>
                  <Field label="Prix horaire" hint="vide = fiche salarié"><input name="billRate" inputMode="decimal" className="input" /></Field>
                </div>
                <SubmitButton>Affecter</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}

      {tab === "temps" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            {d.times.length === 0 ? <Empty>Aucune saisie de temps.</Empty> : (
              <ActionForm action={entriesAction} hidden={{ kind: "time" }}>
                <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
                  <SubmitButton name="op" value="submit" className="btn-secondary">Soumettre</SubmitButton>
                  <SubmitButton name="op" value="approve" className="btn-primary">Approuver</SubmitButton>
                  <SubmitButton name="op" value="reject" className="btn-danger">Rejeter</SubmitButton>
                </div>
                <table className="data-table">
                  <thead><tr><th /><th>Date</th><th>Collaborateur</th><th>Description</th><th className="num">Heures</th><th className="num">Valeur</th><th>Statut</th></tr></thead>
                  <tbody>
                    {d.times.map(({ entry: t, firstName, lastName }) => (
                      <tr key={t.id}>
                        <td><input type="checkbox" name="ids" value={t.id} aria-label="Sélection" /></td>
                        <td>{fmtDate(t.date)}</td>
                        <td>{firstName} {lastName}</td>
                        <td className="text-xs">{t.description ?? "—"} {!t.billable && <span className="text-slate-400">(non facturable)</span>}</td>
                        <td className="num">{t.hours}</td>
                        <td className="num">{formatTND(t.hours * (t.billable ? t.billRate : 0), false)}</td>
                        <td><StatusBadge map={ENTRY_STATUS} value={t.status} />{t.invoiceId && <span className="ml-1 text-xs text-emerald-700">facturé</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ActionForm>
            )}
          </Card>
          <Card title="Saisir du temps">
            {p.status !== "active" ? <p className="text-sm text-slate-500">Le projet doit être « En cours » pour saisir des temps.</p> : (
              <ActionForm action={logTimeAction} hidden={{ projectId: id }} resetOnSuccess className="space-y-3">
                <Field label="Collaborateur *">
                  <select name="employeeId" required className="input">{d.members.map((m) => <option key={m.member.employeeId} value={m.member.employeeId}>{m.firstName} {m.lastName}</option>)}</select>
                </Field>
                <Field label="Tâche">
                  <select name="taskId" className="input"><option value="">—</option>{d.tasks.map((t) => <option key={t.id} value={t.id}>{t.wbs} {t.name}</option>)}</select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
                  <Field label="Heures *"><input name="hours" type="number" step="0.25" min="0.25" max="24" required className="input" /></Field>
                </div>
                <Field label="Description"><input name="description" className="input" /></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked /> Facturable</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="submit" defaultChecked /> Soumettre pour approbation</label>
                <SubmitButton>Enregistrer</SubmitButton>
              </ActionForm>
            )}
          </Card>
        </div>
      )}

      {tab === "depenses" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card padded={false} className="lg:col-span-2">
            {d.expenses.length === 0 ? <Empty>Aucune dépense.</Empty> : (
              <ActionForm action={entriesAction} hidden={{ kind: "expense" }}>
                <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
                  <SubmitButton name="op" value="submit" className="btn-secondary">Soumettre</SubmitButton>
                  <SubmitButton name="op" value="approve" className="btn-primary">Approuver</SubmitButton>
                  <SubmitButton name="op" value="reject" className="btn-danger">Rejeter</SubmitButton>
                </div>
                <table className="data-table">
                  <thead><tr><th /><th>Date</th><th>Catégorie</th><th>Description</th><th className="num">Montant</th><th>Statut</th></tr></thead>
                  <tbody>
                    {d.expenses.map((e) => (
                      <tr key={e.id}>
                        <td><input type="checkbox" name="ids" value={e.id} aria-label="Sélection" /></td>
                        <td>{fmtDate(e.date)}</td>
                        <td>{BUDGET_CATEGORY[e.category]}</td>
                        <td className="text-xs">{e.description}{e.billable && e.markupPct > 0 && <span className="text-slate-400"> (+{e.markupPct} %)</span>}</td>
                        <td className="num">{formatTND(e.amount, false)}</td>
                        <td><StatusBadge map={ENTRY_STATUS} value={e.status} />{e.invoiceId && <span className="ml-1 text-xs text-emerald-700">facturé</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ActionForm>
            )}
          </Card>
          <Card title="Saisir une dépense">
            {p.status !== "active" ? <p className="text-sm text-slate-500">Le projet doit être « En cours ».</p> : (
              <ActionForm action={logExpenseAction} hidden={{ projectId: id }} resetOnSuccess className="space-y-3">
                <Field label="Catégorie">
                  <select name="category" className="input"><option value="expense">Frais</option><option value="material">Matériel</option><option value="subcontract">Sous-traitance</option></select>
                </Field>
                <Field label="Description *"><input name="description" required className="input" /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
                  <Field label="Montant HT *"><input name="amount" inputMode="decimal" required className="input" /></Field>
                </div>
                <Field label="Majoration refacturation (%)"><input name="markupPct" type="number" min={0} className="input" defaultValue={0} /></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked /> Refacturable au client</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="submit" defaultChecked /> Soumettre pour approbation</label>
                <SubmitButton>Enregistrer</SubmitButton>
              </ActionForm>
            )}
          </Card>
        </div>
      )}

      {tab === "facturation" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {p.billingMethod === "fixed_price" ? (
              <Card title={`Jalons de facturation — contrat ${formatTND(p.contractValue)}`} padded={false}>
                {d.milestones.length === 0 ? <Empty>Aucun jalon.</Empty> : (
                  <table className="data-table">
                    <thead><tr><th>Jalon</th><th>Échéance</th><th className="num">Montant HT</th><th>Statut</th><th /></tr></thead>
                    <tbody>
                      {d.milestones.map((m) => (
                        <tr key={m.id}>
                          <td className="font-medium">{m.name}</td>
                          <td>{fmtDate(m.dueDate)}</td>
                          <td className="num">{formatTND(m.amount)}</td>
                          <td><StatusBadge map={MILESTONE_STATUS} value={m.status} /></td>
                          <td className="num">
                            {m.status === "pending" && <ActionButton action={projectAction} fields={act("milestone-ready", { milestoneId: m.id })}>Prêt à facturer</ActionButton>}
                            {m.status === "ready" && <ActionButton action={projectAction} fields={act("milestone-invoice", { milestoneId: m.id })} className="btn-primary">Facturer</ActionButton>}
                            {m.invoiceId && <Link href={`/ventes/document/${m.invoiceId}`} className="text-xs text-brand-700 hover:underline">Voir la facture</Link>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            ) : (
              <Card title="Facturation au temps passé">
                <p className="mb-3 text-sm text-slate-600">
                  Montant facturable non facturé : <strong>{formatTND(f.unbilledRevenue)}</strong> (temps et dépenses approuvés, facturables).
                </p>
                <ActionForm action={projectAction} hidden={act("invoice-tm")} className="flex flex-wrap items-end gap-3">
                  <Field label="Facturer jusqu'au"><input name="upTo" type="date" className="input" defaultValue={today()} /></Field>
                  <SubmitButton>Générer la facture brouillon</SubmitButton>
                </ActionForm>
              </Card>
            )}
            <Card title="Documents du projet" padded={false}>
              {d.invoices.length === 0 ? <Empty>Aucun document.</Empty> : (
                <table className="data-table">
                  <thead><tr><th>Document</th><th>Date</th><th>Statut</th><th className="num">HT</th><th className="num">TTC</th></tr></thead>
                  <tbody>
                    {d.invoices.map((i) => (
                      <tr key={i.id}>
                        <td><Link href={`/ventes/document/${i.id}`} className="text-brand-700 hover:underline">{TYPE_LABEL[i.type]} {i.number ?? "(brouillon)"}</Link></td>
                        <td>{fmtDate(i.issueDate)}</td>
                        <td><StatusBadge map={DOC_STATUS} value={i.status} /></td>
                        <td className="num">{formatTND(i.totalHT)}</td>
                        <td className="num">{formatTND(i.totalTTC)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
          {p.billingMethod === "fixed_price" && open && (
            <Card title="Ajouter un jalon">
              <ActionForm action={projectAction} hidden={act("milestone")} resetOnSuccess className="space-y-3">
                <Field label="Nom *"><input name="name" required className="input" placeholder="Recette validée" /></Field>
                <Field label="Montant HT *"><input name="amount" inputMode="decimal" required className="input" /></Field>
                <Field label="Échéance"><input name="dueDate" type="date" className="input" /></Field>
                <SubmitButton>Ajouter</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
