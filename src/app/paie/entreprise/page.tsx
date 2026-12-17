import { getOrganization } from "@/server/accounts";
import { pageCtx } from "@/lib/page";
import { Card, PageHeader } from "@/components/ui";
import { OrgForm } from "@/components/org-form";
import { paieAction } from "@/app/actions/paie";
export const metadata = { title: "Fiche d'entreprise" };
export default async function Page() {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  return (
    <>
      <PageHeader title="Fiche d'entreprise" subtitle="Employeur : ces informations figurent sur les bulletins, la déclaration CNSS et la déclaration d'employeur" />
      <Card><OrgForm org={org} action={paieAction} canEdit={s.role === "admin"} /></Card>
    </>
  );
}
