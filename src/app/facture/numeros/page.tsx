import { getOrganization } from "@/server/accounts";
import { sequencesFor } from "@/server/facture-admin";
import { DOC_LABELS, type DocType } from "@/server/sales";
import { pageCtx, currentYear } from "@/lib/page";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Numéros initiaux" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const year = Number((await searchParams).year) || currentYear();
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  const seqs = await sequencesFor(db, s, year);
  const prefix: Record<DocType, string> = { quote: org.quotePrefix, delivery: org.deliveryPrefix, exit: org.exitPrefix, invoice: org.invoicePrefix, fee_note: org.feeNotePrefix, credit_note: org.creditNotePrefix, receipt: org.receiptPrefix };
  return (
    <>
      <PageHeader title="Numéros initiaux des documents" subtitle="Reprise depuis un autre logiciel : définissez le premier numéro de l'année" actions={<form><input name="year" type="number" defaultValue={year} className="input w-28" /></form>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Prochains numéros ${year}`} padded={false}>
          <table className="data-table">
            <thead><tr><th>Document</th><th>Prochain numéro</th></tr></thead>
            <tbody>
              {(Object.keys(DOC_LABELS) as DocType[]).map((t) => {
                const next = seqs.find((x) => x.type === t)?.next ?? 1;
                return <tr key={t}><td>{DOC_LABELS[t]}</td><td className="font-mono">{prefix[t]}-{year}-{String(next).padStart(5, "0")}</td></tr>;
              })}
            </tbody>
          </table>
        </Card>
        <Card title="Définir un numéro initial">
          <ActionForm action={factureAction} hidden={{ op: "number.set", year: String(year) }} className="space-y-3">
            <Field label="Document">
              <select name="type" className="input">{(Object.keys(DOC_LABELS) as DocType[]).map((t) => <option key={t} value={t}>{DOC_LABELS[t]}</option>)}</select>
            </Field>
            <Field label="Premier numéro à utiliser"><input name="first" type="number" min={1} required className="input" /></Field>
            <p className="text-xs text-slate-500">Possible uniquement tant qu&apos;aucun document de ce type n&apos;a été numéroté sur {year} (numérotation continue sans trou).</p>
            {s.role === "admin" && <SubmitButton>Enregistrer</SubmitButton>}
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
