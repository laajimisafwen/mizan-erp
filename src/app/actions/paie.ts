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
import { createRubric, requestLeave, setLeaveStatus, toggleRubric } from "@/server/hr";
import { getOrganization, updateOrganization } from "@/server/accounts";
import type { PayItem } from "@/lib/tax/payroll";
import { boolF, dispatch, numF, optStr, str, type ActionState, type OpHandler } from "@/lib/action-utils";

function parseItems(fd: FormData): PayItem[] {
  const labels = fd.getAll("item_label").map(String);
  const amounts = fd.getAll("item_amount").map(String);
  const cnss = fd.getAll("item_cnss").map(String);
  const taxable = fd.getAll("item_taxable").map(String);
  const kind = fd.getAll("item_kind").map(String);
  const items: PayItem[] = [];
  labels.forEach((label, i) => {
    const amount = Number((amounts[i] ?? "").replace(",", "."));
    if (!label.trim() || !Number.isFinite(amount) || amount === 0) return;
    const inKind = kind[i] === "avantage";
    items.push({ label: label.trim(), amount, cnss: inKind || cnss[i] === "1", taxable: inKind || taxable[i] === "1", inKind });
  });
  return items;
}

const ops: Record<string, OpHandler> = {
  "employee.save": async (db, s, fd) => {
    const id = str(fd, "id");
    const input = {
      firstName: str(fd, "firstName"),
      lastName: str(fd, "lastName"),
      email: optStr(fd, "email"),
      cin: optStr(fd, "cin"),
      cnssNumber: optStr(fd, "cnssNumber"),
      position: optStr(fd, "position"),
      department: optStr(fd, "department"),
      hireDate: optStr(fd, "hireDate"),
      endDate: optStr(fd, "endDate"),
      contractType: (str(fd, "contractType") || "CDI") as "CDI",
      baseSalary: numF(fd, "baseSalary"),
      weeklyHours: numF(fd, "weeklyHours", 48),
      headOfFamily: boolF(fd, "headOfFamily"),
      maritalStatus: numF(fd, "maritalStatus", 1),
      children: numF(fd, "children"),
      studentChildren: numF(fd, "studentChildren"),
      disabledChildren: numF(fd, "disabledChildren"),
      dependentParents: numF(fd, "dependentParents"),
      address: optStr(fd, "address"),
      bankRib: optStr(fd, "bankRib"),
      paymentMode: (str(fd, "paymentMode") || "transfer") as "transfer",
      leaveInitialBalance: numF(fd, "leaveInitialBalance"),
      costRate: numF(fd, "costRate"),
      billRate: numF(fd, "billRate"),
      active: id ? boolF(fd, "active") : true,
    };
    const items = parseItems(fd);
    if (id) {
      await updateEmployee(db, s, id, input, items);
      return "Salarié mis à jour";
    }
    return { redirect: `/paie/salaries/${(await createEmployee(db, s, input, items)).id}` };
  },
  "rubric.create": async (db, s, fd) => {
    await createRubric(db, s, {
      code: optStr(fd, "code") ?? undefined,
      label: str(fd, "label"),
      kind: (str(fd, "kind") || "prime") as "prime",
      cnss: boolF(fd, "cnss"),
      taxable: boolF(fd, "taxable"),
      defaultAmount: numF(fd, "defaultAmount"),
    });
    return "Rubrique créée";
  },
  "rubric.toggle": async (db, s, fd) => {
    await toggleRubric(db, s, str(fd, "id"), boolF(fd, "active"));
    return "Rubrique mise à jour";
  },
  "params.save": async (db, s, fd) => {
    const keys = ["cnssEmployeeRate", "cnssEmployerRate", "workAccidentRate", "tfpRate", "foprolosRate", "cssRate", "leaveDaysPerMonth"];
    const settings: Record<string, number> = {};
    for (const k of keys) if (str(fd, k) !== "") settings[k] = numF(fd, k);
    await updateOrganization(db, s, { payrollSettings: settings });
    return "Paramètres de paie enregistrés";
  },
  "org.save": async (db, s, fd) => {
    const org = await getOrganization(db, s);
    await updateOrganization(db, s, {
      name: str(fd, "name") || org.name,
      legalForm: optStr(fd, "legalForm"),
      taxId: optStr(fd, "taxId"),
      cnssEmployerNumber: optStr(fd, "cnssEmployerNumber"),
      activity: optStr(fd, "activity"),
      address: optStr(fd, "address"),
      city: optStr(fd, "city"),
      postalCode: optStr(fd, "postalCode"),
      phone: optStr(fd, "phone"),
      email: optStr(fd, "email"),
      bankRib: optStr(fd, "bankRib"),
    });
    return "Fiche d'entreprise enregistrée";
  },
  "run.create": async (db, s, fd) => ({ redirect: `/paie/calcul/${(await createPayrollRun(db, s, numF(fd, "year"), numF(fd, "month"))).id}` }),
  "run.validate": async (db, s, fd) => {
    await setPayrollRunStatus(db, s, str(fd, "id"), "validated");
    return "Paie validée — coûts synchronisés vers les projets";
  },
  "run.paid": async (db, s, fd) => {
    await setPayrollRunStatus(db, s, str(fd, "id"), "paid");
    return "Paie marquée payée";
  },
  "run.delete": async (db, s, fd) => {
    await deletePayrollRun(db, s, str(fd, "id"));
    return { redirect: "/paie/calcul" };
  },
  "slip.update": async (db, s, fd) => {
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
  },
  "leave.request": async (db, s, fd) => {
    await requestLeave(db, s, {
      employeeId: str(fd, "employeeId"),
      kind: (str(fd, "kind") || "annual") as "annual",
      startDate: str(fd, "startDate"),
      endDate: str(fd, "endDate"),
      reason: optStr(fd, "reason") ?? undefined,
    });
    return "Demande de congé enregistrée";
  },
  "leave.approve": async (db, s, fd) => {
    await setLeaveStatus(db, s, str(fd, "id"), "approved");
    return "Congé approuvé";
  },
  "leave.reject": async (db, s, fd) => {
    await setLeaveStatus(db, s, str(fd, "id"), "rejected");
    return "Congé refusé";
  },
};

export async function paieAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await dispatch(ops, fd);
  if (!res.error && res.redirectTo) redirect(res.redirectTo);
  return res;
}
