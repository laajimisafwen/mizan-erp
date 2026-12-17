"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import {
  ArrowLeftRight, Award, BadgeCheck, Bell, BookOpen, BookOpenCheck, Briefcase, Building2, Calculator, CalendarCheck,
  CalendarDays, CalendarRange, Car, CheckCheck, ClipboardList, Clock, FileBadge, FileCheck2, FileDown, FileMinus2, FileOutput,
  FileSignature, FileSpreadsheet, FileStack, FileText, FolderTree, Gauge, HandCoins, HardDriveDownload, IdCard, Landmark,
  LayoutGrid, LayoutTemplate, LineChart, ListOrdered, LogOut, Menu, Newspaper, Package, PackageMinus, PackagePlus, Percent,
  Receipt, RefreshCw, Ruler, Settings2, Sigma, SlidersHorizontal, Sparkles, Tags, Target, TrendingUp, Truck, Users, UsersRound,
  UserSearch, Wallet, Warehouse, X,
} from "lucide-react";
import { APPS, NAV, type AppKey } from "@/lib/nav";

const ICONS: Record<string, React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>> = {
  ArrowLeftRight, Award, BadgeCheck, BookOpen, BookOpenCheck, Briefcase, Building2, Calculator, CalendarCheck, CalendarDays,
  CalendarRange, Car, CheckCheck, ClipboardList, Clock, FileBadge, FileCheck2, FileDown, FileMinus2, FileOutput, FileSignature,
  FileSpreadsheet, FileStack, FileText, FolderTree, Gauge, HandCoins, HardDriveDownload, IdCard, Landmark, LayoutTemplate,
  LineChart, ListOrdered, Newspaper, Package, PackageMinus, PackagePlus, Percent, Receipt, Ruler, Settings2, Sigma,
  SlidersHorizontal, Sparkles, Tags, Target, TrendingUp, Truck, Users, UsersRound, UserSearch, Wallet, Warehouse,
};

export function AppBrand({ app, compact = false }: { app: AppKey; compact?: boolean }) {
  const a = APPS[app];
  const word = { facture: "FACTURE", paie: "PAIE", projets: "PROJETS" }[app];
  return (
    <div className="leading-none">
      <div className={clsx("font-extrabold tracking-tight", compact ? "text-xl" : "text-[26px]")} style={{ color: a.color }}>
        MIZAN <span>{word}</span>
      </div>
      <div className="mt-1 flex items-center gap-1">
        <span className={clsx("italic", compact ? "text-xs" : "text-sm")} style={{ color: a.accent }}>
          {a.tagline}
        </span>
      </div>
    </div>
  );
}

export function AppShell({
  app,
  orgName,
  userName,
  modules,
  alerts,
  logout,
  children,
}: {
  app: AppKey;
  orgName: string;
  userName: string;
  modules: Record<AppKey, boolean>;
  alerts: number;
  logout: () => Promise<void>;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const a = APPS[app];
  const sections = NAV[app];
  // L'élément actif est le lien le plus spécifique correspondant au chemin courant.
  const all = sections.flatMap((s) => s.items.map((i) => i.href));
  const active = all.filter((h) => path === h || path.startsWith(h + "/")).sort((x, y) => y.length - x.length)[0];

  return (
    <div className="min-h-screen bg-white" data-app={app}>
      <header className="no-print sticky top-0 z-40 h-2" style={{ background: a.color }} />
      <div className="no-print sticky top-2 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 lg:pl-[17rem]">
        <button className="rounded p-1.5 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
        <p className="truncate text-sm text-slate-500">
          <span className="font-semibold text-slate-800">{orgName}</span> · {userName}
        </p>
        <div className="relative flex items-center gap-1">
          <Link href="/alertes" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Alertes">
            <Bell size={19} />
            {alerts > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">{alerts}</span>}
          </Link>
          <Link href="/synchronisation" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Synchronisation" title="Synchronisation">
            <RefreshCw size={19} />
          </Link>
          <button onClick={() => setSwitcher(!switcher)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Applications" title="Changer d'application">
            <LayoutGrid size={19} />
          </button>
          {switcher && (
            <div className="absolute right-0 top-11 z-50 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl" onMouseLeave={() => setSwitcher(false)}>
              {(Object.keys(APPS) as AppKey[]).map((k) => (
                <Link
                  key={k}
                  href={modules[k] ? APPS[k].home : "/apps"}
                  className={clsx("flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-slate-50", !modules[k] && "opacity-40")}
                  onClick={() => setSwitcher(false)}
                >
                  <span className="h-8 w-1.5 rounded-full" style={{ background: APPS[k].color }} />
                  <span>
                    <span className="block text-sm font-semibold text-slate-800">{APPS[k].name}</span>
                    <span className="block text-xs text-slate-500">{APPS[k].tagline}</span>
                  </span>
                </Link>
              ))}
              <div className="my-1 border-t border-slate-100" />
              <Link href="/apps" className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-50">Toutes les applications</Link>
              <Link href="/synchronisation" className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-50">Synchronisation entre applications</Link>
              <form action={logout}>
                <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50">
                  <LogOut size={15} /> Déconnexion
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      <aside
        className={clsx(
          "no-print fixed bottom-0 left-0 top-2 z-30 flex w-[17rem] flex-col border-r border-slate-200 bg-[#edf2f9] transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <Link href={a.home} className="block bg-white px-5 py-4" onClick={() => setOpen(false)}>
          <AppBrand app={app} />
        </Link>
        <nav className="flex-1 overflow-y-auto px-3 pb-6 pt-3" aria-label={`Menu ${a.name}`}>
          {sections.map((s) => (
            <div key={s.title} className="mb-3">
              <p className="px-2 pb-1 text-[13px] font-bold text-slate-800">{s.title}</p>
              <ul>
                {s.items.map((it) => {
                  const Icon = ICONS[it.icon] ?? FileText;
                  const isActive = it.href === active;
                  return (
                    <li key={it.href}>
                      <Link
                        href={it.href}
                        onClick={() => setOpen(false)}
                        className={clsx(
                          "flex items-center gap-2.5 rounded-md border-l-[3px] px-3 py-[5px] text-[14px] transition",
                          isActive ? "border-current bg-white/70 font-bold" : "border-transparent text-slate-700 hover:bg-white/60",
                        )}
                        style={isActive ? { color: a.color } : undefined}
                      >
                        <Icon size={16} strokeWidth={1.8} className="shrink-0" />
                        {it.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <form action={logout} className="px-2">
            <button className="flex items-center gap-2.5 px-1 py-1 text-[14px] text-slate-700 hover:text-rose-700">
              <LogOut size={16} strokeWidth={1.8} /> Déconnexion
            </button>
          </form>
        </nav>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}

      <main className="lg:pl-[17rem]">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{children}</div>
        <footer className="no-print border-t border-slate-200 px-8 py-4 text-xs text-slate-500" style={{ background: "#2b2f36", color: "#cbd5e1" }}>
          © {new Date().getFullYear()} {orgName} · {a.name} — Mizan ERP
        </footer>
      </main>
    </div>
  );
}
