import type { Organization } from "@/db/schema";
import { ActionForm, SubmitButton } from "./action-form";
import { Field } from "./ui";
import type { ActionState } from "./action-form";

export function OrgForm({ org, action, canEdit }: { org: Organization; action: (s: ActionState, fd: FormData) => Promise<ActionState>; canEdit: boolean }) {
  return (
    <ActionForm action={action} hidden={{ op: "org.save" }} className="grid gap-3 md:grid-cols-2">
      <Field label="Raison sociale *" className="md:col-span-2"><input name="name" required className="input" defaultValue={org.name} /></Field>
      <Field label="Forme juridique"><input name="legalForm" className="input" defaultValue={org.legalForm ?? ""} /></Field>
      <Field label="Activité"><input name="activity" className="input" defaultValue={org.activity ?? ""} placeholder="Conseil en informatique" /></Field>
      <Field label="Matricule fiscal" hint="1234567/A/M/000"><input name="taxId" className="input" defaultValue={org.taxId ?? ""} /></Field>
      <Field label="Registre de commerce"><input name="tradeRegister" className="input" defaultValue={org.tradeRegister ?? ""} /></Field>
      <Field label="N° employeur CNSS"><input name="cnssEmployerNumber" className="input" defaultValue={org.cnssEmployerNumber ?? ""} /></Field>
      <Field label="RIB"><input name="bankRib" className="input" defaultValue={org.bankRib ?? ""} /></Field>
      <Field label="Adresse" className="md:col-span-2"><input name="address" className="input" defaultValue={org.address ?? ""} /></Field>
      <Field label="Ville"><input name="city" className="input" defaultValue={org.city ?? ""} /></Field>
      <Field label="Code postal"><input name="postalCode" className="input" defaultValue={org.postalCode ?? ""} /></Field>
      <Field label="Téléphone"><input name="phone" className="input" defaultValue={org.phone ?? ""} /></Field>
      <Field label="E-mail"><input name="email" type="email" className="input" defaultValue={org.email ?? ""} /></Field>
      {canEdit && <div className="md:col-span-2"><SubmitButton>Enregistrer</SubmitButton></div>}
    </ActionForm>
  );
}
