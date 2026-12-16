import { beforeAll, describe, expect, it } from "vitest";
import { createTenant, createTestDb } from "../helpers/db";
import type { DB } from "@/db";
import type { Ctx } from "@/server/core";
import { createCustomer, createProduct, listCustomers, updateCustomer } from "@/server/catalog";
import {
  addPayment,
  convertQuoteToInvoice,
  createDocument,
  createFullCreditNote,
  deleteDraft,
  getDocument,
  listDocuments,
  overdueInvoices,
  setQuoteStatus,
  updateDraftDocument,
  validateDocument,
} from "@/server/sales";
import { authenticate, registerOrganization, updateOrganization } from "@/server/accounts";

let db: DB;
let ctx: Ctx;
let customerId: string;
let publicCustomerId: string;

beforeAll(async () => {
  db = await createTestDb();
  ctx = await createTenant(db);
  customerId = (await createCustomer(db, ctx, { name: "Sotec SA", taxId: "1234567/A/M/000", paymentTermsDays: 30 })).id;
  publicCustomerId = (
    await createCustomer(db, ctx, { name: "Ministère X", kind: "public", withholdingRate: 1.5, vatWithholdingRate: 25 })
  ).id;
});

const line = (unitPrice: number, quantity = 1, vatRate = 19) => ({ description: "Prestation", quantity, unitPrice, vatRate });

describe("Comptes et sécurité", () => {
  it("inscription + authentification", async () => {
    await registerOrganization(db, { orgName: "Talan Demo", name: "Safwene", email: "Safwene@Demo.tn", password: "secret1234" });
    expect(await authenticate(db, "safwene@demo.tn", "secret1234")).toBeTruthy();
    expect(await authenticate(db, "safwene@demo.tn", "mauvais")).toBeNull();
  });
  it("e-mail en double refusé", async () => {
    await expect(
      registerOrganization(db, { orgName: "X", name: "Y", email: "safwene@demo.tn", password: "secret1234" }),
    ).rejects.toThrow(/existe déjà/);
  });
  it("mot de passe trop court refusé", async () => {
    await expect(registerOrganization(db, { orgName: "X", name: "Y", email: "a@b.tn", password: "123" })).rejects.toThrow(/8 caractères/);
  });
  it("un rôle « employé » ne peut pas facturer", async () => {
    const emp: Ctx = { ...ctx, role: "employee" };
    await expect(createCustomer(db, emp, { name: "Interdit" })).rejects.toThrow(/droits/);
  });
  it("isolation multi-société : une autre société ne voit pas mes clients", async () => {
    const other = await createTenant(db);
    expect(await listCustomers(db, other)).toHaveLength(0);
    await expect(updateCustomer(db, other, customerId, { name: "Hack" })).rejects.toThrow(/introuvable/);
  });
});

describe("Référentiels", () => {
  it("codes clients séquentiels", async () => {
    const list = await listCustomers(db, ctx);
    expect(list.map((c) => c.code).sort()).toEqual(["CL-0001", "CL-0002"]);
  });
  it("matricule fiscal invalide refusé", async () => {
    await expect(createCustomer(db, ctx, { name: "Bad", taxId: "ABC" })).rejects.toThrow(/Matricule/);
  });
  it("article avec référence automatique et doublon refusé", async () => {
    const p = await createProduct(db, ctx, { name: "Journée de conseil BC", unitPrice: 800, vatRate: 19, kind: "service", unit: "J" });
    expect(p.reference).toBe("ART-0001");
    await expect(createProduct(db, ctx, { reference: "ART-0001", name: "Dup", unitPrice: 1, vatRate: 19 })).rejects.toThrow(/existe déjà/);
  });
});

describe("Cycle devis → facture → règlement → avoir", () => {
  let quoteId: string;
  let invoiceId: string;

  it("crée un devis brouillon sans timbre", async () => {
    const q = await createDocument(db, ctx, {
      type: "quote",
      customerId,
      issueDate: "2026-03-01",
      lines: [line(800, 5), { description: "Matériel", quantity: 2, unitPrice: 500, vatRate: 13, fodec: true }],
    });
    quoteId = q.id;
    expect(q.status).toBe("draft");
    expect(q.number).toBeNull();
    expect(q.stampDuty).toBe(0);
    expect(q.totalHT).toBe(5000);
  });

  it("modifie le brouillon puis l'envoie (numéro DV-2026-00001)", async () => {
    await updateDraftDocument(db, ctx, quoteId, { customerId, issueDate: "2026-03-02", lines: [line(800, 6)] });
    const sent = await validateDocument(db, ctx, quoteId);
    expect(sent.status).toBe("sent");
    expect(sent.number).toBe("DV-2026-00001");
    await expect(updateDraftDocument(db, ctx, quoteId, { customerId, issueDate: "2026-03-02", lines: [line(1)] })).rejects.toThrow(/brouillons/);
  });

  it("accepte le devis puis le transforme en facture (une seule fois)", async () => {
    await setQuoteStatus(db, ctx, quoteId, "accepted");
    const inv = await convertQuoteToInvoice(db, ctx, quoteId, "2026-03-10");
    invoiceId = inv.id;
    expect(inv.type).toBe("invoice");
    expect(inv.sourceDocumentId).toBe(quoteId);
    expect(inv.stampDuty).toBe(1);
    expect(inv.totalTTC).toBe(5713); // 4 800 + 912 + 1
    expect(inv.dueDate).toBe("2026-04-09"); // +30 jours
    await expect(convertQuoteToInvoice(db, ctx, quoteId, "2026-03-11")).rejects.toThrow(/déjà été transformé/);
  });

  it("règlement refusé sur une facture non validée", async () => {
    await expect(addPayment(db, ctx, { documentId: invoiceId, date: "2026-03-11", amount: 10, method: "cash" })).rejects.toThrow(/validée/);
  });

  it("validation : numérotation continue FA-2026-00001, FA-2026-00002", async () => {
    const v = await validateDocument(db, ctx, invoiceId);
    expect(v.number).toBe("FA-2026-00001");
    const other = await createDocument(db, ctx, { type: "invoice", customerId, issueDate: "2026-03-12", lines: [line(100)] });
    expect((await validateDocument(db, ctx, other.id)).number).toBe("FA-2026-00002");
    await expect(validateDocument(db, ctx, other.id)).rejects.toThrow(/déjà été validé/);
  });

  it("une facture validée ne peut pas être supprimée", async () => {
    await expect(deleteDraft(db, ctx, invoiceId)).rejects.toThrow(/avoir/);
  });

  it("règlements partiels puis solde ; dépassement refusé", async () => {
    await addPayment(db, ctx, { documentId: invoiceId, date: "2026-03-20", amount: 2000, method: "transfer", reference: "VIR-1" });
    let d = await getDocument(db, ctx, invoiceId);
    expect(d.status).toBe("partial");
    expect(d.balance).toBe(3713);
    await expect(addPayment(db, ctx, { documentId: invoiceId, date: "2026-03-21", amount: 5000, method: "check" })).rejects.toThrow(/dépasse/);
    await addPayment(db, ctx, { documentId: invoiceId, date: "2026-03-25", amount: 3713, method: "check" });
    d = await getDocument(db, ctx, invoiceId);
    expect(d.status).toBe("paid");
    expect(d.balance).toBe(0);
    expect(d.payments).toHaveLength(2);
  });

  it("avoir total sur facture (timbre non restitué) et plafond créditable", async () => {
    const inv2 = await createDocument(db, ctx, { type: "invoice", customerId, issueDate: "2026-04-01", lines: [line(1000)] });
    await validateDocument(db, ctx, inv2.id);
    const credit = await createFullCreditNote(db, ctx, inv2.id, "2026-04-05", "Erreur de facturation");
    expect(credit.stampDuty).toBe(0);
    expect(credit.totalTTC).toBe(1190);
    const v = await validateDocument(db, ctx, credit.id);
    expect(v.number).toBe("AV-2026-00001");
    const d = await getDocument(db, ctx, inv2.id);
    expect(d.credited).toBe(1190);
    expect(d.balance).toBe(1); // reste le timbre
    await expect(createFullCreditNote(db, ctx, inv2.id, "2026-04-06")).rejects.toThrow(/dépasse/);
  });

  it("avoir refusé sur une facture brouillon", async () => {
    const draft = await createDocument(db, ctx, { type: "invoice", customerId, issueDate: "2026-04-01", lines: [line(10)] });
    await expect(createFullCreditNote(db, ctx, draft.id, "2026-04-02")).rejects.toThrow(/facture validée/);
    await deleteDraft(db, ctx, draft.id);
  });

  it("refus du devis : transition contrôlée", async () => {
    const q = await createDocument(db, ctx, { type: "quote", customerId, issueDate: "2026-05-01", lines: [line(10)] });
    await expect(setQuoteStatus(db, ctx, q.id, "accepted")).rejects.toThrow(/envoyé/);
    await validateDocument(db, ctx, q.id);
    expect((await setQuoteStatus(db, ctx, q.id, "rejected")).status).toBe("rejected");
  });
});

describe("Fiscalité client", () => {
  it("organisme public : retenue à la source 1,5 % + retenue TVA 25 %", async () => {
    const inv = await createDocument(db, ctx, { type: "invoice", customerId: publicCustomerId, issueDate: "2026-06-01", lines: [line(5000)] });
    expect(inv.totalTTC).toBe(5951);
    expect(inv.withholdingAmount).toBe(89.25);
    expect(inv.vatWithholdingAmount).toBe(237.5);
    expect(inv.netToPay).toBe(5624.25);
  });

  it("timbre fiscal paramétrable par société (grande surface 2,000 TND)", async () => {
    const other = await createTenant(db);
    await updateOrganization(db, other, { stampDuty: 2 });
    const c = await createCustomer(db, other, { name: "Client" });
    const inv = await createDocument(db, other, { type: "invoice", customerId: c.id, issueDate: "2026-06-01", lines: [line(100)] });
    expect(inv.stampDuty).toBe(2);
    expect(inv.totalTTC).toBe(121);
  });

  it("factures en retard", async () => {
    const inv = await createDocument(db, ctx, { type: "invoice", customerId, issueDate: "2026-01-01", lines: [line(100)] });
    await validateDocument(db, ctx, inv.id);
    const overdue = await overdueInvoices(db, ctx, "2026-12-16");
    expect(overdue.map((o) => o.id)).toContain(inv.id);
  });

  it("liste filtrée par statut", async () => {
    const validated = await listDocuments(db, ctx, "invoice", "validated");
    expect(validated.every((d) => d.status === "validated")).toBe(true);
  });
});
