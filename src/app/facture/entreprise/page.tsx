import { getOrganization } from "@/server/accounts";
import { pageCtx } from "@/lib/page";
import { Card, PageHeader } from "@/components/ui";
import { OrgForm } from "@/components/org-form";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Fiche d'entreprise" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  const canEdit = s.role === "admin";
  return (
    <>
      <PageHeader title="Fiche d'entreprise" subtitle="Ces informations figurent sur vos factures et déclarations" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Identification" className="xl:col-span-2"><OrgForm org={org} action={factureAction} canEdit={canEdit} /></Card>
        <Card title="Logo">
          <div className="mb-4 flex h-32 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {org.logo ? <img src={org.logo} alt="Logo de la société" className="max-h-28 max-w-full" /> : <span className="text-sm text-slate-400">Aucun logo</span>}
          </div>
          {canEdit && (
            <>
              <ActionForm action={factureAction} hidden={{ op: "logo.save" }} className="space-y-3">
                <input type="file" name="logo" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="block w-full text-sm" />
                <SubmitButton>Téléverser le logo</SubmitButton>
              </ActionForm>
              {org.logo && (
                <ActionForm action={factureAction} hidden={{ op: "logo.save", remove: "true" }} className="mt-2">
                  <SubmitButton className="btn-ghost text-xs text-rose-600">Supprimer le logo</SubmitButton>
                </ActionForm>
              )}
              <p className="mt-2 text-xs text-slate-500">PNG, JPEG, SVG ou WebP — 300 Ko maximum.</p>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
