import { getOrganization } from "@/server/accounts";
import { pageCtx, currentYear } from "@/lib/page";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Clôture de l'année commerciale" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  const closed = org.closedYears ?? [];
  const isAdmin = s.role === "admin";
  return (
    <>
      <PageHeader title="Clore l'année commerciale" subtitle="Verrouille la création et la modification des documents datés de l'année clôturée" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Clôturer une année">
          <ActionForm action={factureAction} hidden={{ op: "year.close" }} className="space-y-3">
            <Field label="Année"><input name="year" type="number" defaultValue={currentYear() - 1} className="input" /></Field>
            <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">
              <li>Tous les brouillons de l&apos;année doivent être validés ou supprimés.</li>
              <li>La numérotation repart automatiquement à 1 sur la nouvelle année.</li>
              <li>Les règlements restent possibles sur les factures de l&apos;année clôturée.</li>
            </ul>
            {isAdmin && <SubmitButton confirm="Clôturer définitivement cette année commerciale ?">Clôturer l&apos;année</SubmitButton>}
          </ActionForm>
        </Card>
        <Card title="Années clôturées">
          {closed.length === 0 ? <p className="text-sm text-slate-500">Aucune année clôturée.</p> : (
            <ul className="space-y-2">
              {closed.map((y) => (
                <li key={y} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                  <span className="flex items-center gap-2 font-semibold">{y} <Badge tone="green">Clôturée</Badge></span>
                  {isAdmin && <ActionButton action={factureAction} fields={{ op: "year.reopen", year: String(y) }} className="btn-ghost text-xs" confirm={`Rouvrir l'année ${y} ?`}>Rouvrir</ActionButton>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
