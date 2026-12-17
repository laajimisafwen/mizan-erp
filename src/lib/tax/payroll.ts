/**
 * Moteur de paie tunisien (secteur privé, régime général non agricole).
 *
 * Méthode : retenue à la source IRPP par annualisation du salaire imposable du mois.
 * Sources : Code de l'IRPP et de l'IS (art. 25, 40, 44, 53), LF 2025 (nouveau barème à 8 tranches,
 * cotisation perte d'emploi 0,5 % + 0,5 %), LF 2026 art. 87 (CSS 0,5 % pour les personnes physiques
 * en 2026, retour à 1 % à partir du 1er janvier 2027).
 *
 * Tous les taux sont paramétrables par société (PayrollParams) pour suivre les lois de finances.
 */
import { round3 } from "../money";

export interface TaxBracket {
  /** Borne supérieure de la tranche (TND/an), null = sans plafond. */
  upTo: number | null;
  rate: number; // %
}

/** Barème IRPP en vigueur depuis le 1er janvier 2025 (LF 2025). */
export const IRPP_BRACKETS_2025: TaxBracket[] = [
  { upTo: 5000, rate: 0 },
  { upTo: 10000, rate: 15 },
  { upTo: 20000, rate: 25 },
  { upTo: 30000, rate: 30 },
  { upTo: 40000, rate: 33 },
  { upTo: 50000, rate: 36 },
  { upTo: 70000, rate: 38 },
  { upTo: null, rate: 40 },
];

export interface PayrollParams {
  year: number;
  brackets: TaxBracket[];
  cnssEmployeeRate: number; // % (9,68 % depuis 2025 = 9,18 % + 0,5 % perte d'emploi)
  cnssEmployerRate: number; // % (17,07 % depuis 2025)
  workAccidentRate: number; // % accident du travail, 0,4 % à 4 % selon secteur
  tfpRate: number; // % taxe de formation professionnelle (1 % industrie, 2 % autres)
  foprolosRate: number; // % FOPROLOS (1 %)
  cssRate: number; // % contribution sociale de solidarité
  cssExemptionThreshold: number; // revenu net imposable annuel ≤ seuil → CSS = 0
  professionalExpensesRate: number; // % abattement frais professionnels
  professionalExpensesCap: number; // plafond annuel
  headOfFamilyDeduction: number;
  childDeduction: number;
  maxChildren: number;
  studentChildDeduction: number;
  disabledChildDeduction: number;
  dependentParentRate: number; // % du revenu net
  dependentParentCap: number; // plafond par parent
}

/** Paramètres légaux par défaut pour une année donnée. */
export function defaultPayrollParams(year: number): PayrollParams {
  return {
    year,
    brackets: IRPP_BRACKETS_2025,
    cnssEmployeeRate: year >= 2025 ? 9.68 : 9.18,
    cnssEmployerRate: year >= 2025 ? 17.07 : 16.57,
    workAccidentRate: 0.4,
    tfpRate: 2,
    foprolosRate: 1,
    // LF 2025/2026 : réduction temporaire à 0,5 % pour 2025-2026 ; 1 % à partir de 2027.
    cssRate: year >= 2027 ? 1 : 0.5,
    cssExemptionThreshold: 5000,
    professionalExpensesRate: 10,
    professionalExpensesCap: 2000,
    headOfFamilyDeduction: 300,
    childDeduction: 100,
    maxChildren: 4,
    studentChildDeduction: 1000,
    disabledChildDeduction: 2000,
    dependentParentRate: 5,
    dependentParentCap: 150,
  };
}

/** Impôt annuel selon un barème progressif. */
export function progressiveTax(taxableIncome: number, brackets: TaxBracket[]): number {
  let remaining = Math.max(0, taxableIncome);
  let lower = 0;
  let tax = 0;
  for (const b of brackets) {
    const upper = b.upTo ?? Number.POSITIVE_INFINITY;
    const slice = Math.min(remaining, upper - lower);
    if (slice <= 0) break;
    tax += slice * (b.rate / 100);
    remaining -= slice;
    lower = upper;
  }
  return round3(tax);
}

export interface PayItem {
  label: string;
  amount: number;
  /** Soumis aux cotisations CNSS */
  cnss: boolean;
  /** Imposable à l'IRPP */
  taxable: boolean;
  /** Avantage en nature : entre dans les bases CNSS/IRPP mais n'est pas versé en numéraire */
  inKind?: boolean;
}

export interface FamilySituation {
  headOfFamily: boolean;
  children: number; // enfants à charge (< 20 ans, ou non scolarisés…)
  studentChildren: number; // étudiants non boursiers < 25 ans
  disabledChildren: number;
  dependentParents: number;
}

export interface PayslipInput {
  baseSalary: number; // salaire de base mensuel
  workingDays?: number; // jours ouvrables de référence du mois (26 par défaut — régime 48 h)
  absenceDays?: number; // absences non rémunérées
  weeklyHours?: number; // 40 ou 48
  overtimeHours?: number;
  overtimeRatePct?: number; // majoration, 125 % par défaut
  items?: PayItem[]; // primes et indemnités
  advance?: number; // avance sur salaire à déduire
  otherDeductions?: number; // prêt, opposition…
  family: FamilySituation;
  /** Nombre de mois de salaire servis dans l'année pour l'annualisation (12 par défaut). */
  annualizationFactor?: number;
}

export interface PayslipResult {
  baseSalary: number;
  absenceDeduction: number;
  overtimeAmount: number;
  itemsTotal: number;
  inKindTotal: number;
  grossSalary: number;
  cnssBase: number;
  cnssEmployee: number;
  taxableMonthly: number;
  annualTaxableGross: number;
  professionalExpenses: number;
  familyDeductions: number;
  annualTaxableIncome: number;
  irppAnnual: number;
  cssAnnual: number;
  irppMonthly: number;
  cssMonthly: number;
  advance: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  cnssEmployer: number;
  workAccident: number;
  tfp: number;
  foprolos: number;
  employerCharges: number;
  employerCost: number;
}

export class PayrollValidationError extends Error {}

export function familyDeductions(
  family: FamilySituation,
  netIncomeAfterExpenses: number,
  p: PayrollParams,
): number {
  let d = 0;
  if (family.headOfFamily) d += p.headOfFamilyDeduction;
  // Les déductions enfants (ordinaires + étudiants) sont limitées aux 4 premiers enfants ;
  // l'enfant handicapé est déduit quel que soit son rang.
  const children = Math.max(0, family.children);
  const students = Math.max(0, family.studentChildren);
  const regularSlots = Math.min(children, p.maxChildren);
  const studentSlots = Math.min(students, Math.max(0, p.maxChildren - regularSlots));
  d += regularSlots * p.childDeduction + studentSlots * p.studentChildDeduction;
  d += Math.max(0, family.disabledChildren) * p.disabledChildDeduction;
  const perParent = Math.min(
    round3(Math.max(0, netIncomeAfterExpenses) * (p.dependentParentRate / 100)),
    p.dependentParentCap,
  );
  d += Math.max(0, family.dependentParents) * perParent;
  return round3(d);
}

export function computePayslip(input: PayslipInput, params: PayrollParams): PayslipResult {
  if (!(input.baseSalary >= 0)) throw new PayrollValidationError("Le salaire de base est invalide");
  const workingDays = input.workingDays ?? 26;
  const absenceDays = input.absenceDays ?? 0;
  if (absenceDays < 0 || absenceDays > workingDays)
    throw new PayrollValidationError("Le nombre de jours d'absence est invalide");
  if ((input.overtimeHours ?? 0) < 0) throw new PayrollValidationError("Heures supplémentaires invalides");

  const weeklyHours = input.weeklyHours ?? 48;
  const monthlyHours = (weeklyHours * 52) / 12;
  const items = input.items ?? [];

  const absenceDeduction = round3((input.baseSalary / workingDays) * absenceDays);
  const hourlyRate = input.baseSalary / monthlyHours;
  const overtimeAmount = round3(hourlyRate * (input.overtimeHours ?? 0) * ((input.overtimeRatePct ?? 125) / 100));
  const itemsTotal = round3(items.reduce((a, i) => a + i.amount, 0));

  const salaryPart = round3(input.baseSalary - absenceDeduction + overtimeAmount);
  const grossSalary = round3(salaryPart + itemsTotal);

  const cnssBase = round3(salaryPart + items.filter((i) => i.cnss).reduce((a, i) => a + i.amount, 0));
  const cnssEmployee = round3(cnssBase * (params.cnssEmployeeRate / 100));

  const taxableGross = round3(salaryPart + items.filter((i) => i.taxable).reduce((a, i) => a + i.amount, 0));
  const taxableMonthly = round3(Math.max(0, taxableGross - cnssEmployee));

  const factor = input.annualizationFactor ?? 12;
  const annualTaxableGross = round3(taxableMonthly * factor);
  const professionalExpenses = round3(
    Math.min(annualTaxableGross * (params.professionalExpensesRate / 100), params.professionalExpensesCap),
  );
  const netAfterExpenses = round3(annualTaxableGross - professionalExpenses);
  const famDeductions = familyDeductions(input.family, netAfterExpenses, params);
  const annualTaxableIncome = round3(Math.max(0, netAfterExpenses - famDeductions));

  const irppAnnual = progressiveTax(annualTaxableIncome, params.brackets);
  const cssAnnual =
    annualTaxableIncome > params.cssExemptionThreshold
      ? round3(annualTaxableIncome * (params.cssRate / 100))
      : 0;
  const irppMonthly = round3(irppAnnual / factor);
  const cssMonthly = round3(cssAnnual / factor);

  const advance = round3(input.advance ?? 0);
  const otherDeductions = round3(input.otherDeductions ?? 0);
  const totalDeductions = round3(cnssEmployee + irppMonthly + cssMonthly + advance + otherDeductions);
  const inKindTotal = round3(items.filter((i) => i.inKind).reduce((a, i) => a + i.amount, 0));
  // Les avantages en nature sont déjà « perçus » : ils ne sont pas versés avec le net.
  const netSalary = round3(grossSalary - totalDeductions - inKindTotal);

  const cnssEmployer = round3(cnssBase * (params.cnssEmployerRate / 100));
  const workAccident = round3(cnssBase * (params.workAccidentRate / 100));
  const tfp = round3(grossSalary * (params.tfpRate / 100));
  const foprolos = round3(grossSalary * (params.foprolosRate / 100));
  const employerCharges = round3(cnssEmployer + workAccident + tfp + foprolos);

  return {
    baseSalary: round3(input.baseSalary),
    absenceDeduction,
    overtimeAmount,
    itemsTotal,
    inKindTotal,
    grossSalary,
    cnssBase,
    cnssEmployee,
    taxableMonthly,
    annualTaxableGross,
    professionalExpenses,
    familyDeductions: famDeductions,
    annualTaxableIncome,
    irppAnnual,
    cssAnnual,
    irppMonthly,
    cssMonthly,
    advance,
    otherDeductions,
    totalDeductions,
    netSalary,
    cnssEmployer,
    workAccident,
    tfp,
    foprolos,
    employerCharges,
    employerCost: round3(grossSalary + employerCharges),
  };
}

/**
 * Calcul inverse : salaire de base nécessaire pour obtenir un net cible (simulateur « net → brut »).
 * Recherche par dichotomie (le net est monotone croissant en fonction du brut).
 */
export function grossFromNet(
  targetNet: number,
  family: FamilySituation,
  params: PayrollParams,
): number {
  let lo = targetNet;
  let hi = targetNet * 3 + 1000;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const net = computePayslip({ baseSalary: mid, family }, params).netSalary;
    if (net < targetNet) lo = mid;
    else hi = mid;
  }
  return round3(hi);
}

/** Trimestre CNSS (1 à 4) d'un mois (1 à 12). */
export function cnssQuarter(month: number): number {
  return Math.ceil(month / 3);
}
