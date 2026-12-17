"use server";

import { redirect } from "next/navigation";
import {
  addBudgetLine,
  addMember,
  addMilestone,
  addTask,
  approveExpenses,
  approveTime,
  createInvoiceProposal,
  createProject,
  deleteBudgetLine,
  logExpense,
  logTime,
  rejectExpenses,
  rejectTime,
  saveWeeklyTimesheet,
  setMilestoneReady,
  setProjectStatus,
  submitExpenses,
  submitTime,
  updateProject,
  updateTaskProgress,
} from "@/server/projects";
import { createExpenseCategory, createPriceList, createRole, setPriceLine } from "@/server/pricing";
import { bookResource, createBooking, createResourceRequest, createSkill, setEmployeeRole, setEmployeeSkill } from "@/server/resources";
import {
  activateQuote,
  addEstimate,
  addQuoteLine,
  createOpportunity,
  createProjectQuote,
  loseQuote,
  setOpportunityStage,
  winQuote,
  type Stage,
} from "@/server/po-sales";
import { AppError, today } from "@/server/core";
import type { BudgetCategory } from "@/lib/project/profitability";
import { boolF, dispatch, ids, numF, optStr, str, type ActionState, type OpHandler } from "@/lib/action-utils";

const ops: Record<string, OpHandler> = {
  "project.save": async (db, s, fd) => {
    const id = str(fd, "id");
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
    if (id) {
      await updateProject(db, s, id, input);
      return "Projet mis à jour";
    }
    return { redirect: `/projets/projets/${(await createProject(db, s, input)).id}` };
  },
  "project.status": async (db, s, fd) => {
    await setProjectStatus(db, s, str(fd, "projectId"), str(fd, "to") as "active");
    return "Statut mis à jour";
  },
  "task.add": async (db, s, fd) => {
    await addTask(db, s, str(fd, "projectId"), {
      name: str(fd, "name"),
      plannedHours: numF(fd, "plannedHours"),
      startDate: optStr(fd, "startDate"),
      endDate: optStr(fd, "endDate"),
      assigneeId: optStr(fd, "assigneeId"),
      roleId: optStr(fd, "roleId"),
      predecessorId: optStr(fd, "predecessorId"),
    });
    return "Tâche ajoutée";
  },
  "task.progress": async (db, s, fd) => {
    await updateTaskProgress(db, s, str(fd, "taskId"), numF(fd, "progressPct"));
    return "Avancement mis à jour";
  },
  "budget.add": async (db, s, fd) => {
    await addBudgetLine(db, s, str(fd, "projectId"), {
      category: str(fd, "category") as BudgetCategory,
      description: str(fd, "description"),
      plannedCost: numF(fd, "plannedCost"),
      plannedRevenue: numF(fd, "plannedRevenue"),
    });
    return "Ligne budgétaire ajoutée";
  },
  "budget.delete": async (db, s, fd) => {
    await deleteBudgetLine(db, s, str(fd, "lineId"));
    return "Ligne supprimée";
  },
  "member.add": async (db, s, fd) => {
    await addMember(db, s, str(fd, "projectId"), {
      employeeId: str(fd, "employeeId"),
      roleId: optStr(fd, "roleId"),
      costRate: str(fd, "costRate") ? numF(fd, "costRate") : undefined,
      billRate: str(fd, "billRate") ? numF(fd, "billRate") : undefined,
    });
    return "Ressource affectée";
  },
  "milestone.add": async (db, s, fd) => {
    await addMilestone(db, s, str(fd, "projectId"), { name: str(fd, "name"), amount: numF(fd, "amount"), dueDate: optStr(fd, "dueDate") });
    return "Jalon ajouté";
  },
  "milestone.ready": async (db, s, fd) => {
    await setMilestoneReady(db, s, str(fd, "milestoneId"), today());
    return "Jalon prêt à facturer (vente non facturée comptabilisée)";
  },
  "proposal.create": async (db, s, fd) => {
    const inv = await createInvoiceProposal(db, s, str(fd, "projectId"), str(fd, "upTo") || today(), {
      vatRate: numF(fd, "vatRate", 19),
      actualIds: ids(fd).length ? ids(fd) : undefined,
    });
    return { redirect: `/facture/document/${inv.id}` };
  },
  "time.log": async (db, s, fd) => {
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
  },
  "time.week": async (db, s, fd) => {
    const payload = JSON.parse(str(fd, "payload") || "{}") as {
      employeeId: string;
      weekStart: string;
      rows: { projectId: string; taskId?: string | null; hours: number[] }[];
    };
    if (!payload.employeeId) throw new AppError("Choisissez une ressource");
    const r = await saveWeeklyTimesheet(db, s, { ...payload, rows: payload.rows.filter((x) => x.projectId), submit: boolF(fd, "submit") });
    return `${r.total} h enregistrées${boolF(fd, "submit") ? " et soumises" : ""}`;
  },
  "expense.log": async (db, s, fd) => {
    const e = await logExpense(db, s, {
      projectId: str(fd, "projectId"),
      employeeId: optStr(fd, "employeeId"),
      date: str(fd, "date") || today(),
      categoryId: optStr(fd, "categoryId"),
      category: (str(fd, "category") || "expense") as "expense",
      description: str(fd, "description"),
      amount: numF(fd, "amount"),
      billable: boolF(fd, "billable"),
      markupPct: str(fd, "markupPct") ? numF(fd, "markupPct") : undefined,
      reimbursable: boolF(fd, "reimbursable"),
    });
    if (boolF(fd, "submit")) await submitExpenses(db, s, [e.id]);
    return "Dépense enregistrée";
  },
  entries: async (db, s, fd) => {
    const list = ids(fd);
    if (!list.length) throw new AppError("Sélectionnez au moins une ligne");
    const kind = str(fd, "kind");
    const action = str(fd, "action");
    const fns =
      kind === "expense"
        ? { submit: submitExpenses, approve: approveExpenses, reject: rejectExpenses }
        : { submit: submitTime, approve: approveTime, reject: rejectTime };
    const fn = fns[action as keyof typeof fns];
    if (!fn) throw new AppError("Action inconnue");
    return `${await fn(db, s, list)} ligne(s) mise(s) à jour`;
  },
  "role.create": async (db, s, fd) => {
    await createRole(db, s, { name: str(fd, "name"), description: optStr(fd, "description") });
    return "Rôle créé";
  },
  "skill.create": async (db, s, fd) => {
    await createSkill(db, s, { name: str(fd, "name"), category: optStr(fd, "category") });
    return "Compétence créée";
  },
  "resource.update": async (db, s, fd) => {
    await setEmployeeRole(db, s, str(fd, "employeeId"), optStr(fd, "roleId"), numF(fd, "capacityHours", 8));
    if (str(fd, "skillId")) await setEmployeeSkill(db, s, str(fd, "employeeId"), str(fd, "skillId"), numF(fd, "level", 3));
    return "Ressource mise à jour";
  },
  "request.create": async (db, s, fd) => {
    await createResourceRequest(db, s, {
      projectId: str(fd, "projectId"),
      roleId: optStr(fd, "roleId"),
      skillId: optStr(fd, "skillId"),
      hours: numF(fd, "hours"),
      startDate: str(fd, "startDate"),
      endDate: str(fd, "endDate"),
    });
    return "Demande de ressource créée";
  },
  "request.book": async (db, s, fd) => {
    await bookResource(db, s, str(fd, "requestId"), str(fd, "employeeId"));
    return "Ressource réservée et affectée au projet";
  },
  "booking.create": async (db, s, fd) => {
    await createBooking(db, s, {
      projectId: str(fd, "projectId"),
      employeeId: str(fd, "employeeId"),
      startDate: str(fd, "startDate"),
      endDate: str(fd, "endDate"),
      hoursPerDay: numF(fd, "hoursPerDay", 8),
      status: (str(fd, "status") || "hard") as "hard",
    });
    return "Réservation créée";
  },
  "pricelist.create": async (db, s, fd) => {
    await createPriceList(db, s, {
      name: str(fd, "name"),
      kind: (str(fd, "kind") || "sales") as "sales",
      validFrom: optStr(fd, "validFrom"),
      validTo: optStr(fd, "validTo"),
      isDefault: boolF(fd, "isDefault"),
    });
    return "Liste de prix créée";
  },
  "priceline.set": async (db, s, fd) => {
    await setPriceLine(db, s, str(fd, "priceListId"), {
      roleId: optStr(fd, "roleId"),
      expenseCategoryId: optStr(fd, "expenseCategoryId"),
      price: numF(fd, "price"),
      markupPct: numF(fd, "markupPct"),
    });
    return "Prix enregistré";
  },
  "expcat.create": async (db, s, fd) => {
    await createExpenseCategory(db, s, {
      name: str(fd, "name"),
      budgetCategory: (str(fd, "budgetCategory") || "expense") as "expense",
      defaultMarkupPct: numF(fd, "defaultMarkupPct"),
    });
    return "Catégorie créée";
  },
  "opportunity.create": async (db, s, fd) => {
    await createOpportunity(db, s, {
      name: str(fd, "name"),
      customerId: str(fd, "customerId"),
      estimatedValue: numF(fd, "estimatedValue"),
      expectedClose: optStr(fd, "expectedClose"),
      notes: optStr(fd, "notes"),
    });
    return "Opportunité créée";
  },
  "opportunity.stage": async (db, s, fd) => {
    await setOpportunityStage(db, s, str(fd, "id"), str(fd, "stage") as Stage);
    return "Étape mise à jour";
  },
  "pquote.create": async (db, s, fd) =>
    ({
      redirect: `/projets/devis/${(
        await createProjectQuote(db, s, {
          name: str(fd, "name"),
          customerId: str(fd, "customerId"),
          opportunityId: optStr(fd, "opportunityId"),
          validUntil: optStr(fd, "validUntil"),
        })
      ).id}`,
    }),
  "pquote.line": async (db, s, fd) => {
    await addQuoteLine(db, s, str(fd, "quoteId"), {
      name: str(fd, "name"),
      billingMethod: (str(fd, "billingMethod") || "time_materials") as "time_materials",
      fixedAmount: numF(fd, "fixedAmount"),
      startDate: optStr(fd, "startDate"),
      endDate: optStr(fd, "endDate"),
    });
    return "Ligne ajoutée";
  },
  "pquote.estimate": async (db, s, fd) => {
    await addEstimate(db, s, str(fd, "lineId"), { roleId: str(fd, "roleId"), hours: numF(fd, "hours") });
    return "Estimation ajoutée";
  },
  "pquote.activate": async (db, s, fd) => {
    await activateQuote(db, s, str(fd, "id"));
    return "Devis activé";
  },
  "pquote.win": async (db, s, fd) => {
    await winQuote(db, s, str(fd, "id"), str(fd, "signedAt") || today());
    return { redirect: "/projets/contrats" };
  },
  "pquote.lose": async (db, s, fd) => {
    await loseQuote(db, s, str(fd, "id"));
    return "Devis perdu";
  },
};

export async function projetsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await dispatch(ops, fd);
  if (!res.error && res.redirectTo) redirect(res.redirectTo);
  return res;
}
