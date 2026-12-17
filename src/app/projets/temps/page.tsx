import Link from "next/link";
import { listProjects, weekTimesheet } from "@/server/projects";
import { listEmployees } from "@/server/payroll";
import { weekStartOf } from "@/server/resources";
import { projectTasks } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { pageCtx } from "@/lib/page";
import { addDays, today } from "@/server/core";
import { fmtDate } from "@/lib/labels";
import { Card, Empty, PageHeader } from "@/components/ui";
import { WeekTimesheet } from "@/components/week-timesheet";

export const metadata = { title: "Feuille de temps" };

export default async function Page({ searchParams }: { searchParams: Promise<{ employee?: string; week?: string }> }) {
  const sp = await searchParams;
  const { s, db } = await pageCtx();
  const emps = await listEmployees(db, s, true);
  const employeeId = sp.employee ?? emps[0]?.id;
  const weekStart = weekStartOf(sp.week ?? today());
  if (!employeeId) return (<><PageHeader title="Feuille de temps" /><Card><Empty>Aucune ressource : créez des salariés dans l&apos;application Paie.</Empty></Card></>);
  const [ts, projs] = await Promise.all([weekTimesheet(db, s, employeeId, weekStart), listProjects(db, s)]);
  const active = projs.filter((p) => ["active", "draft"].includes(p.project.status));
  const tasks = active.length ? await db.select().from(projectTasks).where(inArray(projectTasks.projectId, active.map((p) => p.project.id))) : [];
  const projects = active.map((p) => ({ id: p.project.id, code: p.project.code, name: p.project.name, tasks: tasks.filter((t) => t.projectId === p.project.id).map((t) => ({ id: t.id, wbs: t.wbs, name: t.name })) }));
  const initial = ts.rows.map((r) => ({ projectId: r.projectId, taskId: r.taskId, hours: r.hours, statuses: r.statuses, locked: r.statuses.some((x) => x === "submitted" || x === "approved") }));
  const nav = (w: string) => `/projets/temps?employee=${employeeId}&week=${w}`;
  return (
    <>
      <PageHeader
        title="Feuille de temps hebdomadaire"
        subtitle={`Semaine du ${fmtDate(weekStart)} au ${fmtDate(addDays(weekStart, 6))} — les heures approuvées alimentent les réels projet et, au-delà de l'horaire, les heures sup. de la paie`}
        actions={
          <>
            <form className="flex items-center gap-2"><input type="hidden" name="week" value={weekStart} /><select name="employee" defaultValue={employeeId} className="input w-56" aria-label="Ressource">{emps.map((e) => <option key={e.id} value={e.id}>{e.lastName} {e.firstName}</option>)}</select><button className="btn-secondary">Changer</button></form>
            <Link href={nav(addDays(weekStart, -7))} className="btn-secondary">← Semaine préc.</Link>
            <Link href={nav(weekStartOf(today()))} className="btn-secondary">Cette semaine</Link>
            <Link href={nav(addDays(weekStart, 7))} className="btn-secondary">Semaine suiv. →</Link>
          </>
        }
      />
      <Card padded={false}><WeekTimesheet key={`${employeeId}-${weekStart}`} employeeId={employeeId} weekStart={weekStart} days={ts.days} projects={projects} initial={initial} /></Card>
    </>
  );
}
