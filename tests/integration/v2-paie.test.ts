import { beforeAll, describe, expect, it } from "vitest";
import { createTenant, createTestDb } from "../helpers/db";
import type { DB } from "@/db";
import type { Ctx } from "@/server/core";
import { updateOrganization } from "@/server/accounts";
import { createEmployee, createPayrollRun, getPayrollRun, setPayrollRunStatus, updatePayslipVariables } from "@/server/payroll";
import { createRubric, leaveBalance, leaveDays, leaveStatement, listRubrics, requestLeave, setLeaveStatus } from "@/server/hr";
import {
  advancedJournal,
  annualEmployeeData,
  bankTransfers,
  cashStatement,
  cnssFile,
  employerDeclarationFiles,
  payrollJournal,
  withholdingCertificate,
} from "@/server/payroll-reports";

let db: DB;
let ctx: Ctx;
let ahmed: string;
let sami: string;

beforeAll(async () => {
  db = await createTestDb();
  ctx = await createTenant(db);
  await updateOrganization(db, ctx, { taxId: "1234567/A/M/000", cnssEmployerNumber: "12345678", city: "Tunis", address: "Rue du Lac" });
  ahmed = (
    await createEmployee(
      db,
      ctx,
      { firstName: "Ahmed", lastName: "Ben Salah", cin: "01234567", cnssNumber: "1234567801", baseSalary: 2000, headOfFamily: true, children: 2, maritalStatus: 2, hireDate: "2025-01-01", bankRib: "08006012345678901234" },
      [{ label: "Voiture de fonction", amount: 200, cnss: true, taxable: true, inKind: true }],
    )
  ).id;
  sami = (await createEmployee(db, ctx, { firstName: "Sami", lastName: "Mansour", cin: "07654321", baseSalary: 1200, hireDate: "2026-02-01", paymentMode: "cash", contractType: "CDD", endDate: "2026-12-31" })).id;
});

describe("Rubriques : primes et avantages en nature", () => {
  it("les avantages en nature sont toujours soumis CNSS et IRPP", async () => {
    const a = await createRubric(db, ctx, { label: "Logement de fonction", kind: "avantage", cnss: false, taxable: false, defaultAmount: 400 });
    expect(a.cnss).toBe(true);
    expect(a.taxable).toBe(true);
    expect(a.code).toBe("AN001");
    await createRubric(db, ctx, { label: "Prime de rendement", kind: "prime", cnss: true, taxable: true });
    expect(await listRubrics(db, ctx, "prime")).toHaveLength(1);
  });
});

describe("Congés", () => {
  it("décompte du lundi au samedi", () => {
    expect(leaveDays("2026-03-02", "2026-03-08")).toBe(6); // lundi → dimanche
    expect(() => leaveDays("2026-03-08", "2026-03-02")).toThrow();
  });

  it("solde : 1 jour par mois de service, congé annuel limité au solde", async () => {
    const b = await leaveBalance(db, ctx, ahmed, 2026, "2026-06-15");
    expect(b.acquired).toBe(6);
    await expect(requestLeave(db, ctx, { employeeId: ahmed, kind: "annual", startDate: "2026-06-01", endDate: "2026-06-30" })).rejects.toThrow(/insuffisant/);
    const l = await requestLeave(db, ctx, { employeeId: ahmed, kind: "annual", startDate: "2026-06-01", endDate: "2026-06-03" });
    await setLeaveStatus(db, ctx, l.id, "approved");
    expect((await leaveBalance(db, ctx, ahmed, 2026, "2026-06-15")).balance).toBe(3);
    await expect(requestLeave(db, ctx, { employeeId: ahmed, kind: "sick", startDate: "2026-06-02", endDate: "2026-06-02" })).rejects.toThrow(/existe déjà/);
  });

  it("congé sans solde approuvé → jours d'absence pré-remplis dans la paie", async () => {
    const l = await requestLeave(db, ctx, { employeeId: sami, kind: "unpaid", startDate: "2026-03-09", endDate: "2026-03-11" });
    await setLeaveStatus(db, ctx, l.id, "approved");
    const run = await createPayrollRun(db, ctx, 2026, 3);
    const { slips } = await getPayrollRun(db, ctx, run.id);
    const s = slips.find((x) => x.firstName === "Sami")!;
    expect((s.slip.result as Record<string, number>).absenceDeduction).toBeCloseTo((1200 / 26) * 3, 2);
    const a = slips.find((x) => x.firstName === "Ahmed")!;
    expect((a.slip.result as Record<string, number>).inKindTotal).toBe(200);
    // modification manuelle : les éléments synchronisés restent modifiables
    await updatePayslipVariables(db, ctx, s.slip.id, { absenceDays: 2 });
    await setPayrollRunStatus(db, ctx, run.id, "validated");
  });

  it("état de congé", async () => {
    const st = await leaveStatement(db, ctx, 2026);
    expect(st).toHaveLength(2);
  });
});

describe("Journaux, virements, caisse", () => {
  it("journal de paie : totaux cohérents", async () => {
    const run = (await db.query.payrollRuns.findMany())[0];
    const j = await payrollJournal(db, ctx, run.id);
    expect(j.lines).toHaveLength(2);
    expect(j.totals.net).toBeCloseTo(j.lines.reduce((a, l) => a + l.net, 0), 3);
  });

  it("virements = salariés payés par virement ; caisse = espèces", async () => {
    const run = (await db.query.payrollRuns.findMany())[0];
    const t = await bankTransfers(db, ctx, run.id);
    expect(t.lines.map((l) => l.name)).toEqual(["Ben Salah Ahmed"]);
    const c = await cashStatement(db, ctx, run.id);
    expect(c.lines.map((l) => l.name)).toEqual(["Mansour Sami"]);
  });

  it("journal avancé : cumul et rubriques", async () => {
    const run4 = await createPayrollRun(db, ctx, 2026, 4);
    await setPayrollRunStatus(db, ctx, run4.id, "validated");
    const j = await advancedJournal(db, ctx, 2026, 1, 12);
    expect(j.runs).toBe(2);
    expect(j.rubrics).toContain("Voiture de fonction");
    expect(j.lines.find((l) => l.name.startsWith("Ben Salah"))!.months).toBe(2);
  });
});

describe("Déclarations", () => {
  it("fichier CNSS du 1er trimestre", async () => {
    const f = await cnssFile(db, ctx, 2026, 1);
    expect(f.filename).toBe("DS12345678_12026.txt");
    expect(f.content.trimEnd().split("\r\n")).toHaveLength(2);
  });

  it("certificat de retenue annuel", async () => {
    const c = await withholdingCertificate(db, ctx, ahmed, 2026);
    expect(c.months).toBe(2);
    expect(c.irpp).toBeGreaterThan(0);
    expect(c.inKind).toBe(400);
  });

  it("déclaration d'employeur : annexe I et récapitulatif au format DGI", async () => {
    const data = await annualEmployeeData(db, ctx, 2026);
    expect(data).toHaveLength(2);
    const files = await employerDeclarationFiles(db, ctx, 2026);
    expect(files.annex.filename).toBe("ANXEMP_1_26_1");
    expect(files.recap.filename).toBe("DECEMP_26");
    expect(files.annex.content.split("\r\n").slice(0, -1).every((l) => l.length === 399)).toBe(true);
    expect(files.beneficiaries.find((b) => b.name.startsWith("Ben Salah"))!.benefitsInKind).toBe(400);
  });

  it("CIN manquant bloquant pour la déclaration", async () => {
    const other = await createTenant(db);
    await updateOrganization(db, other, { taxId: "7654321/B/M/000" });
    await createEmployee(db, other, { firstName: "Sans", lastName: "Cin", baseSalary: 1000 });
    const run = await createPayrollRun(db, other, 2026, 1);
    await setPayrollRunStatus(db, other, run.id, "validated");
    await expect(employerDeclarationFiles(db, other, 2026)).rejects.toThrow(/CIN manquant/);
  });
});
