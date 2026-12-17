import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "../helpers/db";
import { seed, SEED_VERSION } from "../../scripts/seed";
import { appSettings, users } from "@/db/schema";
import { authenticate } from "@/server/accounts";
import { listDocuments, salesJournal } from "@/server/sales";
import { listPayrollRuns, getPayrollRun } from "@/server/payroll";
import { listProjects, getProject } from "@/server/projects";
import { stockLevels } from "@/server/stock";
import { listCertificates } from "@/server/facture-admin";
import { listContracts, listProjectQuotes, pipeline } from "@/server/po-sales";
import { listResourceRequests, utilizationBoard } from "@/server/resources";
import { leaveStatement } from "@/server/hr";
import { employerDeclarationFiles, cnssFile } from "@/server/payroll-reports";
import { computeAlerts } from "@/server/alerts";
import { factureDashboard, paieDashboard, projetsDashboard } from "@/server/dashboard";
import type { Ctx } from "@/server/core";

describe("Jeu de données de démonstration V2 (scénario de bout en bout des 3 applications)", () => {
  it("se charge sans erreur, est cohérent, idempotent et se met à jour par version", async () => {
    const db = await createTestDb();
    await seed(db);
    await seed(db); // 2e passage : aucun doublon
    const user = await authenticate(db, "demo@mizan.tn", "Demo2026!");
    expect(user).toBeTruthy();
    const ctx: Ctx = { orgId: user!.orgId, userId: user!.id, role: "admin" };

    // Facturation
    const invoices = await listDocuments(db, ctx, "invoice");
    const numbers = invoices.filter((i) => i.number).map((i) => i.number!).sort();
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers[0]).toBe("FA-2026-00001");
    expect(invoices.some((i) => i.status === "draft" && i.projectId)).toBe(true); // proposition de facture projet
    expect((await listDocuments(db, ctx, "receipt")).length).toBe(3);
    expect((await listDocuments(db, ctx, "delivery")).filter((d) => d.invoiceId).length).toBe(2);
    expect((await listDocuments(db, ctx, "fee_note")).length).toBe(1);
    expect((await listCertificates(db, ctx)).length).toBe(4);
    const stock = await stockLevels(db, ctx);
    expect(stock.every((p) => p.stockQty >= 0)).toBe(true);
    expect(stock.find((p) => p.name.startsWith("Serveur"))!.stockQty).toBe(3);
    const j = await salesJournal(db, ctx, "2026-01-01", "2026-12-31");
    expect(j.totals.totalHT).toBeGreaterThan(100000);
    const fd = await factureDashboard(db, ctx, 2026, "2026-12-16");
    expect(fd.vat.deductible).toBeGreaterThan(0);

    // Paie
    const runs = await listPayrollRuns(db, ctx);
    expect(runs).toHaveLength(12);
    expect(runs.filter((r) => r.status === "paid")).toHaveLength(11);
    const dec = runs.find((r) => r.month === 12)!;
    const { slips } = await getPayrollRun(db, ctx, dec.id);
    const ons = slips.find((s) => s.firstName === "Ons")!;
    expect((ons.slip.inputs as { variables: { absenceDays: number } }).variables.absenceDays).toBe(2); // congé sans solde synchronisé
    const youssef = slips.find((s) => s.firstName === "Youssef")!;
    expect((youssef.slip.inputs as { variables: { reimbursement: number } }).variables.reimbursement).toBe(260); // note de frais remboursée
    const salma = slips.find((s) => s.firstName === "Salma")!;
    expect((salma.slip.result as { inKindTotal: number }).inKindTotal).toBe(250); // avantage en nature
    expect((await leaveStatement(db, ctx, 2026)).length).toBe(6);
    const files = await employerDeclarationFiles(db, ctx, 2026);
    expect(files.annex.content.split("\r\n")[0]).toHaveLength(399);
    expect((await cnssFile(db, ctx, 2026, 3)).content.length).toBeGreaterThan(0);
    const pd = await paieDashboard(db, ctx, 2026, "2026-12-16");
    expect(pd.headcount).toBe(6);

    // Projets
    const projects = await listProjects(db, ctx);
    expect(projects).toHaveLength(5); // 3 + 2 créés par le contrat
    for (const { project } of projects) {
      const { financials } = await getProject(db, ctx, project.id);
      expect(Number.isFinite(financials.grossMargin)).toBe(true);
    }
    const contracts = await listContracts(db, ctx);
    expect(contracts).toHaveLength(1);
    expect(contracts[0].projects).toHaveLength(2);
    expect((await listProjectQuotes(db, ctx)).map((q) => q.q.status).sort()).toEqual(["active", "won"]);
    const pipe = await pipeline(db, ctx);
    expect(pipe.find((p) => p.stage === "won")!.count).toBe(1);
    expect((await listResourceRequests(db, ctx, "open")).length).toBeGreaterThan(0);
    expect((await listResourceRequests(db, ctx, "fulfilled")).length).toBe(1);
    const board = await utilizationBoard(db, ctx, "2026-12-07", 4);
    expect(board.rows.some((r) => r.cells.some((c) => c.pct > 0))).toBe(true);
    const pj = await projetsDashboard(db, ctx, "2026-12-16");
    expect(pj.activeProjects).toBeGreaterThanOrEqual(4);
    expect(pj.unbilledTotal).toBeGreaterThan(0);
    // Paie validée → ajustement de coût sur les projets (synchro Paie → Projets)
    const p1 = projects.find((p) => p.project.name.startsWith("Déploiement"))!;
    expect((await getProject(db, ctx, p1.project.id)).actuals.payrollAdjustment).not.toBe(0);

    const alerts = await computeAlerts(db, ctx, "2026-12-16");
    expect(alerts.length).toBeGreaterThan(0);

    // Mise à jour de version : une démo v1 est régénérée
    await db.update(appSettings).set({ value: "1" }).where(eq(appSettings.key, "demo_seed_version"));
    await seed(db);
    const demoUsers = await db.select().from(users).where(eq(users.email, "demo@mizan.tn"));
    expect(demoUsers).toHaveLength(1);
    const [v] = await db.select().from(appSettings).where(eq(appSettings.key, "demo_seed_version"));
    expect(v.value).toBe(String(SEED_VERSION));
  }, 300000);
});
