import { notFound } from "next/navigation";
import { pageCtx } from "@/lib/page";
import { editorData } from "@/lib/editor-data";
import { KIND_TO_TYPE } from "@/lib/labels";
import { PageHeader } from "@/components/ui";
import { DocumentEditor } from "@/components/document-editor";
import { today } from "@/server/core";

export default async function NewDocumentPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ customerId?: string }> }) {
  const { kind } = await params;
  if (kind !== "devis" && kind !== "factures") notFound();
  const { customerId } = await searchParams;
  const { s, db } = await pageCtx();
  const data = await editorData(db, s);
  const type = KIND_TO_TYPE[kind];
  return (
    <>
      <PageHeader title={type === "quote" ? "Nouveau devis" : "Nouvelle facture"} back={{ href: `/ventes/${kind}`, label: kind === "devis" ? "Devis" : "Factures" }} />
      <DocumentEditor type={type} {...data} initial={{ issueDate: today(), customerId }} />
    </>
  );
}
