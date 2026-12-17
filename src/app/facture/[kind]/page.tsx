import Link from "next/link";
import { notFound } from "next/navigation";
import { listDocuments, PAYABLE_TYPES } from "@/server/sales";
import { pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { DOC_STATUS, fmtDate, KIND_TITLE, KIND_TO_TYPE, PAY_STATUS } from "@/lib/labels";
import { Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

type Kind = keyof typeof KIND_TO_TYPE;

const NEW_LABEL: Record<Kind, string> = {
  devis: "Nouveau devis",
  sorties: "Nouveau bon de sortie",
  livraisons: "Nouveau bon de livraison",
  factures: "Nouvelle facture",
  honoraires: "Nouvelle note d'honoraires",
  avoirs: "",
  entrees: "Nouveau bon d'entrée",
};
const HELP: Record<Kind, string> = {
  devis: "Proposition commerciale — transformable en bon de livraison ou en facture",
  sorties: "Sortie de stock (interne, échantillon, casse…) sans facturation",
  livraisons: "Livraison au client (sort le stock) — regroupez plusieurs BL en une seule facture",
  factures: "Facture fiscale : TVA, FODEC, droit de timbre et retenue à la source",
  honoraires: "Prestations libérales — retenue à la source sur honoraires, sans FODEC",
  avoirs: "Avoirs créés depuis une facture validée (annulation totale)",
  entrees: "Réception fournisseur : entrée en stock au coût d'achat (CMUP) et TVA déductible",
};

export default async function Page({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ status?: string; q?: string }> }) {
  const { kind } = await params;
  if (!(kind in KIND_TO_TYPE)) notFound();
  const k = kind as Kind;
  const type = KIND_TO_TYPE[k];
  const { status, q } = await searchParams;
  const { s, db } = await pageCtx();
  let rows = await listDocuments(db, s, type);
  const payable = PAYABLE_TYPES.includes(type);
  const payState = (r: (typeof rows)[number]) => (r.paidAmount >= r.netToPay - 0.0005 ? "paid" : r.paidAmount > 0 ? "partial" : "unpaid");
  if (status) rows = rows.filter((r) => (status === "unpaid" ? r.status === "validated" && payState(r) !== "paid" : r.status === status));
  if (q) rows = rows.filter((r) => `${r.number ?? ""} ${r.customerName}`.toLowerCase().includes(q.toLowerCase()));
  const validated = rows.filter((r) => r.status !== "draft");
  const isDelivery = type === "delivery";
  const asOf = today();

  const table = (
    <table className="data-table">
      <thead>
        <tr>
          {isDelivery && <th className="w-8" />}
          <th>N°</th><th>Date</th><th>{type === "receipt" ? "Fournisseur" : "Client"}</th><th>Statut</th>
          {payable && <th>Paiement</th>}
          <th className="num">HT</th><th className="num">TTC</th>
          {payable && <th className="num">Reste dû</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const late = payable && r.status === "validated" && r.dueDate && r.dueDate < asOf && payState(r) !== "paid";
          return (
            <tr key={r.id}>
              {isDelivery && <td>{r.status === "validated" && !r.invoiceId && <input type="checkbox" name="ids" value={r.id} aria-label={`Sélectionner ${r.number}`} />}</td>}
              <td><Link href={`/facture/document/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.number ?? "Brouillon"}</Link></td>
              <td>{fmtDate(r.issueDate)}{late && <span className="ml-1 text-xs font-medium text-rose-600">en retard</span>}</td>
              <td>{r.customerName}</td>
              <td><StatusBadge map={DOC_STATUS} value={isDelivery && r.invoiceId ? "invoiced" : r.status} /></td>
              {payable && <td>{r.status === "validated" ? <StatusBadge map={PAY_STATUS} value={payState(r)} /> : "—"}</td>}
              <td className="num">{formatTND(r.totalHT, false)}</td>
              <td className="num font-medium">{formatTND(r.totalTTC, false)}</td>
              {payable && <td className="num">{r.status === "validated" ? formatTND(Math.max(0, r.netToPay - r.paidAmount), false) : "—"}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  const filters = [["", "Tous"], ["draft", "Brouillons"], ...(type === "quote" ? [["sent", "Envoyés"], ["accepted", "Acceptés"], ["rejected", "Refusés"]] : [["validated", "Validés"]]), ...(payable ? [["unpaid", "Non soldés"]] : [])];

  return (
    <>
      <PageHeader title={KIND_TITLE[k]} subtitle={HELP[k]} actions={NEW_LABEL[k] && <Link href={`/facture/${k}/nouveau`} className="btn-primary">+ {NEW_LABEL[k]}</Link>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Documents" value={rows.length} />
        <Stat label="Brouillons" value={rows.filter((r) => r.status === "draft").length} />
        <Stat label="Total HT (hors brouillons)" value={formatTND(validated.reduce((a, r) => a + r.totalHT, 0))} />
        {payable ? (
          <Stat label="Reste à encaisser" value={formatTND(validated.reduce((a, r) => a + Math.max(0, r.netToPay - r.paidAmount), 0))} tone="warn" />
        ) : isDelivery ? (
          <Stat label="BL à facturer" value={rows.filter((r) => r.status === "validated" && !r.invoiceId).length} tone="warn" />
        ) : (
          <Stat label="Total TTC" value={formatTND(validated.reduce((a, r) => a + r.totalTTC, 0))} />
        )}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {filters.map(([v, l]) => (
          <Link key={v} href={`/facture/${k}${v ? `?status=${v}` : ""}`} className={`rounded-full px-3 py-1 text-xs font-medium ${(status ?? "") === v ? "bg-brand-700 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{l}</Link>
        ))}
        <form className="ml-auto"><input name="q" defaultValue={q} placeholder="Rechercher…" className="input w-56" /></form>
      </div>
      <Card padded={false}>
        {rows.length === 0 ? <Empty>Aucun document.</Empty> : isDelivery ? (
          <ActionForm action={factureAction} hidden={{ op: "deliveries.invoice" }}>
            <div className="overflow-x-auto">{table}</div>
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-3">
              <span className="text-xs text-slate-500">Cochez des BL validés d&apos;un même client :</span>
              <input type="date" name="date" defaultValue={asOf} className="input w-40" aria-label="Date de facture" />
              <SubmitButton>Facturer les BL sélectionnés</SubmitButton>
            </div>
          </ActionForm>
        ) : <div className="overflow-x-auto">{table}</div>}
      </Card>
    </>
  );
}
