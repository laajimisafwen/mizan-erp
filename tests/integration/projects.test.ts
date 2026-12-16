import { beforeAll, describe, expect, it } from "vitest";
import { createTenant, createTestDb } from "../helpers/db";
import type { DB } from "@/db";
import type { Ctx } from "@/server/core";
import { createCustomer } from "@/server/catalog";
import { createEmployee } from "@/server/payroll";
import {
  addBudgetLine,
  addMember,
  addMilestone,
  addTask,
  approveExpenses,
  approveTime,
  createProject,
  getProject,
  invoiceMilestone,
  invoiceProjectTimeAndMaterials,
  logExpense,
  logTime,
  pendingApprovals,
  rejectTime,
  setMilestoneReady,
  setProjectStatus,
  submitExpenses,
  submitTime,
  updateTaskProgress,
} from "@/server/projects";
import { getDocument, validateDocument } from "@/server/sales";
import { getDashboard } from "@/server/dashboard";

let db: DB;
let ctx: Ctx;
let customerId: string;
let consultantId: string;
let seniorId: string;

beforeAll(async () => {
  db = await createTestDb();
  ctx = await createTenant(db);
  customerId = (await createCustomer(db, ctx, { name: "Groupe Délice" })).id;
  consultantId = (await createEmployee(db, ctx, { firstName: "Ons", lastName: "BHS", baseSalary: 1800, position: "Consultante CRM", costRate: 15, billRate: 60 })).id;
  seniorId = (await createEmployee(db, ctx, { firstName: "Safwene", lastName: "Laajimi", baseSalary: 3500, position: "Consultant BC", costRate: 30, billRate: 120 })).id;
});

describe("Projet en régie (Time & Materials) — cycle complet", () => {
  let projectId: string;
  let taskId: string;

  it("création avec code automatique", async () => {
    const p = await createProject(db, ctx, {
      name: "Déploiement Business Central",
      customerId,
      billingMethod: "time_materials",
      startDate: "2026-01-05",
      endDate: "2026-06-30",
    });
    projectId = p.id;
    expect(p.code).toBe("PRJ-2026-001");
    expect(p.status).toBe("draft");
  });

  it("dates incohérentes refusées", async () => {
    await expect(
      createProject(db, ctx, { name: "X", billingMethod: "time_materials", startDate: "2026-05-01", endDate: "2026-01-01" }),
    ).rejects.toThrow(/date de fin/);
  });

  it("WBS, budget prévisionnel et équipe", async () => {
    taskId = (await addTask(db, ctx, projectId, { name: "Analyse et cadrage", plannedHours: 40 })).id;
    await addTask(db, ctx, projectId, { name: "Paramétrage et développement AL", plannedHours: 160 });
    await addBudgetLine(db, ctx, projectId, { category: "labor", description: "Main-d'œuvre", plannedCost: 5000, plannedRevenue: 18000 });
    await addBudgetLine(db, ctx, projectId, { category: "expense", description: "Déplacements", plannedCost: 1000, plannedRevenue: 1000 });
    await addMember(db, ctx, projectId, { employeeId: consultantId });
    await addMember(db, ctx, projectId, { employeeId: seniorId, billRate: 150 }); // taux négocié
    const { budget, members, tasks } = await getProject(db, ctx, projectId);
    expect(budget).toHaveLength(2);
    expect(members.find((m) => m.firstName === "Safwene")!.member.billRate).toBe(150);
    expect(tasks.map((t) => t.wbs)).toEqual(["1", "2"]);
  });

  it("saisie de temps refusée tant que le projet n'est pas actif", async () => {
    await expect(logTime(db, ctx, { projectId, employeeId: seniorId, date: "2026-01-06", hours: 8 })).rejects.toThrow(/actif/);
  });

  it("activation puis saisie des temps et dépenses", async () => {
    await setProjectStatus(db, ctx, projectId, "active");
    const t1 = await logTime(db, ctx, { projectId, employeeId: seniorId, taskId, date: "2026-01-06", hours: 8, description: "Atelier" });
    expect(t1.billRate).toBe(150);
    expect(t1.costRate).toBe(30);
    await logTime(db, ctx, { projectId, employeeId: consultantId, taskId, date: "2026-01-06", hours: 6 });
    await logTime(db, ctx, { projectId, employeeId: consultantId, date: "2026-01-07", hours: 2, billable: false, description: "Formation interne" });
    await logExpense(db, ctx, { projectId, employeeId: seniorId, date: "2026-01-06", category: "expense", description: "Déplacement Sfax", amount: 120, markupPct: 10 });
  });

  it("contrôles de saisie : non-membre, > 24 h/jour", async () => {
    const outsider = (await createEmployee(db, ctx, { firstName: "Out", lastName: "Sider", baseSalary: 1000 })).id;
    await expect(logTime(db, ctx, { projectId, employeeId: outsider, date: "2026-01-06", hours: 1 })).rejects.toThrow(/affecté/);
    await expect(logTime(db, ctx, { projectId, employeeId: seniorId, date: "2026-01-06", hours: 17 })).rejects.toThrow(/24 heures/);
  });

  it("workflow d'approbation : soumission → approbation / rejet", async () => {
    const { times, expenses } = await getProject(db, ctx, projectId);
    const ids = times.map((t) => t.entry.id);
    await expect(approveTime(db, ctx, ids)).rejects.toThrow(/Transition/); // brouillon → approuvé interdit
    await submitTime(db, ctx, ids);
    await submitExpenses(db, ctx, expenses.map((e) => e.id));
    const pending = await pendingApprovals(db, ctx);
    expect(pending.times).toHaveLength(3);
    await expect(approveTime(db, { ...ctx, role: "employee" }, ids)).rejects.toThrow(/droits/);
    const nonBillable = times.find((t) => !t.entry.billable)!.entry.id;
    await rejectTime(db, ctx, [nonBillable]);
    await approveTime(db, ctx, ids.filter((i) => i !== nonBillable));
    await approveExpenses(db, ctx, expenses.map((e) => e.id));
  });

  it("indicateurs : coûts réels, revenu reconnu, WIP", async () => {
    await updateTaskProgress(db, ctx, taskId, 100);
    const { financials: f } = await getProject(db, ctx, projectId);
    expect(f.actualLaborCost).toBe(8 * 30 + 6 * 15); // 330
    expect(f.actualExpenseCost).toBe(120);
    expect(f.recognizedRevenue).toBe(8 * 150 + 6 * 60 + 132); // 1 692
    expect(f.unbilledRevenue).toBe(1692);
    expect(f.progressPct).toBe(20); // 40 h sur 200 h
    await expect(updateTaskProgress(db, ctx, taskId, 120)).rejects.toThrow(/100/);
  });

  it("facturation au temps passé : facture brouillon liée, saisies marquées", async () => {
    const inv = await invoiceProjectTimeAndMaterials(db, ctx, projectId, "2026-01-31");
    const d = await getDocument(db, ctx, inv.id);
    expect(d.doc.projectId).toBe(projectId);
    expect(d.lines).toHaveLength(3); // 2 collaborateurs + 1 refacturation
    expect(d.doc.totalHT).toBe(1692);
    await validateDocument(db, ctx, inv.id);
    // Plus rien à facturer
    await expect(invoiceProjectTimeAndMaterials(db, ctx, projectId, "2026-01-31")).rejects.toThrow(/Aucun/);
    const { financials: f } = await getProject(db, ctx, projectId);
    expect(f.invoicedHT).toBe(1692);
    expect(f.unbilledRevenue).toBe(0);
    expect(f.grossMargin).toBe(1692 - 450);
  });

  it("clôture : bloquée si temps en attente, puis cycle terminé → clôturé", async () => {
    const t = await logTime(db, ctx, { projectId, employeeId: seniorId, date: "2026-02-02", hours: 2 });
    await submitTime(db, ctx, [t.id]);
    await setProjectStatus(db, ctx, projectId, "completed");
    await expect(setProjectStatus(db, ctx, projectId, "closed")).rejects.toThrow(/attente/);
    await approveTime(db, ctx, [t.id]);
    await setProjectStatus(db, ctx, projectId, "closed");
    await expect(setProjectStatus(db, ctx, projectId, "active")).rejects.toThrow(/Transition/);
    await expect(addTask(db, ctx, projectId, { name: "Après clôture" })).rejects.toThrow(/ouvert/);
  });
});

describe("Projet au forfait — jalons", () => {
  let projectId: string;

  it("forfait sans montant refusé", async () => {
    await expect(createProject(db, ctx, { name: "Forfait", billingMethod: "fixed_price" })).rejects.toThrow(/montant/);
  });

  it("jalons limités au montant du contrat, facturation d'un jalon prêt", async () => {
    const p = await createProject(db, ctx, { name: "Intégration e-facture TTN", customerId, billingMethod: "fixed_price", contractValue: 30000, startDate: "2026-02-01", endDate: "2026-08-31" });
    projectId = p.id;
    const m1 = await addMilestone(db, ctx, projectId, { name: "Cadrage validé", amount: 9000, dueDate: "2026-03-01" });
    await addMilestone(db, ctx, projectId, { name: "Recette", amount: 21000, dueDate: "2026-08-01" });
    await expect(addMilestone(db, ctx, projectId, { name: "Extra", amount: 1 })).rejects.toThrow(/dépasse/);
    await expect(invoiceMilestone(db, ctx, m1.id, "2026-03-01")).rejects.toThrow(/prêt/);
    await setMilestoneReady(db, ctx, m1.id);
    const inv = await invoiceMilestone(db, ctx, m1.id, "2026-03-01");
    expect(inv.totalHT).toBe(9000);
    expect(inv.totalTTC).toBe(10711);
    await expect(invoiceProjectTimeAndMaterials(db, ctx, projectId, "2026-03-01")).rejects.toThrow(/forfait/);
  });

  it("revenu reconnu à l'avancement des coûts", async () => {
    await addBudgetLine(db, ctx, projectId, { category: "labor", description: "MO", plannedCost: 10000, plannedRevenue: 30000 });
    await setProjectStatus(db, ctx, projectId, "active");
    await addMember(db, ctx, projectId, { employeeId: seniorId });
    const ids: string[] = [];
    for (const day of ["02", "03", "04", "05", "06"]) {
      ids.push((await logTime(db, ctx, { projectId, employeeId: seniorId, date: `2026-03-${day}`, hours: 10 })).id);
    }
    await submitTime(db, ctx, ids);
    await approveTime(db, ctx, ids);
    const { financials: f } = await getProject(db, ctx, projectId);
    expect(f.actualCost).toBe(1500);
    expect(f.recognizedRevenue).toBe(4500); // 15 % de 30 000
  });
});

describe("Tableau de bord", () => {
  it("agrège CA, créances et projets", async () => {
    const d = await getDashboard(db, ctx, 2026, "2026-12-16");
    expect(d.revenueHT).toBe(1692);
    expect(d.receivables).toBeGreaterThan(0);
    expect(d.monthly).toHaveLength(12);
    expect(d.monthly[0].revenue).toBe(1692);
    expect(d.activeProjects).toBe(1);
    expect(d.topCustomers[0].name).toBe("Groupe Délice");
  });
});
