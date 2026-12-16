"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import {
  BarChart3,
  Briefcase,
  Calculator,
  Clock,
  FileCheck2,
  FileMinus2,
  FileText,
  Landmark,
  Menu,
  Package,
  Settings,
  Users,
  UserSquare2,
  Wallet,
  X,
} from "lucide-react";
import { Logo } from "./logo";

const NAV = [
  { section: null, items: [{ href: "/dashboard", label: "Tableau de bord", icon: BarChart3 }] },
  {
    section: "Ventes & facturation",
    items: [
      { href: "/ventes/clients", label: "Clients", icon: Users },
      { href: "/ventes/articles", label: "Articles & services", icon: Package },
      { href: "/ventes/devis", label: "Devis", icon: FileText },
      { href: "/ventes/factures", label: "Factures", icon: FileCheck2 },
      { href: "/ventes/avoirs", label: "Avoirs", icon: FileMinus2 },
    ],
  },
  {
    section: "Paie & RH",
    items: [
      { href: "/paie/salaries", label: "Salariés", icon: UserSquare2 },
      { href: "/paie/periodes", label: "Périodes de paie", icon: Wallet },
      { href: "/paie/declarations", label: "Déclarations CNSS / IRPP", icon: Landmark },
      { href: "/paie/simulateur", label: "Simulateur brut ↔ net", icon: Calculator },
    ],
  },
  {
    section: "Projets",
    items: [
      { href: "/projets", label: "Projets", icon: Briefcase },
      { href: "/temps", label: "Temps & approbations", icon: Clock },
    ],
  },
  { section: "Administration", items: [{ href: "/parametres", label: "Paramètres", icon: Settings }] },
];

export function Sidebar({ orgName, userName, roleLabel, logout }: { orgName: string; userName: string; roleLabel: string; logout: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {NAV.map((g, i) => (
        <div key={i}>
          {g.section && <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-brand-200/70">{g.section}</p>}
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = path === it.href || path.startsWith(it.href + "/");
              const Icon = it.icon;
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    onClick={() => setOpen(false)}
                    className={clsx(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition",
                      active ? "bg-white/12 font-medium text-white" : "text-brand-100/80 hover:bg-white/6 hover:text-white",
                    )}
                  >
                    <Icon size={16} strokeWidth={1.8} />
                    {it.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <div className="no-print sticky top-0 z-30 flex items-center justify-between bg-brand-950 px-4 py-3 text-white lg:hidden">
        <Logo light />
        <button aria-label="Menu" onClick={() => setOpen(!open)} className="rounded p-1 hover:bg-white/10">
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      <aside
        className={clsx(
          "no-print fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-brand-950 text-white transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="border-b border-white/10 px-5 py-4">
          <Logo light />
          <p className="mt-2 truncate text-xs text-brand-200/80" title={orgName}>
            {orgName}
          </p>
        </div>
        {nav}
        <div className="border-t border-white/10 px-5 py-3 text-xs">
          <p className="truncate font-medium">{userName}</p>
          <p className="text-brand-200/70">{roleLabel}</p>
          <form action={logout} className="mt-2">
            <button className="text-brand-200 hover:text-white hover:underline">Se déconnecter</button>
          </form>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
