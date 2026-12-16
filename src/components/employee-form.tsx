import { ActionForm, SubmitButton } from "./action-form";
import { Field } from "./ui";
import { saveEmployeeAction } from "@/app/actions/payroll";
import type { Employee } from "@/db/schema";

type Item = { label: string; amount: number; cnss: boolean; taxable: boolean };

export function EmployeeForm({ employee: e, items = [] }: { employee?: Employee; items?: Item[] }) {
  const rows: (Item | null)[] = [...items, null, null, null];
  return (
    <ActionForm action={saveEmployeeAction} hidden={{ id: e?.id }} className="space-y-5" testId="employee-form">
      <fieldset className="grid gap-3 md:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Identité</legend>
        <Field label="Prénom *"><input name="firstName" required className="input" defaultValue={e?.firstName} /></Field>
        <Field label="Nom *"><input name="lastName" required className="input" defaultValue={e?.lastName} /></Field>
        <Field label="E-mail"><input name="email" type="email" className="input" defaultValue={e?.email ?? ""} /></Field>
        <Field label="CIN" hint="8 chiffres"><input name="cin" className="input" defaultValue={e?.cin ?? ""} /></Field>
        <Field label="N° CNSS"><input name="cnssNumber" className="input" defaultValue={e?.cnssNumber ?? ""} /></Field>
        <Field label="RIB" hint="20 chiffres"><input name="bankRib" className="input" defaultValue={e?.bankRib ?? ""} /></Field>
      </fieldset>
      <fieldset className="grid gap-3 md:grid-cols-4">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Contrat</legend>
        <Field label="Poste"><input name="position" className="input" defaultValue={e?.position ?? ""} /></Field>
        <Field label="Département"><input name="department" className="input" defaultValue={e?.department ?? ""} /></Field>
        <Field label="Date d'embauche"><input name="hireDate" type="date" className="input" defaultValue={e?.hireDate ?? ""} /></Field>
        <Field label="Type de contrat">
          <select name="contractType" className="input" defaultValue={e?.contractType ?? "CDI"}>
            {["CDI", "CDD", "SIVP", "KARAMA", "STAGE"].map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Salaire de base mensuel (TND) *"><input name="baseSalary" required inputMode="decimal" className="input" defaultValue={e?.baseSalary ?? ""} /></Field>
        <Field label="Régime horaire">
          <select name="weeklyHours" className="input" defaultValue={String(e?.weeklyHours ?? 48)}>
            <option value="48">48 h / semaine</option>
            <option value="40">40 h / semaine</option>
          </select>
        </Field>
        <Field label="Coût horaire projet (TND)" hint="pour la rentabilité"><input name="costRate" inputMode="decimal" className="input" defaultValue={e?.costRate ?? ""} /></Field>
        <Field label="Prix de vente horaire (TND)"><input name="billRate" inputMode="decimal" className="input" defaultValue={e?.billRate ?? ""} /></Field>
      </fieldset>
      <fieldset className="grid gap-3 md:grid-cols-5">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Situation familiale (déductions IRPP)</legend>
        <label className="flex items-center gap-2 text-sm md:col-span-5">
          <input type="checkbox" name="headOfFamily" defaultChecked={e?.headOfFamily} /> Chef de famille (300 TND)
        </label>
        <Field label="Enfants à charge" hint="100 TND, 4 max."><input name="children" type="number" min={0} className="input" defaultValue={e?.children ?? 0} /></Field>
        <Field label="Étudiants non boursiers" hint="1 000 TND"><input name="studentChildren" type="number" min={0} className="input" defaultValue={e?.studentChildren ?? 0} /></Field>
        <Field label="Enfants handicapés" hint="2 000 TND"><input name="disabledChildren" type="number" min={0} className="input" defaultValue={e?.disabledChildren ?? 0} /></Field>
        <Field label="Parents à charge" hint="5 %, max 150 TND"><input name="dependentParents" type="number" min={0} className="input" defaultValue={e?.dependentParents ?? 0} /></Field>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-slate-700">Primes et indemnités fixes mensuelles</legend>
        <table className="data-table">
          <thead>
            <tr><th>Libellé</th><th className="w-36">Montant</th><th className="w-32">CNSS</th><th className="w-32">Imposable</th></tr>
          </thead>
          <tbody>
            {rows.map((it, i) => (
              <tr key={i}>
                <td><input name="item_label" className="input" defaultValue={it?.label ?? ""} placeholder={i === items.length ? "ex. Prime de transport" : ""} /></td>
                <td><input name="item_amount" inputMode="decimal" className="input" defaultValue={it?.amount ?? ""} /></td>
                <td>
                  <select name="item_cnss" className="input" defaultValue={it ? (it.cnss ? "1" : "0") : "1"}>
                    <option value="1">Soumis</option><option value="0">Non soumis</option>
                  </select>
                </td>
                <td>
                  <select name="item_taxable" className="input" defaultValue={it ? (it.taxable ? "1" : "0") : "1"}>
                    <option value="1">Imposable</option><option value="0">Non imposable</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </fieldset>
      {e && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={e.active} /> Salarié actif (inclus dans la paie)
        </label>
      )}
      <SubmitButton>{e ? "Enregistrer" : "Créer le salarié"}</SubmitButton>
    </ActionForm>
  );
}
