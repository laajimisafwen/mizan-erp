import { PageHeader, Card } from "@/components/ui";
import { EmployeeForm } from "@/components/employee-form";
import { pageCtx } from "@/lib/page";

export default async function NewEmployeePage() {
  await pageCtx();
  return (
    <>
      <PageHeader title="Nouveau salarié" back={{ href: "/paie/salaries", label: "Salariés" }} />
      <Card><EmployeeForm /></Card>
    </>
  );
}
