import { describe, expect, it } from "vitest";
import {
  computePayslip,
  defaultPayrollParams,
  familyDeductions,
  grossFromNet,
  progressiveTax,
  IRPP_BRACKETS_2025,
  PayrollValidationError,
  cnssQuarter,
} from "@/lib/tax/payroll";

const p2026 = defaultPayrollParams(2026);
const single = { headOfFamily: false, children: 0, studentChildren: 0, disabledChildren: 0, dependentParents: 0 };

describe("Barème IRPP (LF 2025 — 8 tranches)", () => {
  it.each([
    [0, 0],
    [5000, 0],
    [10000, 750],
    [20000, 3250],
    [30000, 6250],
    [40000, 9550],
    [50000, 13150],
    [70000, 20750],
    [100000, 32750],
  ])("revenu imposable %d TND → impôt %d TND", (income, tax) => {
    expect(progressiveTax(income, IRPP_BRACKETS_2025)).toBe(tax);
  });

  it("taux effectifs publiés (presse tunisienne 2026)", () => {
    // 20 000 → 16,25 % ; 30 000 → 20,83 % ; 50 000 → 26,30 % ; 70 000 → 29,64 %
    expect(((progressiveTax(20000, IRPP_BRACKETS_2025) / 20000) * 100).toFixed(2)).toBe("16.25");
    expect(((progressiveTax(30000, IRPP_BRACKETS_2025) / 30000) * 100).toFixed(2)).toBe("20.83");
    expect(((progressiveTax(50000, IRPP_BRACKETS_2025) / 50000) * 100).toFixed(2)).toBe("26.30");
    expect(((progressiveTax(70000, IRPP_BRACKETS_2025) / 70000) * 100).toFixed(2)).toBe("29.64");
  });

  it("revenu négatif → 0", () => {
    expect(progressiveTax(-100, IRPP_BRACKETS_2025)).toBe(0);
  });
});

describe("Paramètres légaux par année", () => {
  it("2026 : CNSS 9,68 % / 17,07 %, CSS 0,5 %", () => {
    expect(p2026.cnssEmployeeRate).toBe(9.68);
    expect(p2026.cnssEmployerRate).toBe(17.07);
    expect(p2026.cssRate).toBe(0.5);
  });
  it("2027 : CSS rétablie à 1 %", () => {
    expect(defaultPayrollParams(2027).cssRate).toBe(1);
  });
  it("2024 : anciens taux CNSS 9,18 % / 16,57 %", () => {
    expect(defaultPayrollParams(2024).cnssEmployeeRate).toBe(9.18);
    expect(defaultPayrollParams(2024).cnssEmployerRate).toBe(16.57);
  });
});

describe("Bulletin de paie — cas de référence PwC (2 000 TND, chef de famille, 2 enfants)", () => {
  const r = computePayslip(
    { baseSalary: 2000, family: { ...single, headOfFamily: true, children: 2 } },
    p2026,
  );
  it("CNSS salariale 9,68 %", () => expect(r.cnssEmployee).toBe(193.6));
  it("frais professionnels plafonnés à 2 000 TND", () => expect(r.professionalExpenses).toBe(2000));
  it("déductions familiales 300 + 2×100", () => expect(r.familyDeductions).toBe(500));
  it("revenu net imposable annuel 19 176,800", () => expect(r.annualTaxableIncome).toBe(19176.8));
  it("IRPP annuel 3 044,200", () => expect(r.irppAnnual).toBe(3044.2));
  it("CSS annuelle 95,884 (0,5 %)", () => expect(r.cssAnnual).toBe(95.884));
  it("IRPP mensuel 253,683", () => expect(r.irppMonthly).toBe(253.683));
  it("CSS mensuelle 7,990", () => expect(r.cssMonthly).toBe(7.99));
  it("net à payer ≈ 1 544,727 TND", () => expect(r.netSalary).toBe(1544.727));
  it("charges patronales : CNSS 17,07 % + AT 0,4 % + TFP 2 % + FOPROLOS 1 %", () => {
    expect(r.cnssEmployer).toBe(341.4);
    expect(r.workAccident).toBe(8);
    expect(r.tfp).toBe(40);
    expect(r.foprolos).toBe(20);
    expect(r.employerCost).toBe(2409.4);
  });
});

describe("Bulletin de paie — autres scénarios", () => {
  it("SMIG-like : revenu imposable sous 5 000 TND → ni IRPP ni CSS", () => {
    const r = computePayslip({ baseSalary: 500, family: single }, p2026);
    expect(r.annualTaxableIncome).toBeLessThanOrEqual(5000);
    expect(r.irppMonthly).toBe(0);
    expect(r.cssMonthly).toBe(0);
    expect(r.netSalary).toBe(451.6);
  });

  it("absences non payées déduites sur base 26 jours", () => {
    const r = computePayslip({ baseSalary: 2600, absenceDays: 2, family: single }, p2026);
    expect(r.absenceDeduction).toBe(200);
    expect(r.grossSalary).toBe(2400);
  });

  it("heures supplémentaires majorées à 125 % (régime 40 h)", () => {
    const r = computePayslip({ baseSalary: 1733.333, weeklyHours: 40, overtimeHours: 10, family: single }, p2026);
    // taux horaire = 1733,333 / 173,333 = 10 → 10 h × 10 × 1,25 = 125
    expect(r.overtimeAmount).toBeCloseTo(125, 2);
  });

  it("indemnité non soumise CNSS ni IRPP n'impacte pas les retenues", () => {
    const base = computePayslip({ baseSalary: 1500, family: single }, p2026);
    const withAllowance = computePayslip(
      { baseSalary: 1500, items: [{ label: "Frais de mission", amount: 200, cnss: false, taxable: false }], family: single },
      p2026,
    );
    expect(withAllowance.cnssEmployee).toBe(base.cnssEmployee);
    expect(withAllowance.irppMonthly).toBe(base.irppMonthly);
    expect(withAllowance.netSalary).toBe(round(base.netSalary + 200));
  });

  it("prime imposable soumise CNSS augmente brut et retenues", () => {
    const r = computePayslip(
      { baseSalary: 1500, items: [{ label: "Prime de rendement", amount: 300, cnss: true, taxable: true }], family: single },
      p2026,
    );
    expect(r.grossSalary).toBe(1800);
    expect(r.cnssBase).toBe(1800);
    expect(r.cnssEmployee).toBe(174.24);
  });

  it("avances et prêts déduits du net", () => {
    const a = computePayslip({ baseSalary: 1500, family: single }, p2026);
    const b = computePayslip({ baseSalary: 1500, advance: 100, otherDeductions: 50, family: single }, p2026);
    expect(round(a.netSalary - b.netSalary)).toBe(150);
  });

  it("haut salaire : tranche à 40 %", () => {
    const r = computePayslip({ baseSalary: 10000, family: single }, p2026);
    expect(r.annualTaxableIncome).toBeGreaterThan(70000);
    expect(r.irppAnnual).toBe(progressiveTax(r.annualTaxableIncome, IRPP_BRACKETS_2025));
  });

  it("CSS 2027 doublée par rapport à 2026", () => {
    const a = computePayslip({ baseSalary: 3000, family: single }, p2026);
    const b = computePayslip({ baseSalary: 3000, family: single }, defaultPayrollParams(2027));
    expect(b.cssAnnual).toBeCloseTo(a.cssAnnual * 2, 2);
  });

  it("validation : absences > jours ouvrables refusées", () => {
    expect(() => computePayslip({ baseSalary: 1000, absenceDays: 30, family: single }, p2026)).toThrow(
      PayrollValidationError,
    );
  });

  it("validation : salaire négatif refusé", () => {
    expect(() => computePayslip({ baseSalary: -1, family: single }, p2026)).toThrow(PayrollValidationError);
  });
});

describe("Déductions familiales", () => {
  it("limite à 4 enfants", () => {
    expect(familyDeductions({ ...single, children: 6 }, 20000, p2026)).toBe(400);
  });
  it("étudiant non boursier 1 000 TND dans la limite des 4 enfants", () => {
    expect(familyDeductions({ ...single, children: 3, studentChildren: 2 }, 20000, p2026)).toBe(1300);
  });
  it("enfant handicapé 2 000 TND sans limite de rang", () => {
    expect(familyDeductions({ ...single, children: 4, disabledChildren: 1 }, 20000, p2026)).toBe(2400);
  });
  it("parent à charge : 5 % du revenu, plafonné à 150 TND", () => {
    expect(familyDeductions({ ...single, dependentParents: 1 }, 2000, p2026)).toBe(100);
    expect(familyDeductions({ ...single, dependentParents: 2 }, 20000, p2026)).toBe(300);
  });
});

describe("Simulateur net → brut", () => {
  it("retrouve le brut d'un net cible", () => {
    const fam = { ...single, headOfFamily: true, children: 2 };
    const gross = grossFromNet(1544.727, fam, p2026);
    expect(gross).toBeCloseTo(2000, 0);
  });
});

it("trimestre CNSS", () => {
  expect([1, 3, 4, 6, 7, 12].map(cnssQuarter)).toEqual([1, 1, 2, 2, 3, 4]);
});

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}
