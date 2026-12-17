import { listRubrics } from "@/server/hr";
import type { DB } from "@/db";
import type { Session } from "@/lib/session";
import { formatTND } from "@/lib/money";
import { Badge, Card, Empty, Field, PageHeader } from "./ui";
import { ActionButton, ActionForm, SubmitButton } from "./action-form";
import { paieAction } from "@/app/actions/paie";

export async function RubricsView({ db, s, mode }: { db: DB; s: Session; mode: "primes" | "avantages" }) {
  const all = await listRubrics(db, s);
  const list = all.filter((r) => (mode === "avantages" ? r.kind === "avantage" : r.kind !== "avantage"));
  const isAv = mode === "avantages";
  return (
    <>
      <PageHeader
        title={isAv ? "Avantages en nature" : "Primes et indemnités"}
        subtitle={isAv ? "Voiture de fonction, logement, téléphone… — soumis CNSS et IRPP, non versés en net" : "Rubriques de paie réutilisables sur les fiches salariés et les bulletins"}
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucune rubrique.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Code</th><th>Libellé</th>{!isAv && <th>Type</th>}<th>CNSS</th><th>IRPP</th><th className="num">Montant par défaut</th><th /></tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.id} className={r.active ? "" : "opacity-50"}>
                  <td className="font-mono text-xs">{r.code}</td><td className="font-medium">{r.label}</td>
                  {!isAv && <td>{r.kind === "prime" ? <Badge tone="blue">Prime</Badge> : <Badge>Indemnité</Badge>}</td>}
                  <td>{r.cnss ? <Badge tone="amber">Soumis</Badge> : <Badge tone="green">Non soumis</Badge>}</td>
                  <td>{r.taxable ? <Badge tone="amber">Imposable</Badge> : <Badge tone="green">Non imposable</Badge>}</td>
                  <td className="num">{formatTND(r.defaultAmount)}</td>
                  <td className="num"><ActionButton action={paieAction} fields={{ op: "rubric.toggle", id: r.id, active: r.active ? "" : "true" }} className="btn-ghost text-xs">{r.active ? "Désactiver" : "Activer"}</ActionButton></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title={isAv ? "Nouvel avantage" : "Nouvelle rubrique"}>
          <ActionForm action={paieAction} hidden={{ op: "rubric.create", ...(isAv ? { kind: "avantage", cnss: "true", taxable: "true" } : {}) }} resetOnSuccess className="space-y-3">
            <Field label="Libellé *"><input name="label" required className="input" placeholder={isAv ? "Voiture de fonction" : "Prime de rendement"} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Code" hint="auto si vide"><input name="code" className="input" /></Field>
              <Field label="Montant par défaut"><input name="defaultAmount" inputMode="decimal" className="input" /></Field>
            </div>
            {!isAv && (
              <>
                <Field label="Type"><select name="kind" className="input"><option value="prime">Prime</option><option value="indemnite">Indemnité</option></select></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="cnss" defaultChecked /> Soumise à la CNSS</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="taxable" defaultChecked /> Imposable (IRPP)</label>
              </>
            )}
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
          {!isAv && <p className="mt-3 text-xs text-slate-500">Ex. : prime de transport et de présence soumises ; indemnités de représentation à justifier non imposables.</p>}
        </Card>
      </div>
    </>
  );
}
