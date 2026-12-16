"use server";

import { redirect } from "next/navigation";
import {
  createEmployee,
  createPayrollRun,
  deletePayrollRun,
  setPayrollRunStatus,
  updateEmployee,
  updatePayslipVariables,
} from "@/server/payroll";
import type { PayItem } from "@/lib/tax/payroll";
import { AppError } from "@/server/core";
import { boolF, mutate, numF, optStr, str, type ActionState } from "@/lib/action-utils";

function parseItems(fd: FormData, prefix = "item"): PayItem[] {
  const labels = fd.getAll(`${prefix}_label`).map(String);
  const amounts = fd.getAll(`${prefix}_amount`).map(String);
  const cnss = fd.getAll(`${prefix}_cnss`).map(String);
  const taxable = fd.getAll(`${prefix}_taxable`).map(String);
  const items: PayItem[] = [];
  labels.forEach((label, i) => {
    const amount = Number((amounts[i] ?? "").replace(",", "."));
    if (!label.trim() || !Number.isFinite(amount) || amount === 0) return;
    items.push({ label: label.trim(), amount, cnss: cnss[i] === "1", taxable: taxable[i] === "1" });
  });
  return items;
}

export async function saveEmployeeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, "id");
  let newId = "";
  const res = await mutate(async (db, s) => {
    const input = {
      firstName: str(fd, "firstName"),
      lastName: str(fd, "lastName"),
      email: optStr(fd, "email"),
      cin: optStr(fd, "cin"),
      cnssNumber: optStr(fd, "cnssNumber"),
      position: optStr(fd, "position"),
      department: optStr(fd, "department"),
      hireDate: optStr(fd, "hireDate"),
      contractType: (str(fd, "contractType") || "CDI") as "CDI",
      baseSalary: numF(fd, "baseSalary"),
      weeklyHours: numF(fd, "weeklyHours", 48),
      headOfFamily: boolF(fd, "headOfFamily"),
      children: numF(fd, "children"),
      studentChildren: numF(fd, "studentChildren"),
      disabledChildren: numF(fd, "disabledChildren"),
      dependentParents: numF(fd, "dependentParents"),
      bankRib: optStr(fd, "bankRib"),
      costRate: numF(fd, "costRate"),
      billRate: numF(fd, "billRate"),
      active: id ? boolF(fd, "active") : true,
    };
    const items = parseItems(fd);
    if (id) await updateEmployee(db, s, id, input, items);
    else newId = (await createEmployee(db, s, input, items)).id;
    return id ? "Salarié mis à jour" : "Salarié créé";
  });
  if (!res.error && newId) redirect(`/paie/salaries/${newId}`);
  return res;
}

export async function createRunAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let runId = "";
  const res = await mutate(async (db, s) => {
    const run = await createPayrollRun(db, s, numF(fd, "year"), numF(fd, "month"));
    runId = run.id;
  });
  if (!res.error) redirect(`/paie/periodes/${runId}`);
  return res;
}

export async function updateSlipAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    const bonus = numF(fd, "bonus");
    const allowance = numF(fd, "allowance");
    const extraItems: PayItem[] = [];
    if (bonus) extraItems.push({ label: str(fd, "bonusLabel") || "Prime exceptionnelle", amount: bonus, cnss: true, taxable: true });
    if (allowance) extraItems.push({ label: "Indemnité non imposable", amount: allowance, cnss: false, taxable: false });
    await updatePayslipVariables(db, s, str(fd, "payslipId"), {
      absenceDays: numF(fd, "absenceDays"),
      overtimeHours: numF(fd, "overtimeHours"),
      advance: numF(fd, "advance"),
      otherDeductions: numF(fd, "otherDeductions"),
      extraItems,
    });
    return "Bulletin recalculé";
  });
}

export async function runStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const op = str(fd, "op");
  const id = str(fd, "id");
  const res = await mutate(async (db, s) => {
    if (op === "validate") await setPayrollRunStatus(db, s, id, "validated");
    else if (op === "paid") await setPayrollRunStatus(db, s, id, "paid");
    else if (op === "delete") await deletePayrollRun(db, s, id);
    else throw new AppError("Action inconnue");
    return op === "validate" ? "Paie validée" : op === "paid" ? "Paie marquée payée" : "Paie supprimée";
  });
  if (!res.error && op === "delete") redirect("/paie/periodes");
  return res;
}
