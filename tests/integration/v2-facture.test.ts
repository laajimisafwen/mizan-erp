import { beforeAll, describe, expect, it } from "vitest";
import { createTenant, createTestDb } from "../helpers/db";
import type { DB } from "@/db";
import type { Ctx } from "@/server/core";
import { createCustomer, createProduct } from "@/server/catalog";
import {
  addPayment,
  convertQuote,
  createDocument,
  createFullCreditNote,
  deleteDraft,
  documentCounters,
  getDocument,
  invoiceDeliveries,
  listPayments,
  salesJournal,
  uninvoicedDeliveries,
  validateDocument,
  vatSummary,
} from "@/server/sales";
import {
  certificateFromReceipt,
  closeYear,
  createCategory,
  createSupplier,
  createWithholdingCertificate,
  deleteCategory,
  listCertificates,
  reopenYear,
  setInitialNumber,
  updateCatalogSettings,
  updateLayout,
  updateLogo,
} from "@/server/facture-admin";
import { createInventory, getInventory, productMovements, setInventoryCounts, stockLevels, validateInventory } from "@/server/stock";
import { setModule, updateOrganization } from "@/server/accounts";

let db: DB;
let ctx: Ctx;
let customerId: string;
let supplierId: string;
let laptop: { id: string };
let service: { id: string };

beforeAll(async () => {
  db = await createTestDb();
  ctx = await createTenant(db);
  customerId = (await createCustomer(db, ctx, { name: "Client Stock", withholdingRate: 1.5 })).id;
  supplierId = (await createSupplier(db, ctx, { name: "Fournisseur Info SARL", taxId: "7777777/B/M/000", withholdingRate: 1.5 })).id;
  const cat = await createCategory(db, ctx, { name: "Matériel informatique" });
  laptop = await createProduct(db, ctx, { name: "PC portable", kind: "product", unitPrice: 3000, vatRate: 19, trackStock: true, minStock: 2, categoryId: cat.id, purchasePrice: 0 });
  service = await createProduct(db, ctx, { name: "Installation", unitPrice: 200, vatRate: 19 });
});

const pc = (q: number, price = 3000) => ({ productId: laptop.id, description: "PC portable", quantity: q, unitPrice: price, vatRate: 19 });

describe("Achats : bon d'entrée, stock et CMUP", () => {
  it("bon d'entrée validé → entrée en stock et coût moyen pondéré", async () => {
    const be1 = await createDocument(db, ctx, { type: "receipt", supplierId, supplierRef: "FAF-001", issueDate: "2026-01-10", lines: [{ ...pc(10), unitCost: 2000, unitPrice: 2000 }] });
    const v = await validateDocument(db, ctx, be1.id);
    expect(v.number).toBe("BE-2026-00001");
    expect(v.totalHT).toBe(20000);
    const be2 = await createDocument(db, ctx, { type: "receipt", supplierId, issueDate: "2026-01-20", lines: [{ ...pc(10), unitCost: 2200, unitPrice: 2200 }] });
    await validateDocument(db, ctx, be2.id);
    const [p] = (await stockLevels(db, ctx)).filter((x) => x.id === laptop.id);
    expect(p.stockQty).toBe(20);
    expect(p.purchasePrice).toBe(2100);
    expect(p.value).toBe(42000);
  });

  it("certificat de retenue depuis un bon d'entrée, puis doublon refusé", async () => {
    const docs = await db.query.documents.findMany({ where: (d, { eq }) => eq(d.type, "receipt"), orderBy: (d, { asc }) => asc(d.issueDate) });
    const c = await certificateFromReceipt(db, ctx, docs[0].id, "2026-01-31");
    expect(c.rate).toBe(1.5);
    expect(c.amount).toBe(357); // 1,5 % de 23 800 TTC
    await expect(certificateFromReceipt(db, ctx, docs[0].id, "2026-01-31")).rejects.toThrow(/existe déjà/);
    const manual = await createWithholdingCertificate(db, ctx, { supplierId, date: "2026-02-01", grossAmount: 1000, rate: 10, nature: "Honoraires" });
    expect(manual.amount).toBe(100);
    expect((await listCertificates(db, ctx)).length).toBe(2);
  });
});

describe("Ventes : BL, bon de sortie, facture, stock", () => {
  it("devis → bon de livraison → stock sortant ; BL regroupés en une facture sans double sortie", async () => {
    const q = await createDocument(db, ctx, { type: "quote", customerId, issueDate: "2026-02-01", lines: [pc(3)] });
    await validateDocument(db, ctx, q.id);
    const bl1 = await convertQuote(db, ctx, q.id, "delivery", "2026-02-02");
    expect(bl1.type).toBe("delivery");
    await validateDocument(db, ctx, bl1.id);
    const bl2 = await createDocument(db, ctx, { type: "delivery", customerId, issueDate: "2026-02-03", lines: [pc(2), { productId: service.id, description: "Installation", quantity: 2, unitPrice: 200, vatRate: 19 }] });
    await validateDocument(db, ctx, bl2.id);
    expect((await stockLevels(db, ctx)).find((p) => p.id === laptop.id)!.stockQty).toBe(15);
    expect((await uninvoicedDeliveries(db, ctx)).length).toBe(2);
    const inv = await invoiceDeliveries(db, ctx, [bl1.id, bl2.id], "2026-02-05");
    expect(inv.totalHT).toBe(15400);
    await validateDocument(db, ctx, inv.id);
    expect((await stockLevels(db, ctx)).find((p) => p.id === laptop.id)!.stockQty).toBe(15); // pas de double sortie
    expect((await uninvoicedDeliveries(db, ctx)).length).toBe(0);
    await expect(invoiceDeliveries(db, ctx, [bl1.id], "2026-02-06")).rejects.toThrow(/déjà facturé/);
  });

  it("stock insuffisant refusé", async () => {
    const d = await createDocument(db, ctx, { type: "delivery", customerId, issueDate: "2026-02-10", lines: [pc(100)] });
    await expect(validateDocument(db, ctx, d.id)).rejects.toThrow(/Stock insuffisant/);
    await deleteDraft(db, ctx, d.id);
  });

  it("bon de sortie (sans client) et facture directe sortent du stock ; l'avoir le réintègre", async () => {
    const bs = await createDocument(db, ctx, { type: "exit", issueDate: "2026-02-11", lines: [pc(1)], notes: "Usage interne" });
    expect((await validateDocument(db, ctx, bs.id)).number).toBe("BS-2026-00001");
    const inv = await createDocument(db, ctx, { type: "invoice", customerId, issueDate: "2026-02-12", lines: [pc(2)] });
    await validateDocument(db, ctx, inv.id);
    expect((await stockLevels(db, ctx)).find((p) => p.id === laptop.id)!.stockQty).toBe(12);
    const cn = await createFullCreditNote(db, ctx, inv.id, "2026-02-13");
    await validateDocument(db, ctx, cn.id);
    expect((await stockLevels(db, ctx)).find((p) => p.id === laptop.id)!.stockQty).toBe(14);
    const mv = await productMovements(db, ctx, laptop.id);
    expect(mv.map((m) => m.kind)).toEqual(expect.arrayContaining(["receipt", "delivery", "exit", "invoice", "credit"]));
  });

  it("note d'honoraires : RS 3 % sans seuil, timbre, pas de FODEC", async () => {
    const c2 = await createCustomer(db, ctx, { name: "Société cliente honoraires" });
    const nh = await createDocument(db, ctx, { type: "fee_note", customerId: c2.id, issueDate: "2026-03-01", lines: [{ description: "Mission d'audit", quantity: 1, unitPrice: 500, vatRate: 19, fodec: true }] });
    expect(nh.totalFodec).toBe(0);
    expect(nh.stampDuty).toBe(1);
    expect(nh.withholdingAmount).toBe(17.85); // 3 % de 595
    const v = await validateDocument(db, ctx, nh.id);
    expect(v.number).toBe("NH-2026-00001");
    await addPayment(db, ctx, { documentId: nh.id, date: "2026-03-10", amount: 100, method: "check", reference: "CHQ-1", bank: "BIAT", dueDate: "2026-04-10" });
    const pays = await listPayments(db, ctx);
    expect(pays[0].payment.bank).toBe("BIAT");
    expect((await getDocument(db, ctx, nh.id)).status).toBe("partial");
  });
});

describe("Inventaire", () => {
  it("écarts d'inventaire comptabilisés à la validation", async () => {
    const inv = await createInventory(db, ctx, "2026-03-31");
    const { lines } = await getInventory(db, ctx, inv.id);
    expect(lines[0].line.expectedQty).toBe(14);
    await expect(validateInventory(db, ctx, inv.id)).rejects.toThrow(/comptées/);
    await setInventoryCounts(db, ctx, inv.id, { [lines[0].line.id]: 13 });
    expect(await validateInventory(db, ctx, inv.id)).toBe(1);
    expect((await stockLevels(db, ctx)).find((p) => p.id === laptop.id)!.stockQty).toBe(13);
    await expect(validateInventory(db, ctx, inv.id)).rejects.toThrow(/déjà validé/);
  });
});

describe("Journal de vente et TVA", () => {
  it("ventile par taux, déduit les avoirs, calcule la TVA à payer", async () => {
    const j = await salesJournal(db, ctx, "2026-01-01", "2026-12-31");
    expect(j.lines.length).toBe(4); // 2 factures, 1 avoir, 1 note d'honoraires
    expect(j.totals.totalHT).toBe(15400 + 6000 - 6000 + 500);
    const v = await vatSummary(db, ctx, "2026-01-01", "2026-12-31");
    expect(v.collected).toBe(j.totals.totalVat);
    expect(v.deductible).toBe(7980); // 19 % de 42 000
    expect(v.payable).toBe(Math.round((v.collected - 7980) * 1000) / 1000);
  });
});

describe("Données et paramètres", () => {
  it("catégorie utilisée non supprimable", async () => {
    const cats = await db.query.productCategories.findMany();
    await expect(deleteCategory(db, ctx, cats[0].id)).rejects.toThrow(/utilisée/);
  });

  it("TVA : seuls les taux légaux et actifs sont acceptés", async () => {
    await expect(updateCatalogSettings(db, ctx, { vatRates: [19, 18] })).rejects.toThrow(/loi/);
    await updateCatalogSettings(db, ctx, { vatRates: [19, 7], units: ["U", "Kg", "U"] });
    await expect(createDocument(db, ctx, { type: "quote", customerId, issueDate: "2026-04-01", lines: [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 13 }] })).rejects.toThrow(/n'est pas activé/);
    await updateCatalogSettings(db, ctx, { vatRates: [19, 13, 7, 0] });
  });

  it("mise en page et logo validés", async () => {
    await expect(updateLayout(db, ctx, { primaryColor: "bleu" })).rejects.toThrow(/Couleur/);
    await updateLayout(db, ctx, { primaryColor: "#1d4ed8", showQr: false, footerText: "Merci" });
    await expect(updateLogo(db, ctx, "data:text/html;base64,AAA")).rejects.toThrow(/Format/);
    await updateLogo(db, ctx, "data:image/png;base64,iVBORw0KGgo=");
  });

  it("numéro initial : appliqué si aucun document numéroté sur l'année", async () => {
    await setInitialNumber(db, ctx, "invoice", 2027, 150);
    const d = await createDocument(db, ctx, { type: "invoice", customerId, issueDate: "2027-01-05", lines: [{ description: "x", quantity: 1, unitPrice: 10, vatRate: 19 }] });
    expect((await validateDocument(db, ctx, d.id)).number).toBe("FA-2027-00150");
    await expect(setInitialNumber(db, ctx, "invoice", 2027, 1)).rejects.toThrow(/déjà été numérotés/);
  });

  it("compteur de documents et quota d'abonnement", async () => {
    const c = await documentCounters(db, ctx, 2026);
    expect(c.byType.invoice.validated).toBe(2);
    expect(c.quota).toBe(1000);
    await updateOrganization(db, ctx, { subscription: { docQuota: c.used } } as never);
    const d = await createDocument(db, ctx, { type: "quote", customerId, issueDate: "2026-05-01", lines: [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 19 }] });
    await expect(validateDocument(db, ctx, d.id)).rejects.toThrow(/Quota/);
    await updateOrganization(db, ctx, { subscription: { docQuota: 1000 } } as never);
    await validateDocument(db, ctx, d.id);
  });

  it("clôture de l'année : brouillons bloquants, puis documents verrouillés", async () => {
    const draft = await createDocument(db, ctx, { type: "quote", customerId, issueDate: "2026-06-01", lines: [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 19 }] });
    await expect(closeYear(db, ctx, 2026)).rejects.toThrow(/brouillon/);
    await validateDocument(db, ctx, draft.id);
    await closeYear(db, ctx, 2026);
    await expect(createDocument(db, ctx, { type: "invoice", customerId, issueDate: "2026-12-01", lines: [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 19 }] })).rejects.toThrow(/clôturée/);
    await reopenYear(db, ctx, 2026);
    await createDocument(db, ctx, { type: "quote", customerId, issueDate: "2026-12-01", lines: [{ description: "x", quantity: 1, unitPrice: 1, vatRate: 19 }] });
  });

  it("applications : au moins une doit rester active", async () => {
    await setModule(db, ctx, "paie", false);
    await setModule(db, ctx, "projets", false);
    await expect(setModule(db, ctx, "facture", false)).rejects.toThrow(/Au moins une/);
    await setModule(db, ctx, "paie", true);
    await setModule(db, ctx, "projets", true);
  });
});
