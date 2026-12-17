import { getOrganization } from "@/server/accounts";
import { activeVatRates } from "@/server/sales";
import { pageCtx } from "@/lib/page";
import { Card, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "TVA" };

const RATES = [
  { rate: 19, label: "Taux normal", detail: "Taux général, prestations de conseil, professions libérales" },
  { rate: 13, label: "Taux intermédiaire", detail: "Certaines opérations désignées (Code de la TVA)" },
  { rate: 7, label: "Taux réduit", detail: "Produits et services désignés (santé, livres, transport…)" },
  { rate: 0, label: "Exonéré / suspendu", detail: "Exportations, opérations exonérées ou en suspension" },
];

export default async function Page() {
  const { s, db } = await pageCtx();
  const active = activeVatRates(await getOrganization(db, s));
  return (
    <>
      <PageHeader title="TVA" subtitle="Taux de TVA proposés dans vos documents (Code de la TVA, art. 7)" />
      <Card>
        <ActionForm action={factureAction} hidden={{ op: "tva.save" }} className="space-y-3">
          {RATES.map((r) => (
            <label key={r.rate} className="flex items-center gap-4 rounded-lg border border-slate-200 p-3">
              <input type="checkbox" name="vat" value={r.rate} defaultChecked={active.includes(r.rate)} className="h-4 w-4" />
              <span className="w-16 text-lg font-bold tabular-nums">{r.rate} %</span>
              <span><span className="block font-medium">{r.label}</span><span className="text-xs text-slate-500">{r.detail}</span></span>
            </label>
          ))}
          {s.role === "admin" && <SubmitButton>Enregistrer</SubmitButton>}
        </ActionForm>
      </Card>
    </>
  );
}
