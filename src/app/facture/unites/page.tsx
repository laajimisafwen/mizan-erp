import { getOrganization } from "@/server/accounts";
import { unitsOf } from "@/server/facture-admin";
import { pageCtx } from "@/lib/page";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Unités" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const units = unitsOf(await getOrganization(db, s));
  return (
    <>
      <PageHeader title="Unités" subtitle="Unités de mesure proposées sur les produits et lignes de documents" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`${units.length} unité(s)`}><div className="flex flex-wrap gap-2">{units.map((u) => <Badge key={u} tone="blue">{u}</Badge>)}</div></Card>
        <Card title="Modifier la liste">
          <ActionForm action={factureAction} hidden={{ op: "units.save" }} className="space-y-3">
            <Field label="Une unité par ligne"><textarea name="units" rows={10} className="input font-mono" defaultValue={units.join("\n")} /></Field>
            {s.role === "admin" && <SubmitButton>Enregistrer</SubmitButton>}
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
