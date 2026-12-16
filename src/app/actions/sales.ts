"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createCustomer, createProduct, updateCustomer, updateProduct } from "@/server/catalog";
import {
  addPayment,
  convertQuoteToInvoice,
  createDocument,
  createFullCreditNote,
  deleteDraft,
  setQuoteStatus,
  updateDraftDocument,
  validateDocument,
  type DocType,
} from "@/server/sales";
import { AppError, today } from "@/server/core";
import { boolF, mutate, numF, optStr, str, type ActionState } from "@/lib/action-utils";
import { TYPE_TO_KIND } from "@/lib/labels";

export async function saveCustomerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, "id");
  const input = {
    name: str(fd, "name"),
    kind: (str(fd, "kind") || "company") as "company" | "individual" | "public",
    taxId: optStr(fd, "taxId"),
    address: optStr(fd, "address"),
    city: optStr(fd, "city"),
    email: optStr(fd, "email"),
    phone: optStr(fd, "phone"),
    vatExempt: boolF(fd, "vatExempt"),
    withholdingRate: numF(fd, "withholdingRate"),
    vatWithholdingRate: numF(fd, "vatWithholdingRate"),
    paymentTermsDays: numF(fd, "paymentTermsDays", 30),
    notes: optStr(fd, "notes"),
  };
  return mutate(async (db, s) => {
    if (id) await updateCustomer(db, s, id, input);
    else await createCustomer(db, s, input);
    return id ? "Client mis à jour" : "Client créé";
  });
}

export async function saveProductAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, "id");
  const input = {
    reference: str(fd, "reference") || undefined,
    name: str(fd, "name"),
    kind: (str(fd, "kind") || "service") as "product" | "service",
    unit: str(fd, "unit") || "U",
    unitPrice: numF(fd, "unitPrice"),
    vatRate: numF(fd, "vatRate", 19),
    fodec: boolF(fd, "fodec"),
    active: id ? boolF(fd, "active") : true,
  };
  return mutate(async (db, s) => {
    if (id) await updateProduct(db, s, id, input);
    else await createProduct(db, s, input);
    return id ? "Article mis à jour" : "Article créé";
  });
}

const docSchema = z.object({
  id: z.string().optional(),
  type: z.enum(["quote", "invoice", "credit_note"]),
  customerId: z.string().uuid({ message: "Choisissez un client" }),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
  dueDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  projectId: z.string().uuid().optional().nullable().or(z.literal("")),
  sourceDocumentId: z.string().uuid().optional().nullable().or(z.literal("")),
  lines: z
    .array(
      z.object({
        productId: z.string().optional().nullable(),
        description: z.string(),
        quantity: z.coerce.number(),
        unit: z.string().optional(),
        unitPrice: z.coerce.number(),
        discountPct: z.coerce.number().optional(),
        vatRate: z.coerce.number(),
        fodec: z.boolean().optional(),
      }),
    )
    .min(1, "Ajoutez au moins une ligne"),
});

export async function saveDocumentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let docId = "";
  const res = await mutate(async (db, s) => {
    const parsed = docSchema.safeParse(JSON.parse(str(fd, "payload") || "{}"));
    if (!parsed.success) throw new AppError(parsed.error.issues[0]?.message ?? "Données invalides");
    const d = parsed.data;
    const payload = {
      customerId: d.customerId,
      issueDate: d.issueDate,
      dueDate: d.dueDate || null,
      notes: d.notes || null,
      projectId: d.projectId || null,
      sourceDocumentId: d.sourceDocumentId || null,
      lines: d.lines.map((l) => ({ ...l, productId: l.productId || null })),
    };
    if (d.id) {
      await updateDraftDocument(db, s, d.id, payload);
      docId = d.id;
    } else {
      docId = (await createDocument(db, s, { type: d.type as DocType, ...payload })).id;
    }
  });
  if (res.error) return res;
  redirect(`/ventes/document/${docId}`);
}

export async function documentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const op = str(fd, "op");
  const id = str(fd, "id");
  let redirectTo = "";
  const res = await mutate(async (db, s) => {
    switch (op) {
      case "validate": {
        const d = await validateDocument(db, s, id);
        return `Document ${d.number} validé`;
      }
      case "accept":
        await setQuoteStatus(db, s, id, "accepted");
        return "Devis accepté";
      case "reject":
        await setQuoteStatus(db, s, id, "rejected");
        return "Devis refusé";
      case "convert": {
        const inv = await convertQuoteToInvoice(db, s, id, today());
        redirectTo = `/ventes/document/${inv.id}`;
        return "Facture créée";
      }
      case "credit": {
        const cn = await createFullCreditNote(db, s, id, today(), optStr(fd, "reason") ?? undefined);
        redirectTo = `/ventes/document/${cn.id}`;
        return "Avoir créé";
      }
      case "delete": {
        const kind = str(fd, "type") as DocType;
        await deleteDraft(db, s, id);
        redirectTo = `/ventes/${TYPE_TO_KIND[kind] ?? "factures"}`;
        return "Brouillon supprimé";
      }
      default:
        throw new AppError("Action inconnue");
    }
  });
  if (!res.error && redirectTo) redirect(redirectTo);
  return res;
}

export async function addPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return mutate(async (db, s) => {
    await addPayment(db, s, {
      documentId: str(fd, "documentId"),
      date: str(fd, "date") || today(),
      amount: numF(fd, "amount"),
      method: (str(fd, "method") || "transfer") as "transfer",
      reference: optStr(fd, "reference") ?? undefined,
    });
    return "Règlement enregistré";
  });
}
