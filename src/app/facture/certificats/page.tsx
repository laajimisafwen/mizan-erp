import Link from "next/link";
import { listCertificates, listSuppliers } from "@/server/facture-admin";
import { pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { formatTND } from "@/lib/money";
import { fmtDate } from "@/lib/labels";
import { Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { factureAction } from "@/app/actions/facture";

export const metadata = { title: "Certificats de retenue" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [list, suppliers] = await Promise.all([listCertificates(db, s), listSuppliers(db, s)]);
  return (
    <>
      <PageHeader title="Certificats de retenue à la source" subtitle="Retenues opérées sur les paiements à vos fournisseurs" />
      <div className="mb-6 grid grid-cols-2 gap-4"><Stat label="Certificats" value={list.length} /><Stat label="Total retenu" value={formatTND(list.reduce((a, c) => a + c.c.amount, 0))} /></div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucun certificat.</Empty> : (
            <table className="data-table">
              <thead><tr><th>N°</th><th>Date</th><th>Fournisseur</th><th>Nature</th><th className="num">Brut</th><th className="num">Taux</th><th className="num">Retenue</th><th /></tr></thead>
              <tbody>{list.map(({ c, supplierName }) => (
                <tr key={c.id}><td className="font-mono text-xs">{c.number}</td><td>{fmtDate(c.date)}</td><td>{supplierName}</td><td className="text-xs">{c.nature}</td><td className="num">{formatTND(c.grossAmount, false)}</td><td className="num">{c.rate} %</td><td className="num font-medium">{formatTND(c.amount, false)}</td>
                  <td><Link href={`/imprimer/certificat/${c.id}`} target="_blank" className="text-xs text-brand-700 hover:underline">Imprimer</Link></td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouveau certificat">
          <ActionForm action={factureAction} hidden={{ op: "certificate.create" }} resetOnSuccess className="space-y-3">
            <Field label="Fournisseur *"><select name="supplierId" required className="input">{suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            <Field label="Date"><input name="date" type="date" className="input" defaultValue={today()} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Montant brut TTC *"><input name="grossAmount" inputMode="decimal" required className="input" /></Field>
              <Field label="Taux (%)"><select name="rate" className="input" defaultValue="1.5">{[0.5, 1, 1.5, 3, 5, 10, 15, 25].map((r) => <option key={r} value={r}>{r} %</option>)}</select></Field>
            </div>
            <Field label="Nature"><input name="nature" className="input" placeholder="Achats de marchandises et services" /></Field>
            <SubmitButton>Créer le certificat</SubmitButton>
          </ActionForm>
          <p className="mt-3 text-xs text-slate-500">Astuce : depuis un bon d&apos;entrée validé, un clic génère le certificat avec le taux du fournisseur.</p>
        </Card>
      </div>
    </>
  );
}
