import { listRubrics } from "@/server/hr";
import { pageCtx } from "@/lib/page";
import { Card, PageHeader } from "@/components/ui";
import { EmployeeForm } from "@/components/employee-form";
export default async function Page() {
  const { s, db } = await pageCtx();
  const rubrics = await listRubrics(db, s);
  return (<><PageHeader title="Nouveau salarié" back={{ href: "/paie/salaries", label: "Salariés" }} /><Card><EmployeeForm rubrics={rubrics} /></Card></>);
}
