"use client";

import { useMemo, useState } from "react";
import { computePayslip, defaultPayrollParams, grossFromNet } from "@/lib/tax/payroll";
import { formatTND } from "@/lib/money";

export function PayrollSimulator() {
  const [mode, setMode] = useState<"gross" | "net">("gross");
  const [amount, setAmount] = useState(2000);
  const [year, setYear] = useState(new Date().getFullYear());
  const [head, setHead] = useState(true);
  const [children, setChildren] = useState(2);
  const [weekly, setWeekly] = useState(48);

  const r = useMemo(() => {
    const params = defaultPayrollParams(year);
    const family = { headOfFamily: head, children, studentChildren: 0, disabledChildren: 0, dependentParents: 0 };
    const base = mode === "gross" ? amount : grossFromNet(amount, family, params);
    return { ...computePayslip({ baseSalary: base, weeklyHours: weekly, family }, params), params };
  }, [mode, amount, year, head, children, weekly]);

  const rows: [string, number, string?][] = [
    ["Salaire brut", r.grossSalary],
    [`CNSS salariale (${r.params.cnssEmployeeRate} %)`, -r.cnssEmployee],
    ["IRPP mensuel", -r.irppMonthly],
    [`CSS (${r.params.cssRate} %)`, -r.cssMonthly],
    ["Salaire net", r.netSalary, "strong"],
    [`CNSS patronale (${r.params.cnssEmployerRate} %)`, r.cnssEmployer],
    ["Accident du travail + TFP + FOPROLOS", r.workAccident + r.tfp + r.foprolos],
    ["Coût total employeur", r.employerCost, "strong"],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="card space-y-4 p-5">
        <div className="flex gap-2">
          <button className={mode === "gross" ? "btn-primary" : "btn-secondary"} onClick={() => setMode("gross")}>Brut → Net</button>
          <button className={mode === "net" ? "btn-primary" : "btn-secondary"} onClick={() => setMode("net")}>Net → Brut</button>
        </div>
        <label className="block">
          <span className="label">{mode === "gross" ? "Salaire brut mensuel (TND)" : "Salaire net souhaité (TND)"}</span>
          <input type="number" min={0} step="10" className="input text-lg" value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Montant" />
        </label>
        <div className="grid grid-cols-3 gap-3">
          <label><span className="label">Année fiscale</span>
            <select className="input" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {[2025, 2026, 2027].map((y) => <option key={y}>{y}</option>)}
            </select>
          </label>
          <label><span className="label">Enfants à charge</span>
            <input type="number" min={0} max={10} className="input" value={children} onChange={(e) => setChildren(Number(e.target.value))} />
          </label>
          <label><span className="label">Régime</span>
            <select className="input" value={weekly} onChange={(e) => setWeekly(Number(e.target.value))}>
              <option value={48}>48 h</option><option value={40}>40 h</option>
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={head} onChange={(e) => setHead(e.target.checked)} /> Chef de famille</label>
        <p className="text-xs text-slate-500">
          Barème IRPP LF 2025 (8 tranches), frais professionnels 10 % plafonnés à 2 000 TND, CSS {r.params.cssRate} % en {year}.
        </p>
      </div>
      <div className="card p-5" data-testid="simulator-result">
        <dl className="space-y-2 text-sm">
          {rows.map(([k, v, strong]) => (
            <div key={k} className={`flex justify-between ${strong ? "border-t border-slate-200 pt-2 text-base font-semibold" : ""}`}>
              <dt className="text-slate-600">{k}</dt>
              <dd className="tabular-nums">{formatTND(v)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-slate-500">Revenu net imposable annuel : {formatTND(r.annualTaxableIncome)} — IRPP annuel : {formatTND(r.irppAnnual)}</p>
      </div>
    </div>
  );
}
