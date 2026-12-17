import { getInventory } from "@/server/stock";
import { orNotFound, pageCtx } from "@/lib/page";
import { formatTND, round3 } from "@/lib/money";
import { fmtDate } from "@/lib/labels";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { s, db } = await pageCtx();
  const { inventory: inv, lines } = await orNotFound(getInventory(db, s, id));
  const draft = inv.status === "draft";
  const gap = lines.reduce((a, l) => a + (l.line.countedQty === null ? 0 : (l.line.countedQty - l.line.expectedQty) * l.cost), 0);
  return (
    <>
      <PageHeader title={<span className="flex items-center gap-3">Inventaire {inv.number} {draft ? <Badge tone="amber">En cours</Badge> : <Badge tone="green">Validé</Badge>}</span>} subtitle={fmtDate(inv.date)} back={{ href: "/facture/inventaires", label: "Inventaires" }} />
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Stat label="Articles" value={lines.length} />
        <Stat label="Comptés" value={lines.filter((l) => l.line.countedQty !== null).length} />
        <Stat label="Écart valorisé" value={formatTND(round3(gap))} tone={Math.abs(gap) > 0 ? "warn" : "good"} />
      </div>
      <Card padded={false}>
        <ActionForm action={factureAction} hidden={{ op: "inventory.counts", id }}>
          <table className="data-table">
            <thead><tr><th>Réf.</th><th>Article</th><th className="num">Théorique</th><th className="num w-40">Compté</th><th className="num">Écart</th><th className="num">Valeur écart</th></tr></thead>
            <tbody>{lines.map(({ line, name, reference, unit, cost }) => {
              const diff = line.countedQty === null ? null : round3(line.countedQty - line.expectedQty);
              return (
                <tr key={line.id}>
                  <td className="font-mono text-xs">{reference}</td><td>{name}</td><td className="num">{line.expectedQty} {unit}</td>
                  <td className="num">{draft ? <input name={`count_${line.id}`} defaultValue={line.countedQty ?? ""} inputMode="decimal" className="input text-right" aria-label={`Compté ${name}`} /> : line.countedQty}</td>
                  <td className={`num ${diff ? (diff < 0 ? "text-rose-700" : "text-emerald-700") : ""}`}>{diff === null ? "—" : diff}</td>
                  <td className="num">{diff === null ? "—" : formatTND(diff * cost, false)}</td>
                </tr>
              );
            })}</tbody>
          </table>
          {draft && (
            <div className="flex gap-3 border-t border-slate-100 p-3">
              <SubmitButton className="btn-secondary">Enregistrer le comptage</SubmitButton>
              <SubmitButton name="validate" value="true" confirm="Valider l'inventaire et comptabiliser les écarts en stock ?">Valider l&apos;inventaire</SubmitButton>
            </div>
          )}
        </ActionForm>
      </Card>
    </>
  );
}
