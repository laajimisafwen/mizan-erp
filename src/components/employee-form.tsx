import { ActionForm, SubmitButton } from "./action-form";
import { Field } from "./ui";
import { paieAction } from "@/app/actions/paie";
import type { Employee, PayRubric } from "@/db/schema";

type Item = { label: string; amount: number; cnss: boolean; taxable: boolean; inKind?: boolean };

export function EmployeeForm({ employee: e, items = [], rubrics = [] }: { employee?: Employee; items?: Item[]; rubrics?: PayRubric[] }) {
  const rows: (Item | null)[] = [...items, null, null, null];
  const kindOf = (it: Item | null) => {
    if (!it) return "prime";
    if (it.inKind) return "avantage";
    return rubrics.find((r) => r.label === it.label)?.kind ?? (it.cnss ? "prime" : "indemnite");
  };
  return (
    <ActionForm action={paieAction} hidden={{ op: "employee.save", id: e?.id }} className="space-y-6" testId="employee-form">
      <fieldset className="grid gap-3 md:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Identité</legend>
        <Field label="Prénom *"><input name="firstName" required className="input" defaultValue={e?.firstName} /></Field>
        <Field label="Nom *"><input name="lastName" required className="input" defaultValue={e?.lastName} /></Field>
        <Field label="E-mail"><input name="email" type="email" className="input" defaultValue={e?.email ?? ""} /></Field>
        <Field label="CIN" hint="8 chiffres — obligatoire pour la déclaration d'employeur"><input name="cin" className="input" defaultValue={e?.cin ?? ""} /></Field>
        <Field label="N° d'immatriculation CNSS"><input name="cnssNumber" className="input" defaultValue={e?.cnssNumber ?? ""} /></Field>
        <Field label="Adresse"><input name="address" className="input" defaultValue={e?.address ?? ""} /></Field>
      </fieldset>
      <fieldset className="grid gap-3 md:grid-cols-4">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Contrat</legend>
        <Field label="Emploi / poste"><input name="position" className="input" defaultValue={e?.position ?? ""} /></Field>
        <Field label="Département"><input name="department" className="input" defaultValue={e?.department ?? ""} /></Field>
        <Field label="Type de contrat">
          <select name="contractType" className="input" defaultValue={e?.contractType ?? "CDI"}>{["CDI", "CDD", "SIVP", "KARAMA", "STAGE"].map((c) => <option key={c}>{c}</option>)}</select>
        </Field>
        <Field label="Régime horaire">
          <select name="weeklyHours" className="input" defaultValue={String(e?.weeklyHours ?? 48)}><option value="48">48 h / semaine</option><option value="40">40 h / semaine</option></select>
        </Field>
        <Field label="Date d'embauche"><input name="hireDate" type="date" className="input" defaultValue={e?.hireDate ?? ""} /></Field>
        <Field label="Fin de contrat (CDD…)"><input name="endDate" type="date" className="input" defaultValue={e?.endDate ?? ""} /></Field>
        <Field label="Salaire de base mensuel (TND) *"><input name="baseSalary" required inputMode="decimal" className="input" defaultValue={e?.baseSalary ?? ""} /></Field>
        <Field label="Solde de congé initial (jours)"><input name="leaveInitialBalance" inputMode="decimal" className="input" defaultValue={e?.leaveInitialBalance ?? 0} /></Field>
      </fieldset>
      <fieldset className="grid gap-3 md:grid-cols-4">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Paiement</legend>
        <Field label="Mode de paiement">
          <select name="paymentMode" className="input" defaultValue={e?.paymentMode ?? "transfer"}><option value="transfer">Virement bancaire</option><option value="cash">Espèces</option><option value="check">Chèque</option></select>
        </Field>
        <Field label="RIB" hint="20 chiffres" className="md:col-span-3"><input name="bankRib" className="input" defaultValue={e?.bankRib ?? ""} /></Field>
      </fieldset>
      <fieldset className="grid gap-3 md:grid-cols-5">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Situation familiale (déductions IRPP)</legend>
        <Field label="Situation">
          <select name="maritalStatus" className="input" defaultValue={String(e?.maritalStatus ?? 1)}>
            <option value="1">Célibataire</option><option value="2">Marié(e)</option><option value="3">Divorcé(e)</option><option value="4">Veuf / veuve</option>
          </select>
        </Field>
        <label className="flex items-end gap-2 pb-2 text-sm md:col-span-4"><input type="checkbox" name="headOfFamily" defaultChecked={e?.headOfFamily} /> Chef de famille (déduction 300 TND)</label>
        <Field label="Enfants à charge" hint="100 TND, 4 max."><input name="children" type="number" min={0} className="input" defaultValue={e?.children ?? 0} /></Field>
        <Field label="Étudiants non boursiers" hint="1 000 TND"><input name="studentChildren" type="number" min={0} className="input" defaultValue={e?.studentChildren ?? 0} /></Field>
        <Field label="Enfants handicapés" hint="2 000 TND"><input name="disabledChildren" type="number" min={0} className="input" defaultValue={e?.disabledChildren ?? 0} /></Field>
        <Field label="Parents à charge" hint="5 %, max 150 TND"><input name="dependentParents" type="number" min={0} className="input" defaultValue={e?.dependentParents ?? 0} /></Field>
      </fieldset>
      <fieldset className="grid gap-3 md:grid-cols-4">
        <legend className="mb-2 text-sm font-semibold text-slate-700">Projets (synchronisé avec l&apos;application Projets)</legend>
        <Field label="Coût horaire (TND)" hint="0 = calculé depuis la paie validée"><input name="costRate" inputMode="decimal" className="input" defaultValue={e?.costRate ?? ""} /></Field>
        <Field label="Prix de vente horaire (TND)"><input name="billRate" inputMode="decimal" className="input" defaultValue={e?.billRate ?? ""} /></Field>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-slate-700">Primes, indemnités et avantages en nature fixes (mensuels)</legend>
        <datalist id="rubric-labels">{rubrics.filter((r) => r.active).map((r) => <option key={r.id} value={r.label} />)}</datalist>
        <div className="overflow-x-auto">
          <table className="data-table min-w-[720px]">
            <thead><tr><th>Rubrique</th><th className="w-36">Type</th><th className="w-32">Montant</th><th className="w-32">CNSS</th><th className="w-36">IRPP</th></tr></thead>
            <tbody>
              {rows.map((it, i) => (
                <tr key={i}>
                  <td><input name="item_label" list="rubric-labels" className="input" defaultValue={it?.label ?? ""} placeholder={i === items.length ? "ex. Prime de transport" : ""} aria-label="Rubrique" /></td>
                  <td>
                    <select name="item_kind" className="input" defaultValue={kindOf(it)}>
                      <option value="prime">Prime</option><option value="indemnite">Indemnité</option><option value="avantage">Avantage en nature</option>
                    </select>
                  </td>
                  <td><input name="item_amount" inputMode="decimal" className="input" defaultValue={it?.amount ?? ""} aria-label="Montant" /></td>
                  <td><select name="item_cnss" className="input" defaultValue={it ? (it.cnss ? "1" : "0") : "1"}><option value="1">Soumis</option><option value="0">Non soumis</option></select></td>
                  <td><select name="item_taxable" className="input" defaultValue={it ? (it.taxable ? "1" : "0") : "1"}><option value="1">Imposable</option><option value="0">Non imposable</option></select></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-xs text-slate-500">Un avantage en nature est toujours soumis CNSS et imposable, et n&apos;est pas versé en net.</p>
      </fieldset>
      {e && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={e.active} /> Salarié actif (inclus dans la paie)</label>}
      <SubmitButton>{e ? "Enregistrer" : "Créer le salarié"}</SubmitButton>
    </ActionForm>
  );
}
