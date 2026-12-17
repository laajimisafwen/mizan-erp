export function QuarterPicker({ year, quarter }: { year: number; quarter: number }) {
  return (
    <form className="flex items-center gap-2">
      <input name="year" type="number" defaultValue={year} className="input w-24" aria-label="Année" />
      <select name="q" defaultValue={quarter} className="input w-40" aria-label="Trimestre">
        {[1, 2, 3, 4].map((q) => <option key={q} value={q}>{q}{q === 1 ? "er" : "e"} trimestre</option>)}
      </select>
      <button className="btn-secondary">Afficher</button>
    </form>
  );
}
export function currentQuarter() {
  return Math.floor(new Date().getMonth() / 3) + 1;
}
