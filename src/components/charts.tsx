"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const fmt = (v: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(v);

export function RevenueChart({ data }: { data: { label: string; revenue: number; cash: number; payroll: number }[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmt} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} width={60} />
          <Tooltip formatter={(v) => `${fmt(Number(v))} TND`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar isAnimationActive={false} dataKey="revenue" name="CA HT" fill="#2f998a" radius={[4, 4, 0, 0]} />
          {data.some((d) => d.payroll) && <Bar isAnimationActive={false} dataKey="payroll" name="Coût salarial" fill="#f5b544" radius={[4, 4, 0, 0]} />}
          <Line isAnimationActive={false} dataKey="cash" name="Encaissements" stroke="#1d4f4a" strokeWidth={2} dot={false} type="monotone" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BudgetChart({ data }: { data: { label: string; planned: number; actual: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmt} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} width={60} />
          <Tooltip formatter={(v) => `${fmt(Number(v))} TND`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar isAnimationActive={false} dataKey="planned" name="Budget" fill="#aee4d9" radius={[4, 4, 0, 0]} />
          <Bar isAnimationActive={false} dataKey="actual" name="Réel" fill="#227b70" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PayrollChart({ data }: { data: { label: string; gross: number; net: number; cost: number }[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmt} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} width={60} />
          <Tooltip formatter={(v) => `${fmt(Number(v))} TND`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar isAnimationActive={false} dataKey="gross" name="Brut" fill="#c58aa0" radius={[4, 4, 0, 0]} />
          <Bar isAnimationActive={false} dataKey="net" name="Net" fill="#7a1f3d" radius={[4, 4, 0, 0]} />
          <Line isAnimationActive={false} dataKey="cost" name="Coût employeur" stroke="#334155" strokeWidth={2} dot={false} type="monotone" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PipelineChart({ data }: { data: { label: string; amount: number; weighted: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmt} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} width={60} />
          <Tooltip formatter={(v) => `${fmt(Number(v))} TND`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar isAnimationActive={false} dataKey="amount" name="Montant" fill="#9fd3c7" radius={[4, 4, 0, 0]} />
          <Bar isAnimationActive={false} dataKey="weighted" name="Pondéré" fill="#1f635b" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
