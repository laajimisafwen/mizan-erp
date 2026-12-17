import Link from "next/link";
import { utilizationBoard, weekStartOf } from "@/server/resources";
import { listProjects } from "@/server/projects";
import { listEmployees } from "@/server/payroll";
import { pageCtx } from "@/lib/page";
import { addDays, today } from "@/server/core";
import { Card, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Heatmap } from "@/components/heatmap";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Planning & occupation" };

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const from = weekStartOf((await searchParams).from ?? today());
  const { s, db } = await pageCtx();
  const [board, projs, emps] = await Promise.all([utilizationBoard(db, s, from, 10), listProjects(db, s), listEmployees(db, s, true)]);
  return (
    <>
      <PageHeader title="Planning & occupation" subtitle="Taux de réservation par ressource et par semaine (capacité × jours ouvrés)" actions={<><Link href={`/projets/ressources/planning?from=${addDays(from, -28)}`} className="btn-secondary">← 4 semaines</Link><Link href="/projets/ressources/planning" className="btn-secondary">Aujourd&apos;hui</Link><Link href={`/projets/ressources/planning?from=${addDays(from, 28)}`} className="btn-secondary">4 semaines →</Link></>} />
      <div className="grid gap-6 xl:grid-cols-4">
        <Card className="xl:col-span-3"><Heatmap board={board} /></Card>
        <Card title="Réservation directe">
          <ActionForm action={projetsAction} hidden={{ op: "booking.create" }} resetOnSuccess className="space-y-3">
            <Field label="Projet *"><select name="projectId" required className="input">{projs.filter((p) => ["active", "draft"].includes(p.project.status)).map((p) => <option key={p.project.id} value={p.project.id}>{p.project.code} · {p.project.name}</option>)}</select></Field>
            <Field label="Ressource *"><select name="employeeId" required className="input">{emps.map((e) => <option key={e.id} value={e.id}>{e.lastName} {e.firstName}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Du"><input name="startDate" type="date" required className="input" defaultValue={from} /></Field>
              <Field label="Au"><input name="endDate" type="date" required className="input" defaultValue={addDays(from, 4)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Heures / jour"><input name="hoursPerDay" type="number" step="0.5" min="0.5" max="12" defaultValue={8} className="input" /></Field>
              <Field label="Type"><select name="status" className="input"><option value="hard">Ferme</option><option value="soft">Provisoire</option></select></Field>
            </div>
            <SubmitButton>Réserver</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
