import Link from "next/link";
import { listContracts } from "@/server/po-sales";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { BILLING_METHOD, fmtDate, PROJECT_STATUS } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader, StatusBadge } from "@/components/ui";

export const metadata = { title: "Contrats projet" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const list = await listContracts(db, s);
  return (
    <>
      <PageHeader title="Contrats projet" subtitle="Créés automatiquement à la signature d'un devis projet — une ligne de contrat = un projet" />
      {list.length === 0 ? <Card><Empty action={<Link href="/projets/devis" className="btn-primary">Devis projet</Link>}>Aucun contrat. Gagnez un devis projet pour créer le premier.</Empty></Card> : (
        <div className="space-y-6">
          {list.map(({ c, customerName, projects }) => (
            <Card key={c.id} title={<span className="flex items-center gap-2">{c.number} · {c.name} {c.status === "active" ? <Badge tone="green">Actif</Badge> : <Badge>Clôturé</Badge>}</span>} actions={<span className="text-sm"><span className="text-slate-500">{customerName} · signé le {fmtDate(c.signedAt)} · </span><strong>{formatTND(c.totalAmount)}</strong></span>} padded={false}>
              <table className="data-table">
                <thead><tr><th>Projet</th><th>Facturation</th><th>Période</th><th>Statut</th><th className="num">Valeur</th></tr></thead>
                <tbody>{projects.map((p) => (
                  <tr key={p.id}><td><Link href={`/projets/projets/${p.id}`} className="font-medium text-brand-700 hover:underline">{p.code} · {p.name}</Link></td><td>{BILLING_METHOD[p.billingMethod]}</td><td>{fmtDate(p.startDate)} → {fmtDate(p.endDate)}</td><td><StatusBadge map={PROJECT_STATUS} value={p.status} /></td><td className="num">{formatTND(p.contractValue, false)}</td></tr>
                ))}</tbody>
              </table>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
