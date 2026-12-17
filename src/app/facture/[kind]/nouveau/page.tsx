import { notFound } from "next/navigation";
import { pageCtx } from "@/lib/page";
import { editorData } from "@/lib/editor-data";
import { KIND_TITLE, KIND_TO_TYPE, TYPE_LABEL } from "@/lib/labels";
import { PageHeader } from "@/components/ui";
import { DocEditor } from "@/components/doc-editor";
import { today } from "@/server/core";

export default async function Page({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ customerId?: string; supplierId?: string; projectId?: string }> }) {
  const { kind } = await params;
  if (!(kind in KIND_TO_TYPE) || kind === "avoirs") notFound();
  const k = kind as keyof typeof KIND_TO_TYPE;
  const type = KIND_TO_TYPE[k];
  const sp = await searchParams;
  const { s, db } = await pageCtx();
  const data = await editorData(db, s);
  return (
    <>
      <PageHeader title={`${TYPE_LABEL[type]} — nouveau`} back={{ href: `/facture/${k}`, label: KIND_TITLE[k] }} />
      <DocEditor type={type} data={data} initial={{ issueDate: today(), customerId: sp.customerId, supplierId: sp.supplierId, projectId: sp.projectId }} />
    </>
  );
}
