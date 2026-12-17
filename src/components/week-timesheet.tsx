"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ActionForm, SubmitButton } from "./action-form";
import { projetsAction } from "@/app/actions/projets";

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

interface Row { projectId: string; taskId: string | null; hours: number[]; locked?: boolean; statuses?: string[] }

export function WeekTimesheet({
  employeeId,
  weekStart,
  days,
  projects,
  initial,
}: {
  employeeId: string;
  weekStart: string;
  days: string[];
  projects: { id: string; code: string; name: string; tasks: { id: string; wbs: string; name: string }[] }[];
  initial: Row[];
}) {
  const [rows, setRows] = useState<Row[]>(initial.length ? initial : [{ projectId: "", taskId: null, hours: [0, 0, 0, 0, 0, 0, 0] }]);
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const colTotal = (d: number) => rows.reduce((a, r) => a + (r.hours[d] || 0), 0);
  const total = rows.reduce((a, r) => a + r.hours.reduce((x, y) => x + (y || 0), 0), 0);
  const payload = JSON.stringify({ employeeId, weekStart, rows: rows.filter((r) => !r.locked && r.projectId) });
  return (
    <ActionForm action={projetsAction} hidden={{ op: "time.week", payload }} testId="week-timesheet">
      <div className="overflow-x-auto">
        <table className="data-table min-w-[900px]">
          <thead>
            <tr>
              <th>Projet</th><th>Tâche</th>
              {days.map((d, i) => <th key={d} className={`num w-20 ${i >= 5 ? "bg-slate-50" : ""}`}>{DAYS[i]} {d.slice(8, 10)}/{d.slice(5, 7)}</th>)}
              <th className="num w-20">Total</th><th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const proj = projects.find((p) => p.id === r.projectId);
              return (
                <tr key={i} className={r.locked ? "bg-slate-50" : ""}>
                  <td>
                    <select className="input" value={r.projectId} disabled={r.locked} onChange={(e) => set(i, { projectId: e.target.value, taskId: null })} aria-label="Projet">
                      <option value="">— Projet —</option>
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                    </select>
                    {r.locked && <span className="text-[11px] text-slate-500">soumis / approuvé ({r.statuses?.join(", ")})</span>}
                  </td>
                  <td>
                    <select className="input" value={r.taskId ?? ""} disabled={r.locked} onChange={(e) => set(i, { taskId: e.target.value || null })} aria-label="Tâche">
                      <option value="">—</option>
                      {proj?.tasks.map((t) => <option key={t.id} value={t.id}>{t.wbs} {t.name}</option>)}
                    </select>
                  </td>
                  {r.hours.map((h, d) => (
                    <td key={d} className={d >= 5 ? "bg-slate-50" : ""}>
                      <input className="input px-1 text-right" type="number" min={0} max={24} step={0.25} value={h || ""} disabled={r.locked} onChange={(e) => set(i, { hours: r.hours.map((x, k) => (k === d ? Number(e.target.value) : x)) })} aria-label={`Heures ${DAYS[d]}`} />
                    </td>
                  ))}
                  <td className="num font-semibold">{r.hours.reduce((a, b) => a + (b || 0), 0)}</td>
                  <td>{!r.locked && <button type="button" className="btn-ghost p-1.5" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Supprimer"><Trash2 size={15} /></button>}</td>
                </tr>
              );
            })}
            <tr className="bg-slate-50 font-semibold">
              <td colSpan={2}>Total</td>
              {days.map((d, i) => <td key={d} className={`num ${colTotal(i) > 10 ? "text-rose-700" : ""}`}>{colTotal(i)}</td>)}
              <td className="num">{total}</td><td />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-3">
        <button type="button" className="btn-secondary" onClick={() => setRows((rs) => [...rs, { projectId: "", taskId: null, hours: [0, 0, 0, 0, 0, 0, 0] }])}><Plus size={15} /> Ligne</button>
        <span className="flex-1" />
        <SubmitButton className="btn-secondary">Enregistrer le brouillon</SubmitButton>
        <SubmitButton name="submit" value="true">Enregistrer et soumettre</SubmitButton>
      </div>
    </ActionForm>
  );
}
