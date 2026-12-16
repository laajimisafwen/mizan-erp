import { ActionForm, SubmitButton } from "./action-form";
import { Field } from "./ui";
import { saveCustomerAction } from "@/app/actions/sales";
import type { Customer } from "@/db/schema";

export function CustomerForm({ customer }: { customer?: Customer }) {
  const c = customer;
  return (
    <ActionForm action={saveCustomerAction} hidden={{ id: c?.id }} resetOnSuccess={!c} className="space-y-3" testId="customer-form">
      <Field label="Raison sociale / Nom *">
        <input name="name" required className="input" defaultValue={c?.name} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select name="kind" className="input" defaultValue={c?.kind ?? "company"}>
            <option value="company">Société</option>
            <option value="individual">Particulier</option>
            <option value="public">Organisme public</option>
          </select>
        </Field>
        <Field label="Matricule fiscal" hint="ex. 1234567/A/M/000">
          <input name="taxId" className="input" defaultValue={c?.taxId ?? ""} />
        </Field>
      </div>
      <Field label="Adresse">
        <input name="address" className="input" defaultValue={c?.address ?? ""} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Ville">
          <input name="city" className="input" defaultValue={c?.city ?? ""} />
        </Field>
        <Field label="Téléphone">
          <input name="phone" className="input" defaultValue={c?.phone ?? ""} />
        </Field>
        <Field label="E-mail">
          <input name="email" type="email" className="input" defaultValue={c?.email ?? ""} />
        </Field>
      </div>
      <fieldset className="rounded-lg border border-slate-200 p-3">
        <legend className="px-1 text-xs font-semibold text-slate-600">Fiscalité</legend>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Retenue à la source (%)">
            <select name="withholdingRate" className="input" defaultValue={String(c?.withholdingRate ?? 0)}>
              {[0, 0.5, 1, 1.5, 3, 5, 10, 15].map((r) => (
                <option key={r} value={r}>{r} %</option>
              ))}
            </select>
          </Field>
          <Field label="Retenue TVA (%)">
            <select name="vatWithholdingRate" className="input" defaultValue={String(c?.vatWithholdingRate ?? 0)}>
              {[0, 25, 50, 100].map((r) => (
                <option key={r} value={r}>{r} %</option>
              ))}
            </select>
          </Field>
          <Field label="Délai de paiement (jours)">
            <input name="paymentTermsDays" type="number" min={0} className="input" defaultValue={c?.paymentTermsDays ?? 30} />
          </Field>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" name="vatExempt" defaultChecked={c?.vatExempt} /> Client en suspension de TVA (exportateur / attestation)
        </label>
      </fieldset>
      <Field label="Notes">
        <textarea name="notes" rows={2} className="input" defaultValue={c?.notes ?? ""} />
      </Field>
      <SubmitButton>{c ? "Enregistrer" : "Créer le client"}</SubmitButton>
    </ActionForm>
  );
}
