import { redirect } from "next/navigation";
import { getDocument } from "@/server/sales";
import { orNotFound, pageCtx } from "@/lib/page";
import { editorData } from "@/lib/editor-data";
import { TYPE_LABEL } from "@/lib/labels";
import { PageHeader } from "@/components/ui";
import { DocEditor } from "@/components/doc-editor";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const { doc, lines } = await orNotFound(getDocument(db, s, id));
  if (doc.status !== "draft") redirect(`/facture/document/${id}`);
  const data = await editorData(db, s);
  return (
    <>
      <PageHeader title={`Modifier — ${TYPE_LABEL[doc.type]} (brouillon)`} back={{ href: `/facture/document/${id}`, label: "Retour au document" }} />
      <DocEditor
        type={doc.type}
        data={data}
        initial={{
          id,
          customerId: doc.customerId,
          supplierId: doc.supplierId,
          supplierRef: doc.supplierRef,
          issueDate: doc.issueDate,
          dueDate: doc.dueDate,
          notes: doc.notes,
          projectId: doc.projectId,
          sourceDocumentId: doc.sourceDocumentId,
          lines: lines.map((l) => ({ productId: l.productId, description: l.description, quantity: l.quantity, unit: l.unit, unitPrice: l.unitPrice, unitCost: l.unitCost, discountPct: l.discountPct, vatRate: l.vatRate, fodec: l.fodec })),
        }}
      />
    </>
  );
}
