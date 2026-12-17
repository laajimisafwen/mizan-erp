/**
 * Indicateurs projet inspirés de Dynamics 365 Project Operations :
 * budget prévisionnel vs réel, reconnaissance du revenu (régie ou forfait à l'avancement),
 * en-cours non facturé (WIP), marge, et indicateurs de valeur acquise (EVM : CPI, SPI).
 */
import { round2, round3 } from "../money";

export type BillingMethod = "time_materials" | "fixed_price";
export type BudgetCategory = "labor" | "expense" | "material" | "subcontract";

export interface BudgetLine {
  category: BudgetCategory;
  plannedCost: number;
  plannedRevenue: number;
}

export interface TimeActual {
  hours: number;
  costRate: number;
  billRate: number;
  billable: boolean;
  status: "draft" | "submitted" | "approved" | "rejected";
  invoiced?: boolean;
}

export interface ExpenseActual {
  amount: number;
  billable: boolean;
  markupPct?: number;
  status: "draft" | "submitted" | "approved" | "rejected";
  category: BudgetCategory;
  invoiced?: boolean;
}

export interface TaskProgress {
  plannedHours: number;
  progressPct: number; // 0..100
}

export interface ProjectFinancialInput {
  billingMethod: BillingMethod;
  contractValue: number; // montant du contrat HT (forfait) ou plafond (régie)
  budget: BudgetLine[];
  times: TimeActual[];
  expenses: ExpenseActual[];
  tasks: TaskProgress[];
  invoicedHT: number; // facturé HT sur le projet
  /** Ajustement du coût standard au coût réel (synchronisation de la paie) */
  extraCost?: number;
  startDate?: string | null;
  endDate?: string | null;
  asOf?: Date;
}

export interface ProjectFinancials {
  budgetCost: number;
  budgetRevenue: number;
  budgetMargin: number;
  budgetByCategory: Record<BudgetCategory, { planned: number; actual: number; variance: number }>;
  actualLaborCost: number;
  actualExpenseCost: number;
  actualCost: number;
  approvedHours: number;
  billableHours: number;
  utilizationPct: number; // part des heures facturables
  billableTimeValue: number;
  billableExpenseValue: number;
  recognizedRevenue: number;
  invoicedHT: number;
  unbilledRevenue: number; // WIP
  grossMargin: number;
  marginPct: number;
  budgetConsumedPct: number;
  costVariance: number;
  progressPct: number;
  plannedProgressPct: number;
  earnedValue: number;
  plannedValue: number;
  cpi: number | null;
  spi: number | null;
  estimateAtCompletion: number;
  health: "on_track" | "at_risk" | "off_track";
}

const CATEGORIES: BudgetCategory[] = ["labor", "expense", "material", "subcontract"];

/** Avancement pondéré par les heures prévues des tâches. */
export function weightedProgress(tasks: TaskProgress[]): number {
  const totalHours = tasks.reduce((a, t) => a + Math.max(0, t.plannedHours), 0);
  if (totalHours === 0) {
    if (tasks.length === 0) return 0;
    return round2(tasks.reduce((a, t) => a + t.progressPct, 0) / tasks.length);
  }
  return round2(tasks.reduce((a, t) => a + Math.max(0, t.plannedHours) * t.progressPct, 0) / totalHours);
}

/** Avancement planifié (temps écoulé entre début et fin). */
export function plannedProgress(start?: string | null, end?: string | null, asOf = new Date()): number {
  if (!start || !end) return 0;
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (!(e > s)) return 100;
  const ratio = (asOf.getTime() - s) / (e - s);
  return round2(Math.min(1, Math.max(0, ratio)) * 100);
}

export function computeProjectFinancials(input: ProjectFinancialInput): ProjectFinancials {
  const counted = <T extends { status: string }>(rows: T[]) => rows.filter((r) => r.status === "approved");
  const times = counted(input.times);
  const expenses = counted(input.expenses);

  const budgetCost = round3(input.budget.reduce((a, b) => a + b.plannedCost, 0));
  const budgetRevenue = round3(input.budget.reduce((a, b) => a + b.plannedRevenue, 0));

  const actualLaborCost = round3(times.reduce((a, t) => a + t.hours * t.costRate, 0));
  const actualExpenseCost = round3(expenses.reduce((a, e) => a + e.amount, 0));
  const actualCost = round3(actualLaborCost + actualExpenseCost + (input.extraCost ?? 0));

  const approvedHours = round2(times.reduce((a, t) => a + t.hours, 0));
  const billableHours = round2(times.filter((t) => t.billable).reduce((a, t) => a + t.hours, 0));
  const billableTimeValue = round3(times.filter((t) => t.billable).reduce((a, t) => a + t.hours * t.billRate, 0));
  const billableExpenseValue = round3(
    expenses.filter((e) => e.billable).reduce((a, e) => a + e.amount * (1 + (e.markupPct ?? 0) / 100), 0),
  );

  const byCategory = Object.fromEntries(
    CATEGORIES.map((c) => {
      const planned = round3(input.budget.filter((b) => b.category === c).reduce((a, b) => a + b.plannedCost, 0));
      const actual =
        c === "labor"
          ? round3(actualLaborCost + (input.extraCost ?? 0))
          : round3(expenses.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0));
      return [c, { planned, actual, variance: round3(planned - actual) }];
    }),
  ) as ProjectFinancials["budgetByCategory"];

  const progressPct = weightedProgress(input.tasks);

  let recognizedRevenue: number;
  if (input.billingMethod === "fixed_price") {
    // Méthode de l'avancement par les coûts (cost-to-cost), plafonnée à 100 %.
    const pct = budgetCost > 0 ? Math.min(1, actualCost / budgetCost) : progressPct / 100;
    recognizedRevenue = round3(input.contractValue * pct);
  } else {
    recognizedRevenue = round3(billableTimeValue + billableExpenseValue);
  }

  const invoicedHT = round3(input.invoicedHT);
  const unbilledRevenue = round3(Math.max(0, recognizedRevenue - invoicedHT));
  const revenueBasis = Math.max(recognizedRevenue, invoicedHT);
  const grossMargin = round3(revenueBasis - actualCost);
  const marginPct = revenueBasis > 0 ? round2((grossMargin / revenueBasis) * 100) : 0;

  const budgetConsumedPct = budgetCost > 0 ? round2((actualCost / budgetCost) * 100) : 0;
  const plannedProgressPct = plannedProgress(input.startDate, input.endDate, input.asOf);
  const earnedValue = round3(budgetCost * (progressPct / 100));
  const plannedValue = round3(budgetCost * (plannedProgressPct / 100));
  const cpi = actualCost > 0 ? round2(earnedValue / actualCost) : null;
  // Sans planning de tâches, l'avancement n'est pas mesurable : pas d'indice de délai.
  const spi = plannedValue > 0 && input.tasks.length > 0 ? round2(earnedValue / plannedValue) : null;
  const estimateAtCompletion = cpi && cpi > 0 ? round3(budgetCost / cpi) : budgetCost;

  let health: ProjectFinancials["health"] = "on_track";
  if ((cpi !== null && cpi < 0.8) || budgetConsumedPct > 110 || (spi !== null && spi < 0.7)) health = "off_track";
  else if ((cpi !== null && cpi < 0.95) || budgetConsumedPct > 90 || (spi !== null && spi < 0.9)) health = "at_risk";

  return {
    budgetCost,
    budgetRevenue,
    budgetMargin: round3(budgetRevenue - budgetCost),
    budgetByCategory: byCategory,
    actualLaborCost,
    actualExpenseCost,
    actualCost,
    approvedHours,
    billableHours,
    utilizationPct: approvedHours > 0 ? round2((billableHours / approvedHours) * 100) : 0,
    billableTimeValue,
    billableExpenseValue,
    recognizedRevenue,
    invoicedHT,
    unbilledRevenue,
    grossMargin,
    marginPct,
    budgetConsumedPct,
    costVariance: round3(budgetCost - actualCost),
    progressPct,
    plannedProgressPct,
    earnedValue,
    plannedValue,
    cpi,
    spi,
    estimateAtCompletion,
    health,
  };
}

/** Transitions autorisées du cycle de vie projet. */
export const PROJECT_TRANSITIONS: Record<string, string[]> = {
  draft: ["active", "cancelled"],
  active: ["on_hold", "completed", "cancelled"],
  on_hold: ["active", "cancelled"],
  completed: ["closed", "active"],
  closed: [],
  cancelled: [],
};

export function canTransition(from: string, to: string): boolean {
  return (PROJECT_TRANSITIONS[from] ?? []).includes(to);
}

/** Transitions des feuilles de temps / notes de frais. */
export const ENTRY_TRANSITIONS: Record<string, string[]> = {
  draft: ["submitted"],
  submitted: ["approved", "rejected"],
  rejected: ["submitted"],
  approved: [],
};
