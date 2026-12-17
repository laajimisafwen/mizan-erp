import { fmtDate } from "@/lib/labels";

type Board = { weekStarts: string[]; rows: { resource: { id: string; firstName: string; lastName: string; roleName: string | null }; cells: { weekStart: string; hours: number; pct: number }[] }[] };

function tone(pct: number) {
  if (pct === 0) return "bg-slate-50 text-slate-400";
  if (pct < 50) return "bg-emerald-50 text-emerald-700";
  if (pct <= 100) return "bg-emerald-200 text-emerald-900";
  return "bg-rose-200 text-rose-900";
}

export function Heatmap({ board }: { board: Board }) {
  if (!board.rows.length) return <p className="text-sm text-slate-500">Aucune ressource.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-1 text-xs">
        <thead><tr><th className="text-left font-medium text-slate-500">Ressource</th>{board.weekStarts.map((w) => <th key={w} className="font-medium text-slate-500">sem. {fmtDate(w).slice(0, 5)}</th>)}</tr></thead>
        <tbody>
          {board.rows.map((r) => (
            <tr key={r.resource.id}>
              <td className="whitespace-nowrap pr-2"><span className="font-medium text-slate-700">{r.resource.lastName} {r.resource.firstName}</span><span className="block text-[11px] text-slate-400">{r.resource.roleName ?? "—"}</span></td>
              {r.cells.map((c) => <td key={c.weekStart} title={`${c.hours} h`} className={`rounded px-2 py-2 text-center font-semibold ${tone(c.pct)}`}>{c.pct} %</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-slate-400">Vert : réservé ≤ 100 % de la capacité · Rouge : surréservation</p>
    </div>
  );
}
