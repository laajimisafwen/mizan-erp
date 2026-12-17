import { getOrganization } from "@/server/accounts";
import { pageCtx } from "@/lib/page";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Mise en page" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  const l = { primaryColor: "#1e4f8f", showLogo: true, showQr: true, showAmountInWords: true, showBankDetails: true, ...org.layout };
  const check = (name: keyof typeof l, label: string) => (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={name} defaultChecked={!!l[name]} /> {label}</label>
  );
  return (
    <>
      <PageHeader title="Mise en page des documents" subtitle="Apparence de vos devis, factures, bons et avoirs imprimés" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Options">
          <ActionForm action={factureAction} hidden={{ op: "layout.save" }} className="space-y-4">
            <Field label="Couleur principale"><input type="color" name="primaryColor" defaultValue={l.primaryColor} className="h-10 w-24 rounded border" /></Field>
            {check("showLogo", "Afficher le logo")}
            {check("showQr", "Afficher le QR code de vérification")}
            {check("showAmountInWords", "Afficher le montant en toutes lettres")}
            {check("showBankDetails", "Afficher le RIB en pied de page")}
            <Field label="Mention en tête de document"><input name="headerNote" className="input" defaultValue={l.headerNote ?? ""} placeholder="Ex. : Société agréée…" /></Field>
            <Field label="Libellé de signature"><input name="signatureLabel" className="input" defaultValue={l.signatureLabel ?? "Cachet et signature"} /></Field>
            <Field label="Texte de pied de page"><textarea name="footerText" rows={3} className="input" defaultValue={l.footerText ?? ""} placeholder="Conditions générales, pénalités de retard…" /></Field>
            <SubmitButton>Enregistrer</SubmitButton>
          </ActionForm>
        </Card>
        <Card title="Aperçu">
          <div className="rounded-lg border border-slate-200 p-5 text-xs">
            <div className="flex justify-between border-b-2 pb-3" style={{ borderColor: l.primaryColor }}>
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {l.showLogo && org.logo ? <img src={org.logo} alt="" className="mb-2 max-h-10" /> : null}
                <p className="font-semibold">{org.name}</p>
                <p>MF : {org.taxId ?? "—"}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold uppercase" style={{ color: l.primaryColor }}>Facture</p>
                <p>N° FA-2026-00001</p>
              </div>
            </div>
            {l.headerNote && <p className="mt-2 italic">{l.headerNote}</p>}
            <div className="mt-3 rounded px-2 py-1 text-white" style={{ background: l.primaryColor }}>Désignation · Qté · P.U. HT · Total</div>
            {l.showAmountInWords && <p className="mt-3 rounded bg-slate-50 p-2">Arrêtée la présente facture à la somme de : <strong>Mille cent quatre-vingt-onze dinars</strong></p>}
            <div className="mt-4 flex justify-between text-slate-500">
              <span>{l.showBankDetails ? `RIB : ${org.bankRib ?? "—"}` : ""}</span>
              <span className="border-t pt-1">{l.signatureLabel ?? "Cachet et signature"}</span>
            </div>
            {l.footerText && <p className="mt-3 border-t pt-2 text-[10px] text-slate-500">{l.footerText}</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
