import { getOrganization } from "@/server/accounts";
import { pageCtx } from "@/lib/page";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Paramètres" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  const prefixes: [string, string, string][] = [
    ["quotePrefix", "Devis", org.quotePrefix],
    ["deliveryPrefix", "Bon de livraison", org.deliveryPrefix],
    ["exitPrefix", "Bon de sortie", org.exitPrefix],
    ["invoicePrefix", "Facture", org.invoicePrefix],
    ["feeNotePrefix", "Note d'honoraires", org.feeNotePrefix],
    ["creditNotePrefix", "Avoir", org.creditNotePrefix],
    ["receiptPrefix", "Bon d'entrée", org.receiptPrefix],
  ];
  return (
    <>
      <PageHeader title="Paramètres" subtitle="Fiscalité et numérotation des documents" />
      <ActionForm action={factureAction} hidden={{ op: "settings.save" }} className="grid gap-6 lg:grid-cols-2">
        <Card title="Fiscalité">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Droit de timbre (TND)" hint="1,000 ; grandes surfaces : 1,500 / 2,000 (LF 2026)"><input name="stampDuty" className="input" defaultValue={org.stampDuty} /></Field>
            <Field label="Taux FODEC (%)"><input name="fodecRate" className="input" defaultValue={org.fodecRate} /></Field>
            <Field label="Seuil de retenue à la source (TND TTC)"><input name="withholdingThreshold" className="input" defaultValue={org.withholdingThreshold} /></Field>
            <Field label="Délai de paiement par défaut (jours)"><input name="defaultPaymentTermsDays" className="input" defaultValue={org.defaultPaymentTermsDays} /></Field>
          </div>
        </Card>
        <Card title="Préfixes de numérotation" actions={<span className="text-xs text-slate-500">Format : PRÉFIXE-AAAA-00001</span>}>
          <div className="grid gap-3 md:grid-cols-2">
            {prefixes.map(([name, label, v]) => (
              <Field key={name} label={label}><input name={name} className="input" defaultValue={v} maxLength={6} /></Field>
            ))}
          </div>
        </Card>
        {s.role === "admin" && <div><SubmitButton>Enregistrer les paramètres</SubmitButton></div>}
      </ActionForm>
    </>
  );
}
