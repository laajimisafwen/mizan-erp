import { redirect } from "next/navigation";
import { getDocument } from "@/server/sales";
import { orNotFound, pageCtx } from "@/lib/page";
import { editorData } from "@/lib/editor-data";
import { TYPE_LABEL } from "@/lib/labels";
import { PageHeader } from "@/components/ui";
import { DocumentEditor } from "@/components/document-editor";

export default async function EditDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const d = await orNotFound(getDocument(db, s, id));
  if (d.doc.status !== "draft") redirect(`/ventes/document/${id}`);
  const data = await editorData(db, s);
  return (
    <>
      <PageHeader title={`Modifier — ${TYPE_LABEL[d.doc.type]} brouillon`} back={{ href: `/ventes/document/${id}`, label: "Retour au document" }} />
      <DocumentEditor
        type={d.doc.type}
        {...data}
        initial={{
          id,
          customerId: d.doc.customerId,
          issueDate: d.doc.issueDate,
          dueDate: d.doc.dueDate,
          notes: d.doc.notes,
          projectId: d.doc.projectId,
          sourceDocumentId: d.doc.sourceDocumentId,
          lines: d.lines.map((l) => ({
            productId: l.productId,
            description: l.description,
            quantity: l.quantity,
            unit: l.unit,
            unitPrice: l.unitPrice,
            discountPct: l.discountPct,
            vatRate: l.vatRate,
            fodec: l.fodec,
          })),
        }}
      />
    </>
  );
}
