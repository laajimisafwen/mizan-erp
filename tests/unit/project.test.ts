import { describe, expect, it } from "vitest";
import {
  canTransition,
  computeProjectFinancials,
  plannedProgress,
  weightedProgress,
  type ProjectFinancialInput,
} from "@/lib/project/profitability";

const base: ProjectFinancialInput = {
  billingMethod: "time_materials",
  contractValue: 0,
  budget: [
    { category: "labor", plannedCost: 10000, plannedRevenue: 20000 },
    { category: "expense", plannedCost: 2000, plannedRevenue: 2000 },
  ],
  times: [
    { hours: 100, costRate: 40, billRate: 90, billable: true, status: "approved" },
    { hours: 20, costRate: 40, billRate: 90, billable: false, status: "approved" },
    { hours: 50, costRate: 40, billRate: 90, billable: true, status: "submitted" }, // non compté
  ],
  expenses: [
    { amount: 500, billable: true, markupPct: 10, status: "approved", category: "expense" },
    { amount: 300, billable: false, status: "rejected", category: "expense" }, // non compté
  ],
  tasks: [
    { plannedHours: 100, progressPct: 50 },
    { plannedHours: 300, progressPct: 50 },
  ],
  invoicedHT: 4000,
  startDate: "2026-01-01",
  endDate: "2026-12-31",
  asOf: new Date("2026-07-02T12:00:00Z"),
};

describe("Indicateurs financiers projet — régie", () => {
  const f = computeProjectFinancials(base);
  it("budget prévisionnel", () => {
    expect(f.budgetCost).toBe(12000);
    expect(f.budgetRevenue).toBe(22000);
    expect(f.budgetMargin).toBe(10000);
  });
  it("coûts réels = temps et dépenses approuvés uniquement", () => {
    expect(f.actualLaborCost).toBe(4800);
    expect(f.actualExpenseCost).toBe(500);
    expect(f.actualCost).toBe(5300);
  });
  it("revenu reconnu = temps facturables + dépenses majorées", () => {
    expect(f.billableTimeValue).toBe(9000);
    expect(f.billableExpenseValue).toBe(550);
    expect(f.recognizedRevenue).toBe(9550);
  });
  it("en-cours non facturé (WIP)", () => expect(f.unbilledRevenue).toBe(5550));
  it("marge brute et taux de marge", () => {
    expect(f.grossMargin).toBe(4250);
    expect(f.marginPct).toBe(44.5);
  });
  it("taux d'utilisation (heures facturables)", () => expect(f.utilizationPct).toBe(83.33));
  it("budget consommé et écart", () => {
    expect(f.budgetConsumedPct).toBe(44.17);
    expect(f.costVariance).toBe(6700);
  });
  it("ventilation par catégorie", () => {
    expect(f.budgetByCategory.labor).toEqual({ planned: 10000, actual: 4800, variance: 5200 });
    expect(f.budgetByCategory.expense.actual).toBe(500);
  });
  it("valeur acquise : EV, CPI, SPI", () => {
    expect(f.progressPct).toBe(50);
    expect(f.earnedValue).toBe(6000);
    expect(f.cpi).toBe(1.13);
    expect(f.spi).toBeCloseTo(1, 1);
    expect(f.health).toBe("on_track");
  });
});

describe("Indicateurs financiers projet — forfait", () => {
  it("revenu reconnu à l'avancement par les coûts", () => {
    const f = computeProjectFinancials({ ...base, billingMethod: "fixed_price", contractValue: 30000, invoicedHT: 0 });
    // 5 300 / 12 000 = 44,17 % de 30 000
    expect(f.recognizedRevenue).toBe(13250);
  });
  it("revenu plafonné au contrat en cas de dépassement", () => {
    const f = computeProjectFinancials({
      ...base,
      billingMethod: "fixed_price",
      contractValue: 30000,
      times: [{ hours: 500, costRate: 40, billRate: 90, billable: true, status: "approved" }],
    });
    expect(f.recognizedRevenue).toBe(30000);
    expect(f.budgetConsumedPct).toBeGreaterThan(110);
    expect(f.health).toBe("off_track");
  });
});

describe("Santé projet", () => {
  it("à risque si CPI < 0,95", () => {
    const f = computeProjectFinancials({
      ...base,
      tasks: [{ plannedHours: 10, progressPct: 40 }],
      times: [{ hours: 120, costRate: 40, billRate: 90, billable: true, status: "approved" }],
      expenses: [],
    });
    // EV = 4 800, AC = 4 800 → CPI 1 ; on augmente le coût :
    const g = computeProjectFinancials({
      ...base,
      tasks: [{ plannedHours: 10, progressPct: 40 }],
      times: [{ hours: 130, costRate: 40, billRate: 90, billable: true, status: "approved" }],
      expenses: [],
    });
    expect(f.cpi).toBe(1);
    expect(g.cpi).toBe(0.92);
    expect(g.health).toBe("at_risk");
  });
});

describe("Avancement", () => {
  it("pondéré par les heures prévues", () => {
    expect(weightedProgress([{ plannedHours: 10, progressPct: 100 }, { plannedHours: 30, progressPct: 0 }])).toBe(25);
  });
  it("moyenne simple si aucune heure prévue", () => {
    expect(weightedProgress([{ plannedHours: 0, progressPct: 100 }, { plannedHours: 0, progressPct: 0 }])).toBe(50);
  });
  it("aucune tâche → 0", () => expect(weightedProgress([])).toBe(0));
  it("planifié selon le calendrier", () => {
    expect(plannedProgress("2026-01-01", "2026-01-11", new Date("2026-01-06T00:00:00Z"))).toBe(50);
    expect(plannedProgress("2026-01-01", "2026-01-11", new Date("2025-01-01"))).toBe(0);
    expect(plannedProgress("2026-01-01", "2026-01-11", new Date("2027-01-01"))).toBe(100);
    expect(plannedProgress(null, null)).toBe(0);
  });
});

describe("Cycle de vie", () => {
  it.each([
    ["draft", "active", true],
    ["active", "on_hold", true],
    ["on_hold", "active", true],
    ["active", "completed", true],
    ["completed", "closed", true],
    ["closed", "active", false],
    ["cancelled", "active", false],
    ["draft", "completed", false],
  ])("%s → %s : %s", (from, to, ok) => {
    expect(canTransition(from, to)).toBe(ok);
  });
});
