import { beforeAll, describe, expect, it } from "vitest";
import { createTenant, createTestDb } from "../helpers/db";
import type { DB } from "@/db";
import type { Ctx } from "@/server/core";
import {
  annualTaxReport,
  cnssQuarterlyDeclaration,
  createEmployee,
  createPayrollRun,
  deletePayrollRun,
  getEmployee,
  getPayrollRun,
  getPayslip,
  listEmployees,
  setPayrollRunStatus,
  updateEmployee,
  updatePayslipVariables,
} from "@/server/payroll";
import { updateOrganization } from "@/server/accounts";

let db: DB;
let ctx: Ctx;
let ahmedId: string;

beforeAll(async () => {
  db = await createTestDb();
  ctx = await createTenant(db);
  ahmedId = (
    await createEmployee(
      db,
      ctx,
      {
        firstName: "Ahmed",
        lastName: "Ben Salah",
        cin: "01234567",
        baseSalary: 2000,
        headOfFamily: true,
        children: 2,
        hireDate: "2024-01-01",
        bankRib: "08 006 0123456789012 34",
      },
      [],
    )
  ).id;
  await createEmployee(
    db,
    ctx,
    { firstName: "Mariem", lastName: "Trabelsi", baseSalary: 1500, hireDate: "2025-06-01" },
    [
      { label: "Prime de transport", amount: 80, cnss: true, taxable: true },
      { label: "Indemnité de panier", amount: 60, cnss: false, taxable: false },
    ],
  );
  // Embauchée après mars : exclue de la paie de mars
  await createEmployee(db, ctx, { firstName: "Yassine", lastName: "Gharbi", baseSalary: 3000, hireDate: "2026-04-15" });
});

describe("Salariés", () => {
  it("matricules séquentiels et RIB normalisé", async () => {
    const list = await listEmployees(db, ctx);
    expect(list).toHaveLength(3);
    const { employee } = await getEmployee(db, ctx, ahmedId);
    expect(employee.matricule).toBe("EMP-0001");
    expect(employee.bankRib).toBe("08006012345678901234");
  });
  it("CIN invalide refusé", async () => {
    await expect(createEmployee(db, ctx, { firstName: "A", lastName: "B", baseSalary: 1, cin: "123" })).rejects.toThrow(/CIN/);
  });
  it("le rôle RH peut gérer la paie, pas le chef de projet", async () => {
    await expect(listEmployees(db, { ...ctx, role: "hr" })).resolves.toBeTruthy();
    await expect(createEmployee(db, { ...ctx, role: "manager" }, { firstName: "A", lastName: "B", baseSalary: 1 })).rejects.toThrow(/droits/);
  });
});

describe("Paie mensuelle", () => {
  let runId: string;

  it("génère les bulletins des salariés présents sur la période", async () => {
    const run = await createPayrollRun(db, ctx, 2026, 3);
    runId = run.id;
    const { run: r, slips } = await getPayrollRun(db, ctx, runId);
    expect(slips).toHaveLength(2);
    const ahmed = slips.find((s) => s.firstName === "Ahmed")!;
    expect(ahmed.slip.netSalary).toBe(1544.727);
    expect(ahmed.slip.irpp).toBe(253.683);
    expect(r.totalGross).toBe(2000 + 1640);
  });

  it("doublon de période refusé", async () => {
    await expect(createPayrollRun(db, ctx, 2026, 3)).rejects.toThrow(/existe déjà/);
  });

  it("éléments variables : absence + heures sup + prime ponctuelle", async () => {
    const { slips } = await getPayrollRun(db, ctx, runId);
    const ahmed = slips.find((s) => s.firstName === "Ahmed")!;
    const r = await updatePayslipVariables(db, ctx, ahmed.slip.id, {
      absenceDays: 1,
      overtimeHours: 4,
      extraItems: [{ label: "Prime exceptionnelle", amount: 150, cnss: true, taxable: true }],
      advance: 200,
    });
    expect(r.absenceDeduction).toBe(76.923);
    expect(r.overtimeAmount).toBeGreaterThan(0);
    expect(r.advance).toBe(200);
    const { run } = await getPayrollRun(db, ctx, runId);
    expect(run.totalGross).toBe(Math.round((r.grossSalary + 1640) * 1000) / 1000);
  });

  it("paramètres société appliqués (taux AT 2 %)", async () => {
    const other = await createTenant(db);
    await updateOrganization(db, other, { payrollSettings: { workAccidentRate: 2 } });
    await createEmployee(db, other, { firstName: "X", lastName: "Y", baseSalary: 1000 });
    const run = await createPayrollRun(db, other, 2026, 1);
    const { slips } = await getPayrollRun(db, other, run.id);
    expect((slips[0].slip.result as Record<string, number>).workAccident).toBe(20);
  });

  it("validation : bulletins figés, suppression interdite", async () => {
    await setPayrollRunStatus(db, ctx, runId, "validated");
    const { slips } = await getPayrollRun(db, ctx, runId);
    await expect(updatePayslipVariables(db, ctx, slips[0].slip.id, { absenceDays: 2 })).rejects.toThrow(/validée/);
    await expect(deletePayrollRun(db, ctx, runId)).rejects.toThrow(/validée/);
    await expect(setPayrollRunStatus(db, ctx, runId, "validated")).rejects.toThrow(/Transition/);
    expect((await setPayrollRunStatus(db, ctx, runId, "paid")).status).toBe("paid");
  });

  it("bulletin détaillé consultable", async () => {
    const { slips } = await getPayrollRun(db, ctx, runId);
    const detail = await getPayslip(db, ctx, slips[0].slip.id);
    expect(detail.employee).toBeTruthy();
    expect(detail.result.grossSalary).toBeGreaterThan(0);
  });

  it("le salaire de base modifié s'applique aux paies suivantes uniquement", async () => {
    await updateEmployee(db, ctx, ahmedId, { firstName: "Ahmed", lastName: "Ben Salah", baseSalary: 2200, headOfFamily: true, children: 2 });
    const april = await createPayrollRun(db, ctx, 2026, 4);
    const { slips } = await getPayrollRun(db, ctx, april.id);
    expect(slips.find((s) => s.firstName === "Ahmed")!.slip.grossSalary).toBe(2200);
    expect(slips).toHaveLength(3); // Yassine embauché le 15/04
    await deletePayrollRun(db, ctx, april.id);
  });
});

describe("Déclarations", () => {
  it("déclaration CNSS trimestrielle (paies validées uniquement)", async () => {
    const decl = await cnssQuarterlyDeclaration(db, ctx, 2026, 1);
    expect(decl.lines).toHaveLength(2);
    const mariem = decl.lines.find((l) => l.name.includes("Trabelsi"))!;
    expect(mariem.months).toEqual([0, 0, 1580]); // base CNSS = 1 500 + 80 (panier exclu)
    expect(decl.totals.employee).toBeGreaterThan(0);
  });

  it("état annuel IRPP / CSS", async () => {
    const rep = await annualTaxReport(db, ctx, 2026);
    expect(rep.lines).toHaveLength(2);
    expect(rep.totals.irpp).toBeGreaterThan(0);
    expect(rep.lines.every((l) => l.months === 1)).toBe(true);
  });
});
