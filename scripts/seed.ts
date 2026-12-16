/**
 * Données de démonstration : société fictive « Carthage Digital SARL ».
 * Compte : demo@mizan.tn / Demo2026!   —   idempotent (ne fait rien si le compte existe).
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { getDb, type DB } from "../src/db";
import { users } from "../src/db/schema";
import { registerOrganization, updateOrganization, createUser } from "../src/server/accounts";
import { createCustomer, createProduct } from "../src/server/catalog";
import { addPayment, convertQuoteToInvoice, createDocument, createFullCreditNote, setQuoteStatus, validateDocument } from "../src/server/sales";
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

export async function seed(db: DB) {
  const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, "demo@mizan.tn"));
  if (exists.length) {
    console.log("ℹ Données de démo déjà présentes");
    return;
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
    phone: "+216 71 000 000",
    bankRib: "08006012345678901234",
  });
  await createUser(db, ctx, { name: "Chef de projet Démo", email: "manager@mizan.tn", password: "Demo2026!", role: "manager" });

  // Clients
  const c = {
    jasmin: await createCustomer(db, ctx, { name: "Jasmin Retail SARL", taxId: "7654321/B/M/000", city: "Sousse", withholdingRate: 1.5, paymentTermsDays: 30 }),
    atlas: await createCustomer(db, ctx, { name: "Atlas Logistique SA", taxId: "1111111/C/A/000", city: "Sfax", withholdingRate: 1.5, paymentTermsDays: 60 }),
    djerba: await createCustomer(db, ctx, { name: "Djerba Hôtels Group", taxId: "2222222/D/P/000", city: "Djerba", paymentTermsDays: 30 }),
    office: await createCustomer(db, ctx, { name: "Office Régional de Démonstration", kind: "public", city: "Tunis", withholdingRate: 1.5, vatWithholdingRate: 25, paymentTermsDays: 90 }),
    export: await createCustomer(db, ctx, { name: "Euromed Export (totalement exportatrice)", taxId: "3333333/E/N/000", city: "Bizerte", vatExempt: true }),
  };

  // Catalogue
  const p = {
    consult: await createProduct(db, ctx, { name: "Journée de conseil Business Central", unit: "J", unitPrice: 800, vatRate: 19 }),
    dev: await createProduct(db, ctx, { name: "Journée de développement AL / Power Platform", unit: "J", unitPrice: 650, vatRate: 19 }),
    licence: await createProduct(db, ctx, { name: "Licence BC Essentials (utilisateur / mois)", unit: "Mois", unitPrice: 280, vatRate: 19 }),
    training: await createProduct(db, ctx, { name: "Formation utilisateurs (forfait)", unit: "Forfait", unitPrice: 1200, vatRate: 19 }),
    server: await createProduct(db, ctx, { name: "Serveur rack assemblé localement", kind: "product", unit: "U", unitPrice: 4500, vatRate: 19, fodec: true }),
    book: await createProduct(db, ctx, { name: "Guide fiscal tunisien 2026", kind: "product", unit: "U", unitPrice: 45, vatRate: 7 }),
  };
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

  // Paies janvier → novembre validées/payées, décembre en brouillon
  for (let m = 1; m <= 12; m++) {
    const run = await createPayrollRun(db, ctx, 2026, m);
    if (m === 6 || m === 12) {
      const { slips } = await getPayrollRun(db, ctx, run.id);
      const k = slips.find((s) => s.firstName === "Karim");
      if (k) await updatePayslipVariables(db, ctx, k.slip.id, { overtimeHours: 10, extraItems: [{ label: m === 12 ? "Prime de fin d'année" : "Prime de rendement", amount: 500, cnss: true, taxable: true }] });
      const o = slips.find((s) => s.firstName === "Ons");
      if (o && m === 6) await updatePayslipVariables(db, ctx, o.slip.id, { absenceDays: 1, advance: 300 });
    }
    if (m <= 11) {
      await setPayrollRunStatus(db, ctx, run.id, "validated");
      await setPayrollRunStatus(db, ctx, run.id, "paid");
    }
  }

  // Projet 1 : régie
  const p1 = await createProject(db, ctx, { name: "Déploiement Business Central — Jasmin Retail", customerId: c.jasmin.id, billingMethod: "time_materials", startDate: "2026-09-01", endDate: "2027-02-28", description: "Finance, achats, ventes, stocks et connecteur Shopify" });
  const t1 = await addTask(db, ctx, p1.id, { name: "Cadrage et analyse des besoins", plannedHours: 80, startDate: "2026-09-01", endDate: "2026-09-30" });
  const t2 = await addTask(db, ctx, p1.id, { name: "Paramétrage finance & ventes", plannedHours: 160, startDate: "2026-10-01", endDate: "2026-11-30" });
  const t3 = await addTask(db, ctx, p1.id, { name: "Développements AL (extensions)", plannedHours: 200, startDate: "2026-10-15", endDate: "2027-01-15" });
  await addTask(db, ctx, p1.id, { name: "Recette, formation et démarrage", plannedHours: 120, startDate: "2027-01-15", endDate: "2027-02-28" });
  await addBudgetLine(db, ctx, p1.id, { category: "labor", description: "Main-d'œuvre consultants", plannedCost: 32000, plannedRevenue: 85000 });
  await addBudgetLine(db, ctx, p1.id, { category: "expense", description: "Déplacements Sousse", plannedCost: 2500, plannedRevenue: 2750 });
  await addBudgetLine(db, ctx, p1.id, { category: "subcontract", description: "Connecteur e-facture TTN", plannedCost: 3000, plannedRevenue: 4500 });
  await addMember(db, ctx, p1.id, { employeeId: e.salma.id, role: "Directrice de projet" });
  await addMember(db, ctx, p1.id, { employeeId: e.karim.id, role: "Consultant BC senior" });
  await addMember(db, ctx, p1.id, { employeeId: e.youssef.id, role: "Développeur AL" });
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
  const ex1 = await logExpense(db, ctx, { projectId: p1.id, employeeId: e.karim.id, date: "2026-09-10", category: "expense", description: "Déplacements Tunis–Sousse (septembre)", amount: 420, markupPct: 0 });
  const ex2 = await logExpense(db, ctx, { projectId: p1.id, date: "2026-11-05", category: "subcontract", description: "Sous-traitance connecteur TTN (acompte)", amount: 1500, markupPct: 20 });
  const ex3 = await logExpense(db, ctx, { projectId: p1.id, employeeId: e.youssef.id, date: "2026-12-09", category: "expense", description: "Hôtel Sousse — recette", amount: 260 });
  await submitExpenses(db, ctx, [ex1.id, ex2.id, ex3.id]);
  await approveExpenses(db, ctx, [ex1.id, ex2.id]);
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
  await addMember(db, ctx, p2.id, { employeeId: e.ons.id, role: "Consultante fonctionnelle" });
  await addMember(db, ctx, p2.id, { employeeId: e.youssef.id, role: "Développeur" });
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
  const mat = await logExpense(db, ctx, { projectId: p2.id, date: "2026-08-01", category: "material", description: "Certificat de signature électronique (TunTrust)", amount: 600, billable: false });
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

  console.log(`✔ Démo créée : ${invoices.length + 2} factures, 6 salariés, 12 paies, 3 projets`);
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
