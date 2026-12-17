import { beforeAll, describe, expect, it } from "vitest";
import { createTenant, createTestDb } from "../helpers/db";
import type { DB } from "@/db";
import type { Ctx } from "@/server/core";
import { createCustomer } from "@/server/catalog";
import { createEmployee, createPayrollRun, getPayrollRun, setPayrollRunStatus } from "@/server/payroll";
import { createExpenseCategory, createPriceList, createRole, rolePrice, setPriceLine } from "@/server/pricing";
import {
  activateQuote,
  addEstimate,
  addQuoteLine,
  createOpportunity,
  createProjectQuote,
  getProjectQuote,
  listContracts,
  pipeline,
  winQuote,
} from "@/server/po-sales";
import {
  addTask,
  approveExpenses,
  approveTime,
  createInvoiceProposal,
  getProject,
  logExpense,
  saveWeeklyTimesheet,
  setMilestoneReady,
  submitExpenses,
  weekTimesheet,
} from "@/server/projects";
import {
  availability,
  bookResource,
  createSkill,
  listResourceRequests,
  matchResources,
  setEmployeeRole,
  setEmployeeSkill,
  utilizationBoard,
  weekStartOf,
  workingDaysBetween,
} from "@/server/resources";
import { listActuals, unbilledActuals } from "@/server/actuals";
import { addPayment, deleteDraft, getDocument, validateDocument } from "@/server/sales";
import { getSyncSettings, runFullSync, syncOverview, updateSyncSettings } from "@/server/sync";
import { computeAlerts } from "@/server/alerts";
import { factureDashboard, paieDashboard, projetsDashboard } from "@/server/dashboard";

let db: DB;
let ctx: Ctx;
let customerId: string;
let consultantRole: string;
let devRole: string;
let karim: string;
let ons: string;
let alSkill: string;

beforeAll(async () => {
  db = await createTestDb();
  ctx = await createTenant(db);
  customerId = (await createCustomer(db, ctx, { name: "Groupe Atlas" })).id;
  consultantRole = (await createRole(db, ctx, { name: "Consultant fonctionnel" })).id;
  devRole = (await createRole(db, ctx, { name: "Développeur AL" })).id;
  const cost = await createPriceList(db, ctx, { name: "Coûts 2026", kind: "cost", isDefault: true });
  const sales = await createPriceList(db, ctx, { name: "Tarifs 2026", kind: "sales", isDefault: true });
  await setPriceLine(db, ctx, cost.id, { roleId: consultantRole, price: 30 });
  await setPriceLine(db, ctx, cost.id, { roleId: devRole, price: 25 });
  await setPriceLine(db, ctx, sales.id, { roleId: consultantRole, price: 110 });
  await setPriceLine(db, ctx, sales.id, { roleId: devRole, price: 90 });
  karim = (await createEmployee(db, ctx, { firstName: "Karim", lastName: "Trabelsi", baseSalary: 3600, weeklyHours: 40, cin: "07234567", hireDate: "2024-01-01" })).id;
  ons = (await createEmployee(db, ctx, { firstName: "Ons", lastName: "Haddad", baseSalary: 2200, weeklyHours: 40, cin: "09345678", hireDate: "2025-01-01" })).id;
  await setEmployeeRole(db, ctx, karim, consultantRole, 8);
  await setEmployeeRole(db, ctx, ons, devRole, 8);
  alSkill = (await createSkill(db, ctx, { name: "AL / Business Central", category: "Technique" })).id;
  await setEmployeeSkill(db, ctx, ons, alSkill, 5);
  await setEmployeeSkill(db, ctx, karim, alSkill, 2);
});

describe("Listes de prix", () => {
  it("prix par rôle dans la liste par défaut ; mise à jour d'une ligne existante", async () => {
    expect(await rolePrice(db, ctx, "sales", consultantRole)).toBe(110);
    expect(await rolePrice(db, ctx, "cost", devRole)).toBe(25);
    await expect(createRole(db, ctx, { name: "" })).rejects.toThrow();
  });
});

describe("Cycle commercial : opportunité → devis projet → contrat → projets", () => {
  let quoteId: string;
  let projectIds: string[];

  it("devis avec estimations par rôle : prix et marge calculés depuis les listes de prix", async () => {
    const opp = await createOpportunity(db, ctx, { name: "Déploiement BC Atlas", customerId, estimatedValue: 50000 });
    const q = await createProjectQuote(db, ctx, { name: "Projet BC Atlas", customerId, opportunityId: opp.id });
    quoteId = q.id;
    expect(q.number).toMatch(/^DP-\d{4}-0001$/);
    const l1 = await addQuoteLine(db, ctx, q.id, { name: "Paramétrage (régie)", billingMethod: "time_materials", startDate: "2026-09-01", endDate: "2026-10-30" });
    await addEstimate(db, ctx, l1.id, { roleId: consultantRole, hours: 100 });
    await addEstimate(db, ctx, l1.id, { roleId: devRole, hours: 80 });
    const l2 = await addQuoteLine(db, ctx, q.id, { name: "Connecteur TTN (forfait)", billingMethod: "fixed_price", fixedAmount: 20000, startDate: "2026-09-01", endDate: "2026-12-15" });
    await addEstimate(db, ctx, l2.id, { roleId: devRole, hours: 120 });
    const d = await getProjectQuote(db, ctx, q.id);
    expect(d.lines.find((l) => l.billingMethod === "time_materials")!.amount).toBe(100 * 110 + 80 * 90);
    expect(d.total).toBe(18200 + 20000);
    expect(d.cost).toBe(100 * 30 + 80 * 25 + 120 * 25);
    expect(d.marginPct).toBeGreaterThan(70);
    const pipe = await pipeline(db, ctx);
    expect(pipe.find((p) => p.stage === "propose")!.count).toBe(1);
  });

  it("gagner : contrat + 2 projets actifs + budget + jalons + demandes de ressources", async () => {
    await expect(winQuote(db, ctx, quoteId, "2026-09-01")).rejects.toThrow(/actif/);
    await activateQuote(db, ctx, quoteId);
    const r = await winQuote(db, ctx, quoteId, "2026-09-01");
    // projectIds[0] = régie, projectIds[1] = forfait
    const ps = await Promise.all(r.projectIds.map((id) => getProject(db, ctx, id)));
    projectIds = [ps.find((p) => p.project.billingMethod === "time_materials")!.project.id, ps.find((p) => p.project.billingMethod === "fixed_price")!.project.id];
    expect(r.contract.number).toMatch(/^CT-2026-/);
    expect(projectIds).toHaveLength(2);
    const contracts = await listContracts(db, ctx);
    expect(contracts[0].projects).toHaveLength(2);
    const fixed = await getProject(db, ctx, projectIds[1]);
    expect(fixed.project.status).toBe("active");
    expect(fixed.milestones.map((m) => m.amount)).toEqual([6000, 14000]);
    expect(fixed.budget[0].plannedCost).toBe(3000);
    expect((await listResourceRequests(db, ctx, "open")).length).toBe(3);
    expect((await pipeline(db, ctx)).find((p) => p.stage === "won")!.count).toBe(1);
  });

  it("ressources : recherche par rôle + compétence + disponibilité, réservation et équipe", async () => {
    const reqs = await listResourceRequests(db, ctx, "open");
    const devReq = reqs.find((x) => x.r.projectId === projectIds[1])!;
    const matches = await matchResources(db, ctx, devReq.r.id);
    expect(matches[0].resource.id).toBe(ons); // bon rôle + compétence niveau 5
    await bookResource(db, ctx, devReq.r.id, ons);
    const tmReqs = (await listResourceRequests(db, ctx, "open")).filter((x) => x.r.projectId === projectIds[0]);
    for (const r of tmReqs) {
      const best = (await matchResources(db, ctx, r.r.id))[0];
      await bookResource(db, ctx, r.r.id, best.resource.id);
    }
    expect((await listResourceRequests(db, ctx, "open")).length).toBe(0);
    const av = await availability(db, ctx, ons, "2026-09-01", "2026-09-30");
    expect(av.booked).toBeGreaterThan(0);
    const board = await utilizationBoard(db, ctx, "2026-09-07", 4);
    expect(board.rows.find((r) => r.resource.id === ons)!.cells[0].pct).toBeGreaterThan(0);
    const tm = await getProject(db, ctx, projectIds[0]);
    expect(tm.members.find((m) => m.member.employeeId === karim)!.member.billRate).toBe(110);
  });

  it("surréservation refusée", async () => {
    const { createResourceRequest } = await import("@/server/resources");
    const r = await createResourceRequest(db, ctx, { projectId: projectIds[0], roleId: devRole, hours: 1000, startDate: "2026-09-01", endDate: "2026-09-30" });
    await expect(bookResource(db, ctx, r.id, ons)).rejects.toThrow(/insuffisamment disponible/);
  });

  it("utilitaires de calendrier", () => {
    expect(workingDaysBetween("2026-09-07", "2026-09-13")).toHaveLength(5);
    expect(weekStartOf("2026-09-10")).toBe("2026-09-07");
    expect(weekStartOf("2026-09-13")).toBe("2026-09-07");
  });

  describe("Temps, dépenses, réels et facturation", () => {
    it("feuille de temps hebdomadaire : brouillons remplacés, soumission", async () => {
      const t = await addTask(db, ctx, projectIds[0], { name: "Ateliers", plannedHours: 100, startDate: "2026-09-01", endDate: "2026-09-15" });
      const t2 = await addTask(db, ctx, projectIds[0], { name: "Paramétrage", plannedHours: 80, predecessorId: t.id, startDate: "2026-09-01", endDate: "2026-09-10" });
      expect(t2.startDate).toBe("2026-09-16"); // décalé après le prédécesseur
      await saveWeeklyTimesheet(db, ctx, { employeeId: karim, weekStart: "2026-09-07", rows: [{ projectId: projectIds[0], taskId: t.id, hours: [4, 4, 4, 4, 4, 0, 0] }] });
      const w = await saveWeeklyTimesheet(db, ctx, { employeeId: karim, weekStart: "2026-09-07", rows: [{ projectId: projectIds[0], taskId: t.id, hours: [8, 8, 8, 8, 8, 0, 0] }], submit: true });
      expect(w.created).toBe(5);
      const sheet = await weekTimesheet(db, ctx, karim, "2026-09-07");
      expect(sheet.rows[0].hours).toEqual([8, 8, 8, 8, 8, 0, 0]);
      expect(sheet.rows[0].statuses).toEqual(["submitted"]);
    });

    it("approbation → réels de coût et de vente non facturée", async () => {
      const { pendingApprovals } = await import("@/server/projects");
      const p = await pendingApprovals(db, ctx);
      await approveTime(db, ctx, p.times.map((x) => x.entry.id));
      const cat = await createExpenseCategory(db, ctx, { name: "Déplacement", budgetCategory: "expense", defaultMarkupPct: 10 });
      const e = await logExpense(db, ctx, { projectId: projectIds[0], employeeId: karim, date: "2026-09-10", categoryId: cat.id, description: "Taxi Sfax", amount: 100, reimbursable: true });
      expect(e.markupPct).toBe(10);
      await submitExpenses(db, ctx, [e.id]);
      await approveExpenses(db, ctx, [e.id]);
      const { actuals } = await getProject(db, ctx, projectIds[0]);
      expect(actuals.costTime).toBe(40 * 30);
      expect(actuals.costExpense).toBe(100);
      expect(actuals.unbilled).toBe(40 * 110 + 110);
    });

    it("proposition de facture → facture brouillon dans la Facturation ; suppression = ventes libérées", async () => {
      const inv = await createInvoiceProposal(db, ctx, projectIds[0], "2026-09-30");
      expect(inv.totalHT).toBe(4510);
      expect((await unbilledActuals(db, ctx, projectIds[0])).length).toBe(0);
      await deleteDraft(db, ctx, inv.id);
      expect((await unbilledActuals(db, ctx, projectIds[0])).length).toBe(6);
    });

    it("facture validée (Facturation) → vente facturée dans le projet ; paiement visible", async () => {
      const inv = await createInvoiceProposal(db, ctx, projectIds[0], "2026-09-30");
      const validated = await validateDocument(db, ctx, inv.id);
      const { actuals, financials } = await getProject(db, ctx, projectIds[0]);
      expect(actuals.billed).toBe(4510);
      expect(actuals.unbilled).toBe(0);
      expect(financials.invoicedHT).toBe(4510);
      await addPayment(db, ctx, { documentId: inv.id, date: "2026-10-15", amount: (await getDocument(db, ctx, inv.id)).balance, method: "transfer" });
      expect((await getDocument(db, ctx, inv.id)).status).toBe("paid");
      const journal = await listActuals(db, ctx, projectIds[0]);
      expect(journal.some((j) => j.a.type === "billed_sales" && j.invoiceNumber === validated.number)).toBe(true);
    });

    it("jalon prêt → vente non facturée → facture", async () => {
      const fixed = await getProject(db, ctx, projectIds[1]);
      await setMilestoneReady(db, ctx, fixed.milestones[0].id, "2026-09-02");
      const inv = await createInvoiceProposal(db, ctx, projectIds[1], "2026-09-30");
      expect(inv.totalHT).toBe(6000);
      await validateDocument(db, ctx, inv.id);
      expect((await getProject(db, ctx, projectIds[1])).actuals.billed).toBe(6000);
    });
  });
});

describe("Synchronisation Paie ⇄ Projets", () => {
  it("paie validée : heures sup. et notes de frais pré-remplies, coût horaire réel et ajustement des projets", async () => {
    // Karim a 40 h en septembre (< 173,33 h) : pas d'heures sup. ; note de frais remboursable de 100 TND.
    const run = await createPayrollRun(db, ctx, 2026, 9);
    const { slips } = await getPayrollRun(db, ctx, run.id);
    const k = slips.find((s) => s.firstName === "Karim")!;
    const res = k.slip.result as Record<string, number>;
    expect(res.overtimeAmount).toBe(0);
    expect(res.itemsTotal).toBe(100); // remboursement de frais
    expect(k.slip.netSalary).toBeGreaterThan(0);
    await setPayrollRunStatus(db, ctx, run.id, "validated");
    // coût horaire réel = coût employeur / (40 × 52 / 12)
    const emp = await db.query.employees.findFirst({ where: (e, { eq }) => eq(e.id, karim) });
    expect(emp!.costRate).toBeCloseTo(k.slip.employerCost / ((40 * 52) / 12), 2);
    const tmId = (await db.query.projects.findFirst({ where: (p, { eq }) => eq(p.billingMethod, "time_materials") }))!.id;
    const { actuals } = await getProject(db, ctx, tmId);
    expect(actuals.payrollAdjustment).not.toBe(0);
    // idempotent
    const before = actuals.payrollAdjustment;
    await runFullSync(db, ctx);
    expect((await getProject(db, ctx, tmId)).actuals.payrollAdjustment).toBe(before);
  });

  it("note de frais déjà remboursée non reprise le mois suivant", async () => {
    const run = await createPayrollRun(db, ctx, 2026, 10);
    const { slips } = await getPayrollRun(db, ctx, run.id);
    expect((slips.find((s) => s.firstName === "Karim")!.slip.result as Record<string, number>).itemsTotal).toBe(0);
  });

  it("heures supplémentaires issues des feuilles de temps", async () => {
    const { logTime, submitTime } = await import("@/server/projects");
    const ids: string[] = [];
    const tmId = (await db.query.projects.findFirst({ where: (p, { eq }) => eq(p.billingMethod, "time_materials") }))!.id;
    const days = workingDaysBetween("2026-11-02", "2026-11-30");
    for (const d of days) {
      ids.push((await logTime(db, ctx, { projectId: tmId, employeeId: ons, date: d, hours: 9 })).id);
    }
    await submitTime(db, ctx, ids);
    await approveTime(db, ctx, ids);
    const run = await createPayrollRun(db, ctx, 2026, 11);
    const { slips } = await getPayrollRun(db, ctx, run.id);
    const o = slips.find((s) => s.firstName === "Ons")!;
    const v = (o.slip.inputs as { variables: { overtimeHours: number; autoNotes: string[] } }).variables;
    expect(v.overtimeHours).toBeCloseTo(days.length * 9 - (40 * 52) / 12, 1);
    expect(v.autoNotes.join(" ")).toMatch(/h sup/);
  });

  it("liens désactivables", async () => {
    await updateSyncSettings(db, ctx, { expensesToPayroll: false, overtimeToPayroll: false });
    const s = await getSyncSettings(db, ctx);
    expect(s.expensesToPayroll).toBe(false);
    expect(s.sharedCustomers).toBe(true);
    const o = await syncOverview(db, ctx);
    expect(o.logs.length).toBeGreaterThan(0);
    expect(o.links.find((l) => l.key === "payrollCostToProjects")!.last).not.toBeNull();
    await expect(updateSyncSettings(db, { ...ctx, role: "manager" }, {})).rejects.toThrow(/droits/);
  });
});

describe("Pilotage transverse", () => {
  it("tableaux de bord des 3 applications et centre d'alertes", async () => {
    const f = await factureDashboard(db, ctx, 2026, "2026-12-16");
    expect(f.revenueHT).toBe(10510);
    const p = await paieDashboard(db, ctx, 2026, "2026-12-16");
    expect(p.headcount).toBe(2);
    const pr = await projetsDashboard(db, ctx, "2026-09-07");
    expect(pr.activeProjects).toBe(2);
    const alerts = await computeAlerts(db, ctx, "2026-12-16");
    expect(alerts.some((a) => a.app === "paie" && /non validée/.test(a.title))).toBe(true);
  });
});
