"use server";

import { createUser, updateOrganization } from "@/server/accounts";
import type { Role } from "@/server/core";
import { mutate, numF, optStr, str, type ActionState } from "@/lib/action-utils";

export async function saveOrgAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    await updateOrganization(db, s, {
      name: str(fd, "name"),
      legalForm: optStr(fd, "legalForm"),
      taxId: optStr(fd, "taxId"),
      tradeRegister: optStr(fd, "tradeRegister"),
      cnssEmployerNumber: optStr(fd, "cnssEmployerNumber"),
      address: optStr(fd, "address"),
      city: optStr(fd, "city"),
      phone: optStr(fd, "phone"),
      email: optStr(fd, "email"),
      bankRib: optStr(fd, "bankRib"),
    });
    return "Société mise à jour";
  });
}

export async function saveTaxSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    await updateOrganization(db, s, {
      stampDuty: numF(fd, "stampDuty", 1),
      fodecRate: numF(fd, "fodecRate", 1),
      withholdingThreshold: numF(fd, "withholdingThreshold", 1000),
      defaultPaymentTermsDays: numF(fd, "defaultPaymentTermsDays", 30),
      invoicePrefix: str(fd, "invoicePrefix") || "FA",
      quotePrefix: str(fd, "quotePrefix") || "DV",
      creditNotePrefix: str(fd, "creditNotePrefix") || "AV",
    });
    return "Paramètres fiscaux enregistrés";
  });
}

export async function savePayrollSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    const keys = ["cnssEmployeeRate", "cnssEmployerRate", "workAccidentRate", "tfpRate", "foprolosRate", "cssRate"];
    const settings: Record<string, number> = {};
    for (const k of keys) if (str(fd, k) !== "") settings[k] = numF(fd, k);
    await updateOrganization(db, s, { payrollSettings: settings });
    return "Paramètres de paie enregistrés";
  });
}

export async function createUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    await createUser(db, s, {
      name: str(fd, "name"),
      email: str(fd, "email"),
      password: str(fd, "password"),
      role: (str(fd, "role") || "employee") as Role,
    });
    return "Utilisateur créé";
  });
}
