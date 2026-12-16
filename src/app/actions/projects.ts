"use server";

import { redirect } from "next/navigation";
import {
  addBudgetLine,
  addMember,
  addMilestone,
  addTask,
  approveExpenses,
  approveTime,
  createProject,
  deleteBudgetLine,
  invoiceMilestone,
  invoiceProjectTimeAndMaterials,
  logExpense,
  logTime,
  rejectExpenses,
  rejectTime,
  setMilestoneReady,
  setProjectStatus,
  submitExpenses,
  submitTime,
  updateProject,
  updateTaskProgress,
} from "@/server/projects";
import { AppError, today } from "@/server/core";
import type { BudgetCategory } from "@/lib/project/profitability";
import { boolF, ids, mutate, numF, optStr, str, type ActionState } from "@/lib/action-utils";

export async function saveProjectAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, "id");
  let newId = "";
  const res = await mutate(async (db, s) => {
    const input = {
      name: str(fd, "name"),
      customerId: optStr(fd, "customerId"),
      managerId: s.userId,
      description: optStr(fd, "description"),
      billingMethod: (str(fd, "billingMethod") || "time_materials") as "time_materials" | "fixed_price",
      contractValue: numF(fd, "contractValue"),
      startDate: optStr(fd, "startDate"),
      endDate: optStr(fd, "endDate"),
    };
    if (id) await updateProject(db, s, id, input);
    else newId = (await createProject(db, s, input)).id;
    return id ? "Projet mis à jour" : "Projet créé";
  });
  if (!res.error && newId) redirect(`/projets/${newId}`);
  return res;
}

export async function projectAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const op = str(fd, "op");
  const projectId = str(fd, "projectId");
  let redirectTo = "";
  const res = await mutate(async (db, s) => {
    switch (op) {
      case "status":
        await setProjectStatus(db, s, projectId, str(fd, "to") as "active");
        return "Statut mis à jour";
      case "task":
        await addTask(db, s, projectId, {
          name: str(fd, "name"),
          plannedHours: numF(fd, "plannedHours"),
          startDate: optStr(fd, "startDate"),
          endDate: optStr(fd, "endDate"),
          assigneeId: optStr(fd, "assigneeId"),
        });
        return "Tâche ajoutée";
      case "progress":
        await updateTaskProgress(db, s, str(fd, "taskId"), numF(fd, "progressPct"));
        return "Avancement mis à jour";
      case "budget":
        await addBudgetLine(db, s, projectId, {
          category: str(fd, "category") as BudgetCategory,
          description: str(fd, "description"),
          plannedCost: numF(fd, "plannedCost"),
          plannedRevenue: numF(fd, "plannedRevenue"),
        });
        return "Ligne budgétaire ajoutée";
      case "budget-delete":
        await deleteBudgetLine(db, s, str(fd, "lineId"));
        return "Ligne supprimée";
      case "member":
        await addMember(db, s, projectId, {
          employeeId: str(fd, "employeeId"),
          role: optStr(fd, "role") ?? undefined,
          costRate: str(fd, "costRate") ? numF(fd, "costRate") : undefined,
          billRate: str(fd, "billRate") ? numF(fd, "billRate") : undefined,
        });
        return "Membre affecté";
      case "milestone":
        await addMilestone(db, s, projectId, { name: str(fd, "name"), amount: numF(fd, "amount"), dueDate: optStr(fd, "dueDate") });
        return "Jalon ajouté";
      case "milestone-ready":
        await setMilestoneReady(db, s, str(fd, "milestoneId"));
        return "Jalon prêt à facturer";
      case "milestone-invoice": {
        const inv = await invoiceMilestone(db, s, str(fd, "milestoneId"), today());
        redirectTo = `/ventes/document/${inv.id}`;
        return "Facture créée";
      }
      case "invoice-tm": {
        const inv = await invoiceProjectTimeAndMaterials(db, s, projectId, str(fd, "upTo") || today());
        redirectTo = `/ventes/document/${inv.id}`;
        return "Facture créée";
      }
      default:
        throw new AppError("Action inconnue");
    }
  });
  if (!res.error && redirectTo) redirect(redirectTo);
  return res;
}

export async function logTimeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    const t = await logTime(db, s, {
      projectId: str(fd, "projectId"),
      employeeId: str(fd, "employeeId"),
      taskId: optStr(fd, "taskId"),
      date: str(fd, "date") || today(),
      hours: numF(fd, "hours"),
      description: optStr(fd, "description") ?? undefined,
      billable: boolF(fd, "billable"),
    });
    if (boolF(fd, "submit")) await submitTime(db, s, [t.id]);
    return "Temps enregistré";
  });
}

export async function logExpenseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    const e = await logExpense(db, s, {
      projectId: str(fd, "projectId"),
      employeeId: optStr(fd, "employeeId"),
      date: str(fd, "date") || today(),
      category: (str(fd, "category") || "expense") as "expense",
      description: str(fd, "description"),
      amount: numF(fd, "amount"),
      billable: boolF(fd, "billable"),
      markupPct: numF(fd, "markupPct"),
    });
    if (boolF(fd, "submit")) await submitExpenses(db, s, [e.id]);
    return "Dépense enregistrée";
  });
}

export async function entriesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const op = str(fd, "op");
  const kind = str(fd, "kind");
  const list = ids(fd);
  return mutate(async (db, s) => {
    if (!list.length) throw new AppError("Sélectionnez au moins une ligne");
    const fns =
      kind === "expense"
        ? { submit: submitExpenses, approve: approveExpenses, reject: rejectExpenses }
        : { submit: submitTime, approve: approveTime, reject: rejectTime };
    const fn = fns[op as keyof typeof fns];
    if (!fn) throw new AppError("Action inconnue");
    const n = await fn(db, s, list);
    return `${n} ligne(s) mise(s) à jour`;
  });
}
