import { describe, expect, it } from "vitest";
import { computeInvoice, computeLine, InvoiceValidationError, paymentStatus } from "@/lib/tax/invoice";
import { amountToWordsTND, integerToFrench } from "@/lib/amount-in-words";
import { formatTND, round3 } from "@/lib/money";

describe("Calcul d'une ligne", () => {
  it("HT, remise, TVA 19 %", () => {
    const l = computeLine({ description: "Licence", quantity: 2, unitPrice: 150.5, discountPct: 10, vatRate: 19 });
    expect(l.grossHT).toBe(301);
    expect(l.discountAmount).toBe(30.1);
    expect(l.totalHT).toBe(270.9);
    expect(l.vatAmount).toBe(51.471);
    expect(l.totalTTC).toBe(322.371);
  });

  it("FODEC 1 % inclus dans l'assiette TVA", () => {
    const l = computeLine({ description: "Produit industriel", quantity: 1, unitPrice: 1000, vatRate: 19, fodec: true });
    expect(l.fodecAmount).toBe(10);
    expect(l.vatBase).toBe(1010);
    expect(l.vatAmount).toBe(191.9);
    expect(l.totalTTC).toBe(1201.9);
  });

  it("client en suspension de TVA → TVA 0", () => {
    const l = computeLine({ description: "Export", quantity: 1, unitPrice: 500, vatRate: 19 }, { vatExempt: true });
    expect(l.vatRate).toBe(0);
    expect(l.vatAmount).toBe(0);
  });

  it.each([
    [{ description: "", quantity: 1, unitPrice: 1, vatRate: 19 }, "désignation"],
    [{ description: "x", quantity: 0, unitPrice: 1, vatRate: 19 }, "quantité"],
    [{ description: "x", quantity: 1, unitPrice: -5, vatRate: 19 }, "prix"],
    [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 18 }, "TVA"],
    [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 19, discountPct: 120 }, "remise"],
  ])("refuse une ligne invalide (%s)", (line, msg) => {
    expect(() => computeLine(line)).toThrow(InvoiceValidationError);
    expect(() => computeLine(line)).toThrow(new RegExp(msg, "i"));
  });
});

describe("Totaux de facture", () => {
  const lines = [
    { description: "Conseil", quantity: 10, unitPrice: 120, vatRate: 19 },
    { description: "Livre", quantity: 3, unitPrice: 25, vatRate: 7 },
    { description: "Matériel", quantity: 2, unitPrice: 400, vatRate: 13, fodec: true },
  ];

  it("multi-taux avec récapitulatif TVA, FODEC et timbre", () => {
    const t = computeInvoice(lines, { stampDuty: 1 });
    expect(t.totalHT).toBe(2075);
    expect(t.totalFodec).toBe(8);
    expect(t.vatSummary).toEqual([
      { rate: 19, base: 1200, amount: 228 },
      { rate: 13, base: 808, amount: 105.04 },
      { rate: 7, base: 75, amount: 5.25 },
    ]);
    expect(t.totalVat).toBe(338.29);
    expect(t.stampDuty).toBe(1);
    expect(t.totalTTC).toBe(2422.29);
    expect(t.netToPay).toBe(2422.29);
  });

  it("retenue à la source 1,5 % au-delà du seuil de 1 000 TND (hors timbre)", () => {
    const t = computeInvoice(lines, { stampDuty: 1, withholdingRate: 1.5, withholdingThreshold: 1000 });
    expect(t.withholdingBase).toBe(2421.29);
    expect(t.withholdingAmount).toBe(36.319);
    expect(t.netToPay).toBe(round3(2422.29 - 36.319));
  });

  it("pas de retenue sous le seuil", () => {
    const t = computeInvoice([{ description: "Petit", quantity: 1, unitPrice: 100, vatRate: 19 }], {
      stampDuty: 1,
      withholdingRate: 1.5,
    });
    expect(t.withholdingAmount).toBe(0);
  });

  it("retenue TVA 25 % pour organisme public", () => {
    const t = computeInvoice([{ description: "Étude", quantity: 1, unitPrice: 5000, vatRate: 19 }], {
      stampDuty: 1,
      withholdingRate: 1.5,
      vatWithholdingRate: 25,
    });
    expect(t.totalVat).toBe(950);
    expect(t.vatWithholdingAmount).toBe(237.5);
    expect(t.withholdingAmount).toBe(89.25);
    expect(t.netToPay).toBe(round3(5951 - 237.5 - 89.25));
  });

  it("timbre grandes surfaces paramétrable (LF 2026)", () => {
    const t = computeInvoice([{ description: "Courses", quantity: 1, unitPrice: 100, vatRate: 19 }], { stampDuty: 2 });
    expect(t.totalTTC).toBe(121);
  });

  it("document vide refusé", () => {
    expect(() => computeInvoice([])).toThrow(InvoiceValidationError);
  });

  it("arrondi au millime sans dérive flottante", () => {
    const t = computeInvoice([{ description: "x", quantity: 3, unitPrice: 0.1, vatRate: 19 }]);
    expect(t.totalHT).toBe(0.3);
    expect(t.totalVat).toBe(0.057);
  });
});

describe("Statut de paiement", () => {
  it.each([
    [100, 0, "unpaid"],
    [100, 40, "partial"],
    [100, 100, "paid"],
    [100.001, 100.001, "paid"],
  ])("net %d payé %d → %s", (net, paid, status) => {
    expect(paymentStatus(net, paid)).toBe(status);
  });
});

describe("Montant en lettres", () => {
  it.each([
    [0, "zéro"],
    [1, "un"],
    [17, "dix-sept"],
    [21, "vingt et un"],
    [71, "soixante et onze"],
    [80, "quatre-vingts"],
    [81, "quatre-vingt-un"],
    [99, "quatre-vingt-dix-neuf"],
    [100, "cent"],
    [200, "deux cents"],
    [201, "deux cent un"],
    [1000, "mille"],
    [2000, "deux mille"],
    [80000, "quatre-vingt mille"],
    [1234567, "un million deux cent trente-quatre mille cinq cent soixante-sept"],
  ])("%d → %s", (n, words) => {
    expect(integerToFrench(n)).toBe(words);
  });

  it("dinars et millimes", () => {
    expect(amountToWordsTND(2422.29)).toBe("Deux mille quatre cent vingt-deux dinars et deux cent quatre-vingt-dix millimes");
    expect(amountToWordsTND(1)).toBe("Un dinar");
    expect(amountToWordsTND(0.5)).toBe("Zéro dinar et cinq cents millimes");
  });
});

it("formatage TND", () => {
  expect(formatTND(1234.5)).toBe("1 234,500 TND");
  expect(formatTND("0")).toBe("0,000 TND");
});
