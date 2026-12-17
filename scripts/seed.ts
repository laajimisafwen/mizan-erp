/**
 * Données de démonstration : société fictive « Carthage Digital SARL ».
 * Compte : demo@mizan.tn / Demo2026!   —   idempotent (ne fait rien si le compte existe).
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { getDb, type DB } from "../src/db";
import {
  appSettings, contracts, documents, opportunities, organizations, payslips, projectQuotes, projects, resourceRequests, timeEntries, users, withholdingCertificates,
} from "../src/db/schema";
import { registerOrganization, updateOrganization, createUser } from "../src/server/accounts";
import { createCustomer, createProduct } from "../src/server/catalog";
import {
  addPayment, convertQuote, convertQuoteToInvoice, createDocument, createFullCreditNote, invoiceDeliveries, setQuoteStatus, validateDocument,
} from "../src/server/sales";
import { certificateFromReceipt, createCategory, createSupplier, createWithholdingCertificate, updateLayout } from "../src/server/facture-admin";
import { createInventory, getInventory, setInventoryCounts, validateInventory } from "../src/server/stock";
import { createRubric, requestLeave, setLeaveStatus } from "../src/server/hr";
import { createExpenseCategory, createPriceList, createRole, setPriceLine } from "../src/server/pricing";
import { bookResource, createBooking, createResourceRequest, createSkill, listResourceRequests, setEmployeeRole, setEmployeeSkill } from "../src/server/resources";
import { activateQuote, addEstimate, addQuoteLine, createOpportunity, createProjectQuote, setOpportunityStage, winQuote } from "../src/server/po-sales";
import { createEmployee, createPayrollRun, getPayrollRun, setPayrollRunStatus, updatePayslipVariables } from "../src/server/payroll";
import {
  addBudgetLine, addMember, addMilestone, addTask, approveExpenses, approveTime, createProject,
  invoiceMilestone, invoiceProjectTimeAndMaterials, logExpense, logTime, setMilestoneReady, setProjectStatus,
  submitExpenses, submitTime, updateTaskProgress,
} from "../src/server/projects";
import type { Ctx } from "../src/server/core";

function weekdays(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Version du jeu de démo : l'augmenter régénère la démo existante au prochain déploiement. */
export const SEED_VERSION = 2;
const VERSION_KEY = "demo_seed_version";

/** Supprime une société de démo : d'abord les tables liées sans suppression en cascade, puis la société. */
async function resetOrganization(db: DB, orgId: string) {
  await db.delete(projectQuotes).where(eq(projectQuotes.orgId, orgId));
  for (const t of [opportunities, contracts, resourceRequests, timeEntries, payslips, withholdingCertificates, documents, projects] as const) {
    await db.delete(t).where(eq(t.orgId, orgId));
  }
  await db.delete(organizations).where(eq(organizations.id, orgId));
}

export async function seed(db: DB) {
  const exists = await db.select({ id: users.id, orgId: users.orgId }).from(users).where(eq(users.email, "demo@mizan.tn"));
  if (exists.length) {
    const [v] = await db.select().from(appSettings).where(eq(appSettings.key, VERSION_KEY));
    if (Number(v?.value ?? 1) >= SEED_VERSION) {
      console.log("ℹ Données de démo déjà présentes (version " + (v?.value ?? 1) + ")");
      return;
    }
    console.log("↻ Mise à jour de la démo vers la version " + SEED_VERSION);
    await resetOrganization(db, exists[0].orgId);
  }
  const { org, user } = await registerOrganization(db, {
    orgName: "Carthage Digital SARL",
    name: "Démo Administrateur",
    email: "demo@mizan.tn",
    password: "Demo2026!",
    taxId: "1234567/A/M/000",
    city: "Tunis",
  });
  const ctx: Ctx = { orgId: org.id, userId: user.id, role: "admin" };
  await updateOrganization(db, ctx, {
    legalForm: "SARL",
    tradeRegister: "B01234562020",
    cnssEmployerNumber: "123456-78",
    address: "Rue du Lac Biwa, Les Berges du Lac",
    postalCode: "1053",
    activity: "Conseil et intégration de systèmes ERP",
    phone: "+216 71 000 000",
    email: "contact@carthage-digital.tn",
    bankRib: "08006012345678901234",
  });
  await updateLayout(db, ctx, { primaryColor: "#1e4f8f", showLogo: true, showQr: true, showAmountInWords: true, showBankDetails: true, footerText: "Pénalités de retard : 1 % par mois de retard. Escompte pour paiement anticipé : néant.", signatureLabel: "Cachet et signature" });
  await createUser(db, ctx, { name: "Chef de projet Démo", email: "manager@mizan.tn", password: "Demo2026!", role: "manager" });

  // Clients
  const c = {
    jasmin: await createCustomer(db, ctx, { name: "Jasmin Retail SARL", taxId: "7654321/B/M/000", city: "Sousse", withholdingRate: 1.5, paymentTermsDays: 30 }),
    atlas: await createCustomer(db, ctx, { name: "Atlas Logistique SA", taxId: "1111111/C/A/000", city: "Sfax", withholdingRate: 1.5, paymentTermsDays: 60 }),
    djerba: await createCustomer(db, ctx, { name: "Djerba Hôtels Group", taxId: "2222222/D/P/000", city: "Djerba", paymentTermsDays: 30 }),
    office: await createCustomer(db, ctx, { name: "Office Régional de Démonstration", kind: "public", city: "Tunis", withholdingRate: 1.5, vatWithholdingRate: 25, paymentTermsDays: 90 }),
    export: await createCustomer(db, ctx, { name: "Euromed Export (totalement exportatrice)", taxId: "3333333/E/N/000", city: "Bizerte", vatExempt: true }),
  };

  // Catalogue : catégories, services et articles stockés
  const cat = {
    services: await createCategory(db, ctx, { name: "Services de conseil", description: "Prestations facturées à la journée" }),
    licences: await createCategory(db, ctx, { name: "Licences et abonnements" }),
    materiel: await createCategory(db, ctx, { name: "Matériel informatique", description: "Articles gérés en stock" }),
    edition: await createCategory(db, ctx, { name: "Édition" }),
  };
  const p = {
    consult: await createProduct(db, ctx, { name: "Journée de conseil Business Central", unit: "J", unitPrice: 800, vatRate: 19, categoryId: cat.services.id }),
    dev: await createProduct(db, ctx, { name: "Journée de développement AL / Power Platform", unit: "J", unitPrice: 650, vatRate: 19, categoryId: cat.services.id }),
    licence: await createProduct(db, ctx, { name: "Licence BC Essentials (utilisateur / mois)", unit: "Mois", unitPrice: 280, vatRate: 19, categoryId: cat.licences.id }),
    training: await createProduct(db, ctx, { name: "Formation utilisateurs (forfait)", unit: "Forfait", unitPrice: 1200, vatRate: 19, categoryId: cat.services.id }),
    server: await createProduct(db, ctx, { name: "Serveur rack assemblé localement", kind: "product", unit: "U", unitPrice: 4500, purchasePrice: 3200, vatRate: 19, fodec: true, trackStock: true, minStock: 2, categoryId: cat.materiel.id, barcode: "6191234500017" }),
    laptop: await createProduct(db, ctx, { name: "PC portable 15\" i7 / 16 Go", kind: "product", unit: "U", unitPrice: 3100, purchasePrice: 2450, vatRate: 19, trackStock: true, minStock: 3, categoryId: cat.materiel.id }),
    scanner: await createProduct(db, ctx, { name: "Douchette code-barres sans fil", kind: "product", unit: "U", unitPrice: 320, purchasePrice: 190, vatRate: 19, trackStock: true, minStock: 5, categoryId: cat.materiel.id }),
    book: await createProduct(db, ctx, { name: "Guide fiscal tunisien 2026", kind: "product", unit: "U", unitPrice: 45, purchasePrice: 22, vatRate: 7, trackStock: true, minStock: 10, categoryId: cat.edition.id }),
  };

  // Achats : fournisseurs, bons d'entrée (entrée en stock au CMUP), certificats de retenue
  const sup = {
    tech: await createSupplier(db, ctx, { name: "Tunisie Tech Distribution SA", taxId: "4444444/F/M/000", city: "Tunis", withholdingRate: 1.5, phone: "+216 71 111 222" }),
    edition: await createSupplier(db, ctx, { name: "Éditions Fiscales de Tunisie", taxId: "5555555/G/A/000", city: "Sfax", withholdingRate: 1.5 }),
    hosting: await createSupplier(db, ctx, { name: "Cloud Hosting Maghreb SARL", taxId: "6666666/H/M/000", city: "Ariana", withholdingRate: 1.5 }),
  };
  const buy = (prod: { id: string; name: string; unit: string; vatRate: number; fodec: boolean }, quantity: number, unitCost: number) => ({
    productId: prod.id, description: prod.name, unit: prod.unit, unitPrice: unitCost, unitCost, vatRate: prod.vatRate, fodec: prod.fodec, quantity,
  });
  const receipts: [string, string, string, ReturnType<typeof buy>[]][] = [
    [sup.tech.id, "2026-01-08", "FV-TTD-2026-0012", [buy(p.server, 4, 3200), buy(p.laptop, 6, 2450), buy(p.scanner, 15, 190)]],
    [sup.edition.id, "2026-01-12", "F-EFT-118", [buy(p.book, 60, 22)]],
    [sup.tech.id, "2026-06-02", "FV-TTD-2026-0187", [buy(p.server, 2, 3350), buy(p.laptop, 4, 2500)]],
  ];
  for (const [supplierId, date, ref, lines] of receipts) {
    const r = await createDocument(db, ctx, { type: "receipt", supplierId, supplierRef: ref, issueDate: date, lines });
    await validateDocument(db, ctx, r.id);
    await certificateFromReceipt(db, ctx, r.id, date);
  }
  await createWithholdingCertificate(db, ctx, { supplierId: sup.hosting.id, date: "2026-03-31", grossAmount: 2380, rate: 1.5, nature: "Hébergement cloud — 1er trimestre" });
  const line = (prod: { id: string; name: string; unit: string; unitPrice: number; vatRate: number; fodec: boolean }, quantity: number, discountPct = 0) => ({
    productId: prod.id, description: prod.name, unit: prod.unit, unitPrice: prod.unitPrice, vatRate: prod.vatRate, fodec: prod.fodec, quantity, discountPct,
  });

  // Ventes 2026
  const sales: [string, string, ReturnType<typeof line>[], number | "full" | 0][] = [
    [c.jasmin.id, "2026-01-15", [line(p.consult, 5), line(p.licence, 10)], "full"],
    [c.atlas.id, "2026-02-03", [line(p.dev, 12), line(p.training, 1)], "full"],
    [c.djerba.id, "2026-03-10", [line(p.licence, 25, 10), line(p.book, 20)], "full"],
    [c.office.id, "2026-04-20", [line(p.consult, 15)], "full"],
    [c.export.id, "2026-05-05", [line(p.server, 2)], "full"],
    [c.jasmin.id, "2026-06-12", [line(p.dev, 8)], 3000],
    [c.atlas.id, "2026-07-08", [line(p.consult, 10), line(p.training, 2)], "full"],
    [c.djerba.id, "2026-08-25", [line(p.licence, 25)], "full"],
    [c.office.id, "2026-09-14", [line(p.consult, 6), line(p.dev, 10)], 0],
    [c.jasmin.id, "2026-10-02", [line(p.licence, 12)], "full"],
    [c.atlas.id, "2026-11-04", [line(p.dev, 15)], 5000],
    [c.djerba.id, "2026-12-01", [line(p.training, 1), line(p.consult, 2)], 0],
  ];
  const invoices: string[] = [];
  for (const [customerId, date, lines, paid] of sales) {
    const inv = await createDocument(db, ctx, { type: "invoice", customerId, issueDate: date, lines });
    await validateDocument(db, ctx, inv.id);
    invoices.push(inv.id);
    if (paid) {
      const amount = paid === "full" ? inv.netToPay : paid;
      const d = new Date(`${date}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 25);
      await addPayment(db, ctx, { documentId: inv.id, date: d.toISOString().slice(0, 10), amount, method: "transfer", reference: "VIR-" + date.replace(/-/g, "") });
    }
  }
  // Avoir partiel : remise commerciale sur la facture de juin (avoir total d'une facture dédiée)
  const smallInv = await createDocument(db, ctx, { type: "invoice", customerId: c.jasmin.id, issueDate: "2026-06-20", lines: [line(p.book, 10)] });
  await validateDocument(db, ctx, smallInv.id);
  const cn = await createFullCreditNote(db, ctx, smallInv.id, "2026-06-25", "Retour marchandise — livres endommagés");
  await validateDocument(db, ctx, cn.id);

  // Devis
  const q1 = await createDocument(db, ctx, { type: "quote", customerId: c.djerba.id, issueDate: "2026-11-20", lines: [line(p.consult, 20), line(p.dev, 30)], notes: "Validité : 30 jours" });
  await validateDocument(db, ctx, q1.id);
  const q2 = await createDocument(db, ctx, { type: "quote", customerId: c.atlas.id, issueDate: "2026-10-10", lines: [line(p.server, 1)] });
  await validateDocument(db, ctx, q2.id);
  await setQuoteStatus(db, ctx, q2.id, "accepted");
  const fromQuote = await convertQuoteToInvoice(db, ctx, q2.id, "2026-10-15");
  await validateDocument(db, ctx, fromQuote.id);
  await createDocument(db, ctx, { type: "quote", customerId: c.jasmin.id, issueDate: "2026-12-10", lines: [line(p.training, 2)] });

  // Devis → bons de livraison → facture regroupée
  const q3 = await createDocument(db, ctx, { type: "quote", customerId: c.djerba.id, issueDate: "2026-11-02", lines: [line(p.laptop, 3), line(p.scanner, 6)], notes: "Équipement des réceptions" });
  await validateDocument(db, ctx, q3.id);
  await setQuoteStatus(db, ctx, q3.id, "accepted");
  const bl1 = await convertQuote(db, ctx, q3.id, "delivery", "2026-11-05");
  await validateDocument(db, ctx, bl1.id);
  const bl2 = await createDocument(db, ctx, { type: "delivery", customerId: c.djerba.id, issueDate: "2026-11-12", lines: [line(p.scanner, 4)] });
  await validateDocument(db, ctx, bl2.id);
  const blInv = await invoiceDeliveries(db, ctx, [bl1.id, bl2.id], "2026-11-15");
  await validateDocument(db, ctx, blInv.id);
  await addPayment(db, ctx, { documentId: blInv.id, date: "2026-11-30", amount: 5000, method: "check", bank: "BIAT", reference: "CHQ-771205", dueDate: "2026-12-30" });
  const bl3 = await createDocument(db, ctx, { type: "delivery", customerId: c.atlas.id, issueDate: "2026-12-08", lines: [line(p.laptop, 2)] });
  await validateDocument(db, ctx, bl3.id);

  // Bon de sortie (échantillon) et note d'honoraires
  const bs = await createDocument(db, ctx, { type: "exit", issueDate: "2026-09-18", lines: [line(p.book, 5)], notes: "Exemplaires offerts — salon ERP Tunis" });
  await validateDocument(db, ctx, bs.id);
  const nh = await createDocument(db, ctx, {
    type: "fee_note", customerId: c.office.id, issueDate: "2026-10-20",
    lines: [{ description: "Mission d'assistance à maîtrise d'ouvrage — schéma directeur SI", unit: "J", quantity: 6, unitPrice: 900, vatRate: 19 }],
  });
  await validateDocument(db, ctx, nh.id);
  await addPayment(db, ctx, { documentId: nh.id, date: "2026-11-25", amount: nh.netToPay, method: "transfer", bank: "STB", reference: "VIR-TRESOR-2026-118" });

  // Inventaire de fin de semestre avec écart
  const inv = await createInventory(db, ctx, "2026-06-30", "Inventaire semestriel");
  const { lines: invLines } = await getInventory(db, ctx, inv.id);
  const counts: Record<string, number> = {};
  for (const l of invLines) counts[l.line.id] = l.reference === p.scanner.reference ? l.line.expectedQty - 1 : l.line.expectedQty;
  await setInventoryCounts(db, ctx, inv.id, counts);
  await validateInventory(db, ctx, inv.id);

  // Salariés
  const fam = (headOfFamily: boolean, children = 0) => ({ headOfFamily, children });
  const e = {
    salma: await createEmployee(db, ctx, { firstName: "Salma", lastName: "Ben Ali", position: "Directrice de projets", department: "Delivery", hireDate: "2021-09-01", baseSalary: 5200, cin: "08123456", cnssNumber: "1234567801", bankRib: "08006000000000000001", costRate: 38, billRate: 130, ...fam(true, 2) },
      [{ label: "Prime de responsabilité", amount: 600, cnss: true, taxable: true }, { label: "Prime de transport", amount: 90, cnss: true, taxable: true }]),
    karim: await createEmployee(db, ctx, { firstName: "Karim", lastName: "Trabelsi", position: "Consultant Business Central senior", department: "Delivery", hireDate: "2022-02-14", baseSalary: 3600, cin: "07234567", bankRib: "08006000000000000002", costRate: 27, billRate: 100, ...fam(true, 1) },
      [{ label: "Prime de transport", amount: 90, cnss: true, taxable: true }]),
    ons: await createEmployee(db, ctx, { firstName: "Ons", lastName: "Haddad", position: "Consultante CRM / Power Platform", department: "Delivery", hireDate: "2025-03-01", baseSalary: 2200, cin: "09345678", bankRib: "08006000000000000003", costRate: 17, billRate: 75, ...fam(false) },
      [{ label: "Prime de transport", amount: 90, cnss: true, taxable: true }, { label: "Indemnité de panier", amount: 66, cnss: false, taxable: false }]),
    youssef: await createEmployee(db, ctx, { firstName: "Youssef", lastName: "Gharbi", position: "Développeur AL", department: "Delivery", hireDate: "2024-06-01", baseSalary: 2700, cin: "06456789", bankRib: "08006000000000000004", costRate: 20, billRate: 80, ...fam(true, 3) },
      [{ label: "Prime de transport", amount: 90, cnss: true, taxable: true }]),
    amira: await createEmployee(db, ctx, { firstName: "Amira", lastName: "Jaziri", position: "Comptable", department: "Finance", hireDate: "2020-01-06", baseSalary: 2400, cin: "05567890", bankRib: "08006000000000000005", costRate: 18, billRate: 0, ...fam(true, 2), studentChildren: 1 }),
    sami: await createEmployee(db, ctx, { firstName: "Sami", lastName: "Mansour", position: "Assistant administratif", department: "Admin", hireDate: "2026-02-01", contractType: "CDD", baseSalary: 1100, cin: "11678901", costRate: 8, billRate: 0, ...fam(false) }),
  };

  // Rubriques de paie (primes, indemnités, avantages en nature)
  await createRubric(db, ctx, { code: "PR001", label: "Prime de transport", kind: "prime", cnss: true, taxable: true, defaultAmount: 90 });
  await createRubric(db, ctx, { code: "PR002", label: "Prime de présence", kind: "prime", cnss: true, taxable: true, defaultAmount: 60 });
  await createRubric(db, ctx, { code: "PR003", label: "Prime de responsabilité", kind: "prime", cnss: true, taxable: true, defaultAmount: 600 });
  await createRubric(db, ctx, { code: "IN001", label: "Indemnité de panier", kind: "indemnite", cnss: false, taxable: false, defaultAmount: 66 });
  await createRubric(db, ctx, { code: "IN002", label: "Indemnité de représentation", kind: "indemnite", cnss: false, taxable: false, defaultAmount: 150 });
  await createRubric(db, ctx, { code: "AN001", label: "Voiture de fonction", kind: "avantage", cnss: true, taxable: true, defaultAmount: 250 });
  await createRubric(db, ctx, { code: "AN002", label: "Téléphone portable", kind: "avantage", cnss: true, taxable: true, defaultAmount: 40 });
  // La directrice de projets bénéficie d'une voiture de fonction (avantage en nature)
  const { updateEmployee, getEmployee } = await import("../src/server/payroll");
  const salmaFull = await getEmployee(db, ctx, e.salma.id);
  await updateEmployee(db, ctx, e.salma.id, { ...salmaFull.employee, address: "12 rue de Marseille, Tunis", maritalStatus: 2 }, [
    ...salmaFull.items.map((i) => ({ label: i.label, amount: i.amount, cnss: i.cnss, taxable: i.taxable })),
    { label: "Voiture de fonction", amount: 250, cnss: true, taxable: true, inKind: true },
  ]);
  for (const [emp, addr, ms] of [[e.karim, "Cité El Ghazala, Ariana", 2], [e.ons, "Menzah 6, Ariana", 1], [e.youssef, "Ben Arous", 2], [e.amira, "La Marsa", 2], [e.sami, "Bardo", 1]] as const) {
    const full = await getEmployee(db, ctx, emp.id);
    await updateEmployee(db, ctx, emp.id, { ...full.employee, address: addr, maritalStatus: ms, leaveInitialBalance: 6, endDate: emp.id === e.sami.id ? "2027-01-31" : null });
  }

  // Congés : annuel, maladie, sans solde (→ absence sur la paie de décembre), demande en attente
  const leave = async (employeeId: string, kind: "annual" | "sick" | "unpaid", startDate: string, endDate: string, status: "approved" | "rejected" | null, reason?: string) => {
    const l = await requestLeave(db, ctx, { employeeId, kind, startDate, endDate, reason });
    if (status) await setLeaveStatus(db, ctx, l.id, status);
  };
  await leave(e.karim.id, "annual", "2026-08-03", "2026-08-14", "approved", "Congé d'été");
  await leave(e.salma.id, "annual", "2026-07-20", "2026-07-31", "approved");
  await leave(e.amira.id, "sick", "2026-04-06", "2026-04-08", "approved", "Certificat médical");
  await leave(e.ons.id, "unpaid", "2026-12-14", "2026-12-15", "approved", "Convenance personnelle");
  await leave(e.youssef.id, "annual", "2026-12-28", "2026-12-31", null, "Fin d'année");
  await leave(e.sami.id, "annual", "2026-12-21", "2026-12-24", null);

  // Paies janvier → octobre validées et payées (novembre/décembre après les projets : synchro)
  for (let m = 1; m <= 10; m++) {
    const run = await createPayrollRun(db, ctx, 2026, m);
    if (m === 6) {
      const { slips } = await getPayrollRun(db, ctx, run.id);
      const k = slips.find((s) => s.firstName === "Karim");
      if (k) await updatePayslipVariables(db, ctx, k.slip.id, { overtimeHours: 10, extraItems: [{ label: "Prime de rendement", amount: 500, cnss: true, taxable: true }] });
      const o = slips.find((s) => s.firstName === "Ons");
      if (o) await updatePayslipVariables(db, ctx, o.slip.id, { absenceDays: 1, advance: 300 });
    }
    await setPayrollRunStatus(db, ctx, run.id, "validated");
    await setPayrollRunStatus(db, ctx, run.id, "paid");
  }

  // Project Operations : rôles, compétences, listes de prix, catégories de dépenses
  const role = {
    pm: await createRole(db, ctx, { name: "Chef de projet", description: "Pilotage, comités, budget" }),
    senior: await createRole(db, ctx, { name: "Consultant fonctionnel senior" }),
    consultant: await createRole(db, ctx, { name: "Consultant fonctionnel" }),
    dev: await createRole(db, ctx, { name: "Développeur AL / Power Platform" }),
  };
  const skill = {
    bcFin: await createSkill(db, ctx, { name: "Business Central — Finance", category: "Fonctionnel" }),
    bcSupply: await createSkill(db, ctx, { name: "Business Central — Achats / Stocks", category: "Fonctionnel" }),
    al: await createSkill(db, ctx, { name: "Développement AL", category: "Technique" }),
    pp: await createSkill(db, ctx, { name: "Power Platform / Dataverse", category: "Technique" }),
    ttn: await createSkill(db, ctx, { name: "Facture électronique TTN", category: "Métier" }),
  };
  const costList = await createPriceList(db, ctx, { name: "Coûts standard 2026", kind: "cost", isDefault: true });
  const salesList = await createPriceList(db, ctx, { name: "Tarifs de vente 2026", kind: "sales", isDefault: true, validFrom: "2026-01-01", validTo: "2026-12-31" });
  for (const [r, cost, price] of [[role.pm, 38, 130], [role.senior, 27, 100], [role.consultant, 17, 75], [role.dev, 20, 80]] as const) {
    await setPriceLine(db, ctx, costList.id, { roleId: r.id, price: cost });
    await setPriceLine(db, ctx, salesList.id, { roleId: r.id, price });
  }
  const expCat = {
    travel: await createExpenseCategory(db, ctx, { name: "Déplacements", budgetCategory: "expense", defaultMarkupPct: 0 }),
    hotel: await createExpenseCategory(db, ctx, { name: "Hébergement", budgetCategory: "expense", defaultMarkupPct: 0 }),
    sub: await createExpenseCategory(db, ctx, { name: "Sous-traitance", budgetCategory: "subcontract", defaultMarkupPct: 20 }),
    hw: await createExpenseCategory(db, ctx, { name: "Matériel et certificats", budgetCategory: "material", defaultMarkupPct: 10 }),
  };
  await setPriceLine(db, ctx, salesList.id, { expenseCategoryId: expCat.sub.id, price: 0, markupPct: 20 });
  await setEmployeeRole(db, ctx, e.salma.id, role.pm.id, 8);
  await setEmployeeRole(db, ctx, e.karim.id, role.senior.id, 8);
  await setEmployeeRole(db, ctx, e.ons.id, role.consultant.id, 8);
  await setEmployeeRole(db, ctx, e.youssef.id, role.dev.id, 8);
  for (const [emp, sk, lvl] of [
    [e.salma, skill.bcFin, 5], [e.salma, skill.ttn, 4], [e.karim, skill.bcFin, 5], [e.karim, skill.bcSupply, 4],
    [e.ons, skill.pp, 4], [e.ons, skill.ttn, 3], [e.youssef, skill.al, 4], [e.youssef, skill.pp, 3],
  ] as const) await setEmployeeSkill(db, ctx, emp.id, sk.id, lvl);

  // Projet 1 : régie
  const p1 = await createProject(db, ctx, { name: "Déploiement Business Central — Jasmin Retail", customerId: c.jasmin.id, billingMethod: "time_materials", startDate: "2026-09-01", endDate: "2027-02-28", description: "Finance, achats, ventes, stocks et connecteur Shopify" });
  const t1 = await addTask(db, ctx, p1.id, { name: "Cadrage et analyse des besoins", plannedHours: 80, startDate: "2026-09-01", endDate: "2026-09-30" });
  const t2 = await addTask(db, ctx, p1.id, { name: "Paramétrage finance & ventes", plannedHours: 160, startDate: "2026-10-01", endDate: "2026-11-30" });
  const t3 = await addTask(db, ctx, p1.id, { name: "Développements AL (extensions)", plannedHours: 200, startDate: "2026-10-15", endDate: "2027-01-15" });
  await addTask(db, ctx, p1.id, { name: "Recette, formation et démarrage", plannedHours: 120, startDate: "2027-01-15", endDate: "2027-02-28" });
  await addBudgetLine(db, ctx, p1.id, { category: "labor", description: "Main-d'œuvre consultants", plannedCost: 32000, plannedRevenue: 85000 });
  await addBudgetLine(db, ctx, p1.id, { category: "expense", description: "Déplacements Sousse", plannedCost: 2500, plannedRevenue: 2750 });
  await addBudgetLine(db, ctx, p1.id, { category: "subcontract", description: "Connecteur e-facture TTN", plannedCost: 3000, plannedRevenue: 4500 });
  await addMember(db, ctx, p1.id, { employeeId: e.salma.id, roleId: role.pm.id });
  await addMember(db, ctx, p1.id, { employeeId: e.karim.id, roleId: role.senior.id });
  await addMember(db, ctx, p1.id, { employeeId: e.youssef.id, roleId: role.dev.id });
  await setProjectStatus(db, ctx, p1.id, "active");

  const approve: string[] = [];
  const submitOnly: string[] = [];
  for (const day of weekdays("2026-09-01", "2026-12-11")) {
    const month = day.slice(5, 7);
    const task = month === "09" ? t1.id : month === "10" || month === "11" ? t2.id : t3.id;
    const late = day >= "2026-12-07";
    const k = await logTime(db, ctx, { projectId: p1.id, employeeId: e.karim.id, taskId: task, date: day, hours: 6, description: "Ateliers et paramétrage" });
    (late ? submitOnly : approve).push(k.id);
    if (day >= "2026-10-15") {
      const y = await logTime(db, ctx, { projectId: p1.id, employeeId: e.youssef.id, taskId: t3.id, date: day, hours: 7, description: "Développement extension AL" });
      (late ? submitOnly : approve).push(y.id);
    }
    if (day.endsWith("-01") || day.endsWith("-15")) {
      const s = await logTime(db, ctx, { projectId: p1.id, employeeId: e.salma.id, taskId: task, date: day, hours: 3, description: "Comité de pilotage" });
      approve.push(s.id);
    }
  }
  await submitTime(db, ctx, [...approve, ...submitOnly]);
  await approveTime(db, ctx, approve);
  const ex1 = await logExpense(db, ctx, { projectId: p1.id, employeeId: e.karim.id, date: "2026-09-10", categoryId: expCat.travel.id, description: "Déplacements Tunis–Sousse (septembre)", amount: 420, reimbursable: true });
  const ex2 = await logExpense(db, ctx, { projectId: p1.id, date: "2026-11-05", categoryId: expCat.sub.id, description: "Sous-traitance connecteur TTN (acompte)", amount: 1500 });
  const ex3 = await logExpense(db, ctx, { projectId: p1.id, employeeId: e.youssef.id, date: "2026-12-09", categoryId: expCat.hotel.id, description: "Hôtel Sousse — recette", amount: 260, reimbursable: true });
  const ex4 = await logExpense(db, ctx, { projectId: p1.id, employeeId: e.karim.id, date: "2026-12-10", categoryId: expCat.travel.id, description: "Péage et carburant — atelier stocks", amount: 95, reimbursable: true });
  await submitExpenses(db, ctx, [ex1.id, ex2.id, ex3.id, ex4.id]);
  await approveExpenses(db, ctx, [ex1.id, ex2.id, ex3.id]);
  await updateTaskProgress(db, ctx, t1.id, 100);
  await updateTaskProgress(db, ctx, t2.id, 85);
  await updateTaskProgress(db, ctx, t3.id, 40);
  for (const upTo of ["2026-09-30", "2026-10-31"]) {
    const inv = await invoiceProjectTimeAndMaterials(db, ctx, p1.id, upTo);
    await validateDocument(db, ctx, inv.id);
  }

  // Projet 2 : forfait
  const p2 = await createProject(db, ctx, { name: "Intégration facture électronique TTN — Atlas", customerId: c.atlas.id, billingMethod: "fixed_price", contractValue: 36000, startDate: "2026-07-01", endDate: "2026-12-31" });
  const a1 = await addTask(db, ctx, p2.id, { name: "Spécifications TEIF / TTN", plannedHours: 60 });
  const a2 = await addTask(db, ctx, p2.id, { name: "Développement du connecteur", plannedHours: 240 });
  const a3 = await addTask(db, ctx, p2.id, { name: "Recette et mise en production", plannedHours: 80 });
  await addBudgetLine(db, ctx, p2.id, { category: "labor", description: "Main-d'œuvre", plannedCost: 8500, plannedRevenue: 36000 });
  await addBudgetLine(db, ctx, p2.id, { category: "material", description: "Certificat de signature électronique", plannedCost: 600, plannedRevenue: 0 });
  await addMember(db, ctx, p2.id, { employeeId: e.ons.id, roleId: role.consultant.id });
  await addMember(db, ctx, p2.id, { employeeId: e.youssef.id, roleId: role.dev.id });
  const m1 = await addMilestone(db, ctx, p2.id, { name: "Spécifications validées (30 %)", amount: 10800, dueDate: "2026-08-15" });
  const m2 = await addMilestone(db, ctx, p2.id, { name: "Connecteur livré (50 %)", amount: 18000, dueDate: "2026-11-30" });
  await addMilestone(db, ctx, p2.id, { name: "Mise en production (20 %)", amount: 7200, dueDate: "2026-12-31" });
  await setProjectStatus(db, ctx, p2.id, "active");
  const ids2: string[] = [];
  for (const day of weekdays("2026-07-01", "2026-11-27")) {
    if (Number(day.slice(8, 10)) % 2 === 0) ids2.push((await logTime(db, ctx, { projectId: p2.id, employeeId: e.ons.id, taskId: day < "2026-08-15" ? a1.id : a2.id, date: day, hours: 4 })).id);
    if (day >= "2026-08-15" && Number(day.slice(8, 10)) % 3 === 0) ids2.push((await logTime(db, ctx, { projectId: p2.id, employeeId: e.youssef.id, taskId: a2.id, date: day, hours: 1 })).id);
  }
  await submitTime(db, ctx, ids2);
  await approveTime(db, ctx, ids2);
  const mat = await logExpense(db, ctx, { projectId: p2.id, date: "2026-08-01", categoryId: expCat.hw.id, description: "Certificat de signature électronique (TunTrust)", amount: 600, billable: false });
  await submitExpenses(db, ctx, [mat.id]);
  await approveExpenses(db, ctx, [mat.id]);
  await updateTaskProgress(db, ctx, a1.id, 100);
  await updateTaskProgress(db, ctx, a2.id, 90);
  await updateTaskProgress(db, ctx, a3.id, 10);
  await setMilestoneReady(db, ctx, m1.id);
  const mi1 = await invoiceMilestone(db, ctx, m1.id, "2026-08-16");
  await validateDocument(db, ctx, mi1.id);
  await addPayment(db, ctx, { documentId: mi1.id, date: "2026-09-20", amount: mi1.netToPay, method: "check", reference: "CHQ-458812" });
  await setMilestoneReady(db, ctx, m2.id);

  // Projet 3 : interne terminé
  const p3 = await createProject(db, ctx, { name: "Migration interne vers Mizan ERP", billingMethod: "time_materials", startDate: "2026-01-05", endDate: "2026-02-27" });
  await addBudgetLine(db, ctx, p3.id, { category: "labor", description: "Temps interne", plannedCost: 1500 });
  await addMember(db, ctx, p3.id, { employeeId: e.amira.id, role: "Key user finance" });
  await setProjectStatus(db, ctx, p3.id, "active");
  const ids3: string[] = [];
  for (const day of weekdays("2026-01-05", "2026-02-27").filter((_, i) => i % 3 === 0)) {
    ids3.push((await logTime(db, ctx, { projectId: p3.id, employeeId: e.amira.id, date: day, hours: 4, billable: false })).id);
  }
  await submitTime(db, ctx, ids3);
  await approveTime(db, ctx, ids3);
  await setProjectStatus(db, ctx, p3.id, "completed");
  await setProjectStatus(db, ctx, p3.id, "closed");

  // Réservations de ressources (planning / occupation)
  await createBooking(db, ctx, { projectId: p1.id, employeeId: e.karim.id, startDate: "2026-09-01", endDate: "2027-02-26", hoursPerDay: 6 });
  await createBooking(db, ctx, { projectId: p1.id, employeeId: e.youssef.id, startDate: "2026-10-15", endDate: "2027-01-15", hoursPerDay: 7 });
  await createBooking(db, ctx, { projectId: p1.id, employeeId: e.salma.id, startDate: "2026-09-01", endDate: "2027-02-26", hoursPerDay: 1, status: "soft" });
  await createBooking(db, ctx, { projectId: p2.id, employeeId: e.ons.id, startDate: "2026-07-01", endDate: "2026-12-31", hoursPerDay: 4 });

  // Cycle commercial Project Operations : opportunités → devis projet → contrat → projets
  const o1 = await createOpportunity(db, ctx, { name: "ERP Business Central — lot 2 (production)", customerId: c.atlas.id, estimatedValue: 120000, expectedClose: "2027-03-31", notes: "Extension au site de Sfax" });
  const o2 = await createOpportunity(db, ctx, { name: "CRM Dynamics 365 Sales", customerId: c.djerba.id, estimatedValue: 65000, expectedClose: "2027-02-15" });
  await setOpportunityStage(db, ctx, o2.id, "develop");
  const o3 = await createOpportunity(db, ctx, { name: "Refonte paie & RH", customerId: c.office.id, estimatedValue: 48000, expectedClose: "2027-01-31", notes: "Appel d'offres restreint" });
  const o4 = await createOpportunity(db, ctx, { name: "Connecteur Shopify ↔ Business Central", customerId: c.jasmin.id, estimatedValue: 42000, expectedClose: "2026-11-30" });
  const o5 = await createOpportunity(db, ctx, { name: "Audit SI export", customerId: c.export.id, estimatedValue: 15000, expectedClose: "2026-10-31" });
  await setOpportunityStage(db, ctx, o5.id, "lost");
  void o1;

  // Devis projet actif (en attente de signature)
  const pq1 = await createProjectQuote(db, ctx, { name: "Refonte paie & RH — Office régional", customerId: c.office.id, opportunityId: o3.id, validUntil: "2027-01-15" });
  const pq1l = await addQuoteLine(db, ctx, pq1.id, { name: "Paramétrage paie et déclarations", billingMethod: "fixed_price", fixedAmount: 32000, startDate: "2027-02-01", endDate: "2027-05-31" });
  await addEstimate(db, ctx, pq1l.id, { roleId: role.consultant.id, hours: 220 });
  await addEstimate(db, ctx, pq1l.id, { roleId: role.pm.id, hours: 40 });
  const pq1l2 = await addQuoteLine(db, ctx, pq1.id, { name: "Reprise des données et formation", billingMethod: "time_materials", startDate: "2027-05-01", endDate: "2027-06-30" });
  await addEstimate(db, ctx, pq1l2.id, { roleId: role.consultant.id, hours: 80 });
  await activateQuote(db, ctx, pq1.id);

  // Devis projet gagné → contrat + 2 projets (régie + forfait), budgets, jalons et demandes de ressources
  const pq2 = await createProjectQuote(db, ctx, { name: "Connecteur Shopify — Jasmin Retail", customerId: c.jasmin.id, opportunityId: o4.id, validUntil: "2026-12-31" });
  const l1 = await addQuoteLine(db, ctx, pq2.id, { name: "Paramétrage et développement du connecteur", billingMethod: "time_materials", startDate: "2026-12-07", endDate: "2027-02-26" });
  await addEstimate(db, ctx, l1.id, { roleId: role.consultant.id, hours: 160 });
  await addEstimate(db, ctx, l1.id, { roleId: role.dev.id, hours: 120 });
  await addEstimate(db, ctx, l1.id, { roleId: role.pm.id, hours: 24 });
  const l2 = await addQuoteLine(db, ctx, pq2.id, { name: "Formation et démarrage", billingMethod: "fixed_price", fixedAmount: 9000, startDate: "2027-02-15", endDate: "2027-03-15" });
  await addEstimate(db, ctx, l2.id, { roleId: role.senior.id, hours: 40 });
  await activateQuote(db, ctx, pq2.id);
  const won = await winQuote(db, ctx, pq2.id, "2026-12-01");
  const openRequests = await listResourceRequests(db, ctx, "open");
  const consultantReq = openRequests.find((r) => r.r.roleId === role.consultant.id && won.projectIds.includes(r.r.projectId));
  if (consultantReq) await bookResource(db, ctx, consultantReq.r.id, e.ons.id);
  // Acompte du forfait facturé à la signature
  const { listProjects: lp, getProject: gp } = await import("../src/server/projects");
  for (const pid of won.projectIds) {
    const d = await gp(db, ctx, pid);
    const acompte = d.milestones.find((m) => m.name.startsWith("Acompte"));
    if (acompte) {
      await setMilestoneReady(db, ctx, acompte.id, "2026-12-01");
      const mi = await invoiceMilestone(db, ctx, acompte.id, "2026-12-02");
      await validateDocument(db, ctx, mi.id);
    }
  }
  void lp;
  await createResourceRequest(db, ctx, { projectId: p1.id, roleId: role.dev.id, skillId: skill.al.id, hours: 80, startDate: "2027-01-04", endDate: "2027-01-29" });

  // Paie de novembre : validée → coûts horaires réels et ajustements de coût envoyés aux projets ; remboursement de frais
  const nov = await createPayrollRun(db, ctx, 2026, 11);
  await setPayrollRunStatus(db, ctx, nov.id, "validated");
  await setPayrollRunStatus(db, ctx, nov.id, "paid");
  // Paie de décembre en brouillon : congé sans solde et notes de frais repris automatiquement
  const dec = await createPayrollRun(db, ctx, 2026, 12);
  const { slips: decSlips } = await getPayrollRun(db, ctx, dec.id);
  const kd = decSlips.find((x) => x.firstName === "Karim");
  if (kd) {
    const v = (kd.slip.inputs as { variables?: Record<string, unknown> }).variables ?? {};
    await updatePayslipVariables(db, ctx, kd.slip.id, { ...v, overtimeHours: 8, extraItems: [{ label: "Prime de fin d'année", amount: 500, cnss: true, taxable: true }] });
  }

  // Proposition de facture (brouillon) sur la régie : temps et frais approuvés de novembre
  const { createInvoiceProposal } = await import("../src/server/projects");
  await createInvoiceProposal(db, ctx, p1.id, "2026-11-30");

  await db.insert(appSettings).values({ key: VERSION_KEY, value: String(SEED_VERSION) }).onConflictDoUpdate({ target: appSettings.key, set: { value: String(SEED_VERSION) } });
  console.log(`✔ Démo v${SEED_VERSION} créée : facturation (ventes, achats, stock), paie (12 mois, congés, CNSS, DGI), projets (pipeline, contrats, ressources, réels)`);
  console.log("  Connexion : demo@mizan.tn / Demo2026!  (chef de projet : manager@mizan.tn)");
}

if (process.argv[1]?.includes("seed")) {
  getDb()
    .then((db) => seed(db))
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
