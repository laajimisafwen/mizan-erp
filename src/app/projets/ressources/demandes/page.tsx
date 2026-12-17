import Link from "next/link";
import { listResourceRequests, matchResources } from "@/server/resources";
import { pageCtx } from "@/lib/page";
import { fmtDate } from "@/lib/labels";
import { Badge, Card, Empty, PageHeader, Progress } from "@/components/ui";
import { ActionButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Demandes de ressources" };

export default async function Page({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await searchParams;
  const { s, db } = await pageCtx();
  const list = await listResourceRequests(db, s);
  const openList = list.filter((x) => x.r.status === "open");
  const selected = request ?? openList[0]?.r.id;
  const matches = selected ? await matchResources(db, s, selected) : [];
  const req = list.find((x) => x.r.id === selected);
  return (
    <>
      <PageHeader title="Demandes de ressources" subtitle="Recherche de ressources par rôle, compétence et disponibilité — réserver affecte la ressource au projet" />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Demandes" padded={false} className="xl:col-span-2">
          {list.length === 0 ? <Empty>Aucune demande. Créez-en depuis l&apos;onglet « Équipe & ressources » d&apos;un projet.</Empty> : (
            <ul className="divide-y divide-slate-100 text-sm">{list.map(({ r, roleName, skillName, projectCode, projectName }) => (
              <li key={r.id} className={selected === r.id ? "bg-brand-50" : ""}>
                <Link href={`/projets/ressources/demandes?request=${r.id}`} className="block px-5 py-3">
                  <span className="flex items-center justify-between"><span className="font-medium">{roleName ?? "Tout rôle"}{skillName && ` · ${skillName}`}</span>{r.status === "open" ? <Badge tone="amber">Ouverte</Badge> : <Badge tone="green">Pourvue</Badge>}</span>
                  <span className="block text-xs text-slate-500">{projectCode} · {projectName} — {r.hours} h du {fmtDate(r.startDate)} au {fmtDate(r.endDate)}</span>
                </Link>
              </li>
            ))}</ul>
          )}
        </Card>
        <Card title={req ? `Ressources suggérées — ${req.roleName ?? "tout rôle"}, ${req.r.hours} h` : "Ressources suggérées"} padded={false} className="xl:col-span-3">
          {!req ? <Empty>Sélectionnez une demande.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Ressource</th><th>Rôle</th><th className="num">Disponible</th><th className="w-40">Score</th><th /></tr></thead>
              <tbody>{matches.map((m) => (
                <tr key={m.resource.id}>
                  <td className="font-medium">{m.resource.lastName} {m.resource.firstName}<span className="block text-xs text-slate-500">{m.resource.skills.map((k) => `${k.name} ${k.level}/5`).join(" · ") || "—"}</span></td>
                  <td>{m.resource.roleName ?? "—"}</td>
                  <td className={`num ${m.availability.free < req.r.hours ? "text-rose-700" : "text-emerald-700"}`}>{m.availability.free} h / {m.availability.capacity} h</td>
                  <td><Progress value={m.score} /><span className="text-xs text-slate-500">{m.score} / 100</span></td>
                  <td className="num">{req.r.status === "open" && <ActionButton action={projetsAction} fields={{ op: "request.book", requestId: req.r.id, employeeId: m.resource.id }} className="btn-primary text-xs">Réserver</ActionButton>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
