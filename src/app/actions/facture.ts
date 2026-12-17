"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createCustomer, createProduct, updateCustomer, updateProduct } from "@/server/catalog";
import {
  addPayment,
  convertQuote,
  createDocument,
  createFullCreditNote,
  deleteDraft,
  invoiceDeliveries,
  setQuoteStatus,
  updateDraftDocument,
  validateDocument,
  type DocType,
} from "@/server/sales";
import {
  certificateFromReceipt,
  closeYear,
  createCategory,
  createSupplier,
  createWithholdingCertificate,
  deleteCategory,
  reopenYear,
  setInitialNumber,
  updateCatalogSettings,
  updateLayout,
  updateLogo,
  updateSupplier,
} from "@/server/facture-admin";
import { createInventory, setInventoryCounts, validateInventory } from "@/server/stock";
import { updateOrganization } from "@/server/accounts";
import { AppError, today } from "@/server/core";
import { boolF, dispatch, ids, mutate, numF, numList, optStr, str, type ActionState, type OpHandler } from "@/lib/action-utils";
import { TYPE_TO_KIND } from "@/lib/labels";

const ops: Record<string, OpHandler> = {
  "customer.save": async (db, s, fd) => {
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
    if (id) await updateCustomer(db, s, id, input);
    else await createCustomer(db, s, input);
    return id ? "Client mis à jour" : "Client créé";
  },
  "product.save": async (db, s, fd) => {
    const id = str(fd, "id");
    const input = {
      reference: str(fd, "reference") || undefined,
      name: str(fd, "name"),
      kind: (str(fd, "kind") || "service") as "product" | "service",
      unit: str(fd, "unit") || "U",
      unitPrice: numF(fd, "unitPrice"),
      purchasePrice: numF(fd, "purchasePrice"),
      vatRate: numF(fd, "vatRate", 19),
      fodec: boolF(fd, "fodec"),
      trackStock: boolF(fd, "trackStock"),
      minStock: numF(fd, "minStock"),
      barcode: optStr(fd, "barcode"),
      categoryId: optStr(fd, "categoryId"),
      active: id ? boolF(fd, "active") : true,
    };
    if (id) await updateProduct(db, s, id, input);
    else await createProduct(db, s, input);
    return id ? "Produit mis à jour" : "Produit créé";
  },
  "category.create": async (db, s, fd) => {
    await createCategory(db, s, { name: str(fd, "name"), description: optStr(fd, "description") });
    return "Catégorie créée";
  },
  "category.delete": async (db, s, fd) => {
    await deleteCategory(db, s, str(fd, "id"));
    return "Catégorie supprimée";
  },
  "supplier.save": async (db, s, fd) => {
    const id = str(fd, "id");
    const input = {
      name: str(fd, "name"),
      taxId: optStr(fd, "taxId"),
      address: optStr(fd, "address"),
      city: optStr(fd, "city"),
      email: optStr(fd, "email"),
      phone: optStr(fd, "phone"),
      withholdingRate: numF(fd, "withholdingRate", 1.5),
    };
    if (id) await updateSupplier(db, s, id, input);
    else await createSupplier(db, s, input);
    return id ? "Fournisseur mis à jour" : "Fournisseur créé";
  },
  "doc.validate": async (db, s, fd) => `Document ${(await validateDocument(db, s, str(fd, "id"))).number} validé`,
  "doc.accept": async (db, s, fd) => {
    await setQuoteStatus(db, s, str(fd, "id"), "accepted");
    return "Devis accepté";
  },
  "doc.reject": async (db, s, fd) => {
    await setQuoteStatus(db, s, str(fd, "id"), "rejected");
    return "Devis refusé";
  },
  "doc.toInvoice": async (db, s, fd) => ({ redirect: `/facture/document/${(await convertQuote(db, s, str(fd, "id"), "invoice", today())).id}` }),
  "doc.toDelivery": async (db, s, fd) => ({ redirect: `/facture/document/${(await convertQuote(db, s, str(fd, "id"), "delivery", today())).id}` }),
  "doc.credit": async (db, s, fd) => ({ redirect: `/facture/document/${(await createFullCreditNote(db, s, str(fd, "id"), today(), optStr(fd, "reason") ?? undefined)).id}` }),
  "doc.delete": async (db, s, fd) => {
    await deleteDraft(db, s, str(fd, "id"));
    return { redirect: `/facture/${TYPE_TO_KIND[str(fd, "type") as DocType] ?? "factures"}` };
  },
  "deliveries.invoice": async (db, s, fd) => ({ redirect: `/facture/document/${(await invoiceDeliveries(db, s, ids(fd), str(fd, "date") || today())).id}` }),
  "payment.add": async (db, s, fd) => {
    await addPayment(db, s, {
      documentId: str(fd, "documentId"),
      date: str(fd, "date") || today(),
      amount: numF(fd, "amount"),
      method: (str(fd, "method") || "transfer") as "transfer",
      reference: optStr(fd, "reference") ?? undefined,
      bank: optStr(fd, "bank") ?? undefined,
      dueDate: optStr(fd, "dueDate"),
    });
    return "Règlement enregistré";
  },
  "certificate.create": async (db, s, fd) => {
    const c = await createWithholdingCertificate(db, s, {
      supplierId: str(fd, "supplierId"),
      date: str(fd, "date") || today(),
      grossAmount: numF(fd, "grossAmount"),
      rate: numF(fd, "rate", 1.5),
      nature: optStr(fd, "nature") ?? undefined,
    });
    return `Certificat ${c.number} créé`;
  },
  "certificate.fromReceipt": async (db, s, fd) => {
    const c = await certificateFromReceipt(db, s, str(fd, "id"), today());
    return { redirect: `/imprimer/certificat/${c.id}` };
  },
  "inventory.create": async (db, s, fd) => ({ redirect: `/facture/inventaires/${(await createInventory(db, s, str(fd, "date") || today(), optStr(fd, "notes") ?? undefined)).id}` }),
  "inventory.counts": async (db, s, fd) => {
    const counts: Record<string, number> = {};
    for (const [k, v] of fd.entries()) {
      if (k.startsWith("count_") && String(v).trim() !== "") counts[k.slice(6)] = Number(String(v).replace(",", "."));
    }
    await setInventoryCounts(db, s, str(fd, "id"), counts);
    if (boolF(fd, "validate")) return `${await validateInventory(db, s, str(fd, "id"))} écart(s) comptabilisé(s) — inventaire validé`;
    return "Comptage enregistré";
  },
  "org.save": async (db, s, fd) => {
    await updateOrganization(db, s, {
      name: str(fd, "name"),
      legalForm: optStr(fd, "legalForm"),
      taxId: optStr(fd, "taxId"),
      tradeRegister: optStr(fd, "tradeRegister"),
      cnssEmployerNumber: optStr(fd, "cnssEmployerNumber"),
      address: optStr(fd, "address"),
      city: optStr(fd, "city"),
      postalCode: optStr(fd, "postalCode"),
      activity: optStr(fd, "activity"),
      phone: optStr(fd, "phone"),
      email: optStr(fd, "email"),
      bankRib: optStr(fd, "bankRib"),
    });
    return "Fiche d'entreprise enregistrée";
  },
  "logo.save": async (db, s, fd) => {
    if (boolF(fd, "remove")) {
      await updateLogo(db, s, null);
      return "Logo supprimé";
    }
    const file = fd.get("logo");
    if (!(file instanceof File) || file.size === 0) throw new AppError("Choisissez une image");
    if (file.size > 300_000) throw new AppError("Logo trop volumineux (300 Ko maximum)");
    const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    await updateLogo(db, s, `data:${file.type};base64,${b64}`);
    return "Logo enregistré";
  },
  "layout.save": async (db, s, fd) => {
    await updateLayout(db, s, {
      primaryColor: str(fd, "primaryColor") || undefined,
      showLogo: boolF(fd, "showLogo"),
      showQr: boolF(fd, "showQr"),
      showAmountInWords: boolF(fd, "showAmountInWords"),
      showBankDetails: boolF(fd, "showBankDetails"),
      footerText: optStr(fd, "footerText") ?? undefined,
      signatureLabel: optStr(fd, "signatureLabel") ?? undefined,
      headerNote: optStr(fd, "headerNote") ?? undefined,
    });
    return "Mise en page enregistrée";
  },
  "settings.save": async (db, s, fd) => {
    await updateOrganization(db, s, {
      stampDuty: numF(fd, "stampDuty", 1),
      fodecRate: numF(fd, "fodecRate", 1),
      withholdingThreshold: numF(fd, "withholdingThreshold", 1000),
      defaultPaymentTermsDays: numF(fd, "defaultPaymentTermsDays", 30),
      invoicePrefix: str(fd, "invoicePrefix") || "FA",
      quotePrefix: str(fd, "quotePrefix") || "DV",
      creditNotePrefix: str(fd, "creditNotePrefix") || "AV",
      deliveryPrefix: str(fd, "deliveryPrefix") || "BL",
      exitPrefix: str(fd, "exitPrefix") || "BS",
      feeNotePrefix: str(fd, "feeNotePrefix") || "NH",
      receiptPrefix: str(fd, "receiptPrefix") || "BE",
    });
    return "Paramètres enregistrés";
  },
  "tva.save": async (db, s, fd) => {
    await updateCatalogSettings(db, s, { vatRates: numList(fd, "vat") });
    return "Taux de TVA enregistrés";
  },
  "units.save": async (db, s, fd) => {
    await updateCatalogSettings(db, s, { units: str(fd, "units").split(/[\n,;]+/) });
    return "Unités enregistrées";
  },
  "number.set": async (db, s, fd) => {
    await setInitialNumber(db, s, str(fd, "type") as DocType, numF(fd, "year"), numF(fd, "first"));
    return "Numéro initial enregistré";
  },
  "year.close": async (db, s, fd) => {
    await closeYear(db, s, numF(fd, "year"));
    return "Année commerciale clôturée";
  },
  "year.reopen": async (db, s, fd) => {
    await reopenYear(db, s, numF(fd, "year"));
    return "Année commerciale réouverte";
  },
};

export async function factureAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await dispatch(ops, fd);
  if (!res.error && res.redirectTo) redirect(res.redirectTo);
  return res;
}

const docSchema = z.object({
  id: z.string().optional(),
  type: z.enum(["quote", "delivery", "exit", "invoice", "fee_note", "credit_note", "receipt"]),
  customerId: z.string().optional().nullable(),
  supplierId: z.string().optional().nullable(),
  supplierRef: z.string().optional().nullable(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
  dueDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  projectId: z.string().optional().nullable(),
  sourceDocumentId: z.string().optional().nullable(),
  lines: z
    .array(
      z.object({
        productId: z.string().optional().nullable(),
        description: z.string(),
        quantity: z.coerce.number(),
        unit: z.string().optional(),
        unitPrice: z.coerce.number(),
        unitCost: z.coerce.number().optional(),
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
      customerId: d.customerId || null,
      supplierId: d.supplierId || null,
      supplierRef: d.supplierRef || null,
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
  redirect(`/facture/document/${docId}`);
}
