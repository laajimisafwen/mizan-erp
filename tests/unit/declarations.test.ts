import { describe, expect, it } from "vitest";
import { alphaField, buildAnnexOne, buildCnssFile, buildDecemp, numField, parseTaxId } from "@/lib/declarations";
import { weightedAverageCost } from "@/server/stock";
import { computePayslip, defaultPayrollParams } from "@/lib/tax/payroll";

const employer = { taxId: "1234567/A/M/000", name: "Société Démo", activity: "Conseil", city: "Tunis", address: "Rue du Lac", postalCode: "1053" };
const ben = {
  idType: 2 as const,
  idNumber: "01234567",
  name: "Ben Salah Ahmed",
  job: "Comptable",
  address: "Tunis",
  maritalStatus: 2,
  children: 2,
  periodStart: "2026-01-01",
  periodEnd: "2026-12-31",
  days: 365,
  taxableIncome: 21676.8,
  benefitsInKind: 0,
  grossTaxable: 24000,
  reinvested: 0,
  withholding: 3044.2,
  withholdingForeign: 0,
  css: 95.884,
  netPaid: 18536.716,
};

describe("Champs à largeur fixe", () => {
  it("montants en millimes cadrés à droite", () => {
    expect(numField(1234.567, 15)).toBe("000000001234567");
    expect(numField(0, 5)).toBe("00000");
    expect(numField(42, 6, false)).toBe("000042");
  });
  it("texte en majuscules sans accents", () => {
    expect(alphaField("Société Générale", 20)).toBe("SOCIETE GENERALE    ");
    expect(alphaField("abc", 2)).toBe("AB");
  });
  it("découpage du matricule fiscal", () => {
    expect(parseTaxId("1234567/A/M/000")).toEqual({ matricule: "1234567", key: "A", category: "M", establishment: "000" });
    expect(() => parseTaxId("ABC")).toThrow(/Matricule/);
  });
});

describe("Déclaration d'employeur — cahier des charges DGI 2025", () => {
  const file = buildAnnexOne(employer, 2026, [ben, { ...ben, idNumber: "07654321", name: "Trabelsi Mariem" }]);
  const lines = file.split("\r\n").slice(0, -1);
  it("Annexe I : E1 + 2 L1 + T1, tous de 399 caractères", () => {
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => l.length === 399)).toBe(true);
    expect(lines.map((l) => l.slice(0, 2))).toEqual(["E1", "L1", "L1", "T1"]);
  });
  it("en-tête : matricule, exercice, type An1, nombre de bénéficiaires", () => {
    expect(lines[0].slice(2, 9)).toBe("1234567");
    expect(lines[0].slice(14, 18)).toBe("2026");
    expect(lines[0].slice(18, 21)).toBe("An1");
    expect(lines[0].slice(22, 28)).toBe("000002");
  });
  it("bénéficiaire : CIN, situation, période, revenus (positions 261-380)", () => {
    const l = lines[1];
    expect(l.slice(18, 24)).toBe("000001");
    expect(l.slice(24, 25)).toBe("2");
    expect(l.slice(25, 33)).toBe("01234567");
    expect(l.slice(238, 239)).toBe("2");
    expect(l.slice(241, 249)).toBe("01012026");
    expect(l.slice(260, 275)).toBe(numField(21676.8, 15));
    expect(l.slice(320, 335)).toBe(numField(3044.2, 15));
    expect(l.slice(350, 365)).toBe(numField(95.884, 15));
  });
  it("totaux T1 = somme des bénéficiaires", () => {
    expect(lines[3].slice(320, 335)).toBe(numField(6088.4, 15));
  });
  it("récapitulatif DECEMP : 51 enregistrements de 38 caractères", () => {
    const rec = buildDecemp(employer, 2026, { base: 43353.6, withheld: 6088.4 }).split("\r\n").slice(0, -1);
    expect(rec).toHaveLength(51);
    expect(rec.every((l) => l.length === 38)).toBe(true);
    expect(rec[0].slice(0, 3)).toBe("000");
    expect(rec[0].slice(19, 26)).toBe("0111111");
    expect(rec[1].slice(0, 3)).toBe("010");
    expect(rec[50].slice(0, 3)).toBe("999");
    expect(rec[50].slice(23)).toBe(numField(6088.4, 15));
  });
});

describe("Fichier CNSS", () => {
  it("une ligne par assuré, montants en millimes", () => {
    const f = buildCnssFile("12345678", 2026, 1, [{ cnssNumber: "1234567801", name: "Ben Ali Salma", cin: "08123456", months: [2000, 2000, 2100] }]);
    const l = f.trimEnd();
    expect(l.slice(0, 10)).toBe("0012345678");
    expect(l.slice(10, 11)).toBe("1");
    expect(l.slice(11, 15)).toBe("2026");
    expect(l.endsWith(numField(6100, 10))).toBe(true);
  });
});

describe("Stock : coût moyen pondéré (CMUP)", () => {
  it.each([
    [10, 100, 10, 120, 110],
    [0, 0, 5, 50, 50],
    [-2, 40, 4, 60, 60],
  ])("stock %d à %d + entrée %d à %d → %d", (q, c, iq, ic, exp) => {
    expect(weightedAverageCost(q, c, iq, ic)).toBe(exp);
  });
});

describe("Avantages en nature", () => {
  it("soumis CNSS et IRPP mais non versés dans le net", () => {
    const p = defaultPayrollParams(2026);
    const fam = { headOfFamily: false, children: 0, studentChildren: 0, disabledChildren: 0, dependentParents: 0 };
    const a = computePayslip({ baseSalary: 2000, family: fam }, p);
    const b = computePayslip({ baseSalary: 2000, items: [{ label: "Voiture de fonction", amount: 300, cnss: true, taxable: true, inKind: true }], family: fam }, p);
    expect(b.grossSalary).toBe(2300);
    expect(b.cnssEmployee).toBeGreaterThan(a.cnssEmployee);
    expect(b.irppMonthly).toBeGreaterThan(a.irppMonthly);
    expect(b.inKindTotal).toBe(300);
    expect(b.netSalary).toBeLessThan(a.netSalary);
  });
});
