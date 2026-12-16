import { describe, expect, it } from "vitest";
import { createTestDb } from "../helpers/db";
import { seed } from "../../scripts/seed";
import { authenticate } from "@/server/accounts";
import { listDocuments } from "@/server/sales";
import { listPayrollRuns } from "@/server/payroll";
import { listProjects, getProject } from "@/server/projects";
import { getDashboard } from "@/server/dashboard";
import type { Ctx } from "@/server/core";

describe("Jeu de données de démonstration (scénario de bout en bout)", () => {
  it("se charge sans erreur, est cohérent et idempotent", async () => {
    const db = await createTestDb();
    await seed(db);
    await seed(db); // 2e passage : aucun doublon
    const user = await authenticate(db, "demo@mizan.tn", "Demo2026!");
    expect(user).toBeTruthy();
    const ctx: Ctx = { orgId: user!.orgId, userId: user!.id, role: "admin" };

    const invoices = await listDocuments(db, ctx, "invoice");
    const numbers = invoices.filter((i) => i.number).map((i) => i.number!).sort();
    expect(new Set(numbers).size).toBe(numbers.length); // numérotation unique
    expect(numbers[0]).toBe("FA-2026-00001");

    const runs = await listPayrollRuns(db, ctx);
    expect(runs).toHaveLength(12);
    expect(runs.filter((r) => r.status === "paid")).toHaveLength(11);

    const projects = await listProjects(db, ctx);
    expect(projects).toHaveLength(3);
    for (const { project } of projects) {
      const { financials } = await getProject(db, ctx, project.id);
      expect(Number.isFinite(financials.grossMargin)).toBe(true);
    }

    const d = await getDashboard(db, ctx, 2026, "2026-12-16");
    expect(d.revenueHT).toBeGreaterThan(100000);
    expect(d.payrollCost).toBeGreaterThan(0);
  }, 120000);
});
