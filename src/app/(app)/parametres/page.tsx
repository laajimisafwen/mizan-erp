import { getOrganization, listUsers } from "@/server/accounts";
import { defaultPayrollParams } from "@/lib/tax/payroll";
import { pageCtx, currentYear } from "@/lib/page";
import { ROLES } from "@/lib/labels";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { createUserAction, saveOrgAction, savePayrollSettingsAction, saveTaxSettingsAction } from "@/app/actions/settings";

export const metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  const users = await listUsers(db, s);
  const def = defaultPayrollParams(currentYear());
  const ps = org.payrollSettings ?? {};
  const isAdmin = s.role === "admin";
  return (
    <>
      <PageHeader title="Paramètres" subtitle={isAdmin ? "Société, fiscalité, paie et utilisateurs" : "Lecture seule — réservé à l'administrateur"} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Société">
          <ActionForm action={saveOrgAction} className="grid gap-3 md:grid-cols-2">
            <Field label="Raison sociale" className="md:col-span-2"><input name="name" className="input" defaultValue={org.name} /></Field>
            <Field label="Forme juridique"><input name="legalForm" className="input" defaultValue={org.legalForm ?? ""} /></Field>
            <Field label="Matricule fiscal"><input name="taxId" className="input" defaultValue={org.taxId ?? ""} /></Field>
            <Field label="Registre de commerce"><input name="tradeRegister" className="input" defaultValue={org.tradeRegister ?? ""} /></Field>
            <Field label="N° employeur CNSS"><input name="cnssEmployerNumber" className="input" defaultValue={org.cnssEmployerNumber ?? ""} /></Field>
            <Field label="Adresse" className="md:col-span-2"><input name="address" className="input" defaultValue={org.address ?? ""} /></Field>
            <Field label="Ville"><input name="city" className="input" defaultValue={org.city ?? ""} /></Field>
            <Field label="Téléphone"><input name="phone" className="input" defaultValue={org.phone ?? ""} /></Field>
            <Field label="E-mail"><input name="email" className="input" defaultValue={org.email ?? ""} /></Field>
            <Field label="RIB"><input name="bankRib" className="input" defaultValue={org.bankRib ?? ""} /></Field>
            {isAdmin && <div className="md:col-span-2"><SubmitButton>Enregistrer</SubmitButton></div>}
          </ActionForm>
        </Card>
        <div className="space-y-6">
          <Card title="Facturation & fiscalité">
            <ActionForm action={saveTaxSettingsAction} className="grid gap-3 md:grid-cols-3">
              <Field label="Timbre fiscal (TND)" hint="1,000 standard ; 1,500/2,000 grandes surfaces"><input name="stampDuty" className="input" defaultValue={org.stampDuty} /></Field>
              <Field label="Taux FODEC (%)"><input name="fodecRate" className="input" defaultValue={org.fodecRate} /></Field>
              <Field label="Seuil retenue à la source (TND)"><input name="withholdingThreshold" className="input" defaultValue={org.withholdingThreshold} /></Field>
              <Field label="Délai de paiement (j)"><input name="defaultPaymentTermsDays" className="input" defaultValue={org.defaultPaymentTermsDays} /></Field>
              <Field label="Préfixe facture"><input name="invoicePrefix" className="input" defaultValue={org.invoicePrefix} /></Field>
              <Field label="Préfixe devis"><input name="quotePrefix" className="input" defaultValue={org.quotePrefix} /></Field>
              <Field label="Préfixe avoir"><input name="creditNotePrefix" className="input" defaultValue={org.creditNotePrefix} /></Field>
              {isAdmin && <div className="md:col-span-3"><SubmitButton>Enregistrer</SubmitButton></div>}
            </ActionForm>
          </Card>
          <Card title={`Paie — taux appliqués (${currentYear()})`}>
            <ActionForm action={savePayrollSettingsAction} className="grid gap-3 md:grid-cols-3">
              {([
                ["cnssEmployeeRate", "CNSS salariale (%)"],
                ["cnssEmployerRate", "CNSS patronale (%)"],
                ["workAccidentRate", "Accident du travail (%)"],
                ["tfpRate", "TFP (%)"],
                ["foprolosRate", "FOPROLOS (%)"],
                ["cssRate", "CSS (%)"],
              ] as const).map(([k, label]) => (
                <Field key={k} label={label} hint={`légal : ${def[k]}`}>
                  <input name={k} className="input" defaultValue={ps[k] ?? ""} placeholder={String(def[k])} />
                </Field>
              ))}
              <p className="text-xs text-slate-500 md:col-span-3">Laissez vide pour appliquer automatiquement le taux légal de l&apos;année de paie.</p>
              {isAdmin && <div className="md:col-span-3"><SubmitButton>Enregistrer</SubmitButton></div>}
            </ActionForm>
          </Card>
        </div>
        <Card title="Utilisateurs" className="xl:col-span-2">
          <div className="grid gap-6 lg:grid-cols-2">
            <table className="data-table">
              <thead><tr><th>Nom</th><th>E-mail</th><th>Rôle</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td><Badge tone={u.role === "admin" ? "blue" : "gray"}>{ROLES[u.role]}</Badge></td></tr>
                ))}
              </tbody>
            </table>
            {isAdmin && (
              <ActionForm action={createUserAction} resetOnSuccess className="grid gap-3 md:grid-cols-2">
                <Field label="Nom"><input name="name" required className="input" /></Field>
                <Field label="E-mail"><input name="email" type="email" required className="input" /></Field>
                <Field label="Mot de passe initial"><input name="password" type="password" required minLength={8} className="input" /></Field>
                <Field label="Rôle">
                  <select name="role" className="input">{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </Field>
                <div className="md:col-span-2"><SubmitButton>Ajouter l&apos;utilisateur</SubmitButton></div>
              </ActionForm>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
