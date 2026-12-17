import { MONTHS_FR } from "@/lib/labels";

/** Sélecteur de période de paie (formulaire GET). */
export function RunPicker({ runs, current, extra }: { runs: { id: string; year: number; month: number }[]; current?: string; extra?: Record<string, string> }) {
  return (
    <form className="flex items-center gap-2">
      {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <select name="run" defaultValue={current} className="input w-48" aria-label="Période de paie">
        {runs.map((r) => <option key={r.id} value={r.id}>{MONTHS_FR[r.month - 1]} {r.year}</option>)}
      </select>
      <button className="btn-secondary">Afficher</button>
    </form>
  );
}
