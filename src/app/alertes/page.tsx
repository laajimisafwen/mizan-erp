import Link from "next/link";
import { computeAlerts } from "@/server/alerts";
import { pageCtx } from "@/lib/page";
import { today } from "@/server/core";
import { APPS } from "@/lib/nav";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Alertes" };

export default async function AlertsPage() {
  const { s, db } = await pageCtx();
  const alerts = await computeAlerts(db, s, today());
  return (
    <>
      <PageHeader title="Centre d'alertes" subtitle="Ce qui demande une action dans vos trois applications" />
      <Card padded={false}>
        {alerts.length === 0 ? (
          <Empty>Aucune alerte. Tout est à jour 🎉</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {alerts.map((a, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone={a.severity === "high" ? "red" : a.severity === "medium" ? "amber" : "gray"}>{a.severity === "high" ? "Urgent" : a.severity === "medium" ? "À traiter" : "Info"}</Badge>
                    <span className="text-xs font-semibold" style={{ color: APPS[a.app].color }}>{APPS[a.app].name}</span>
                  </div>
                  <p className="mt-1 font-medium">{a.title}</p>
                  <p className="text-sm text-slate-500">{a.detail}</p>
                </div>
                <Link href={a.href} className="btn-secondary">Traiter</Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
