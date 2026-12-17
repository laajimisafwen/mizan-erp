import Link from "next/link";
import { LayoutGrid, LogOut, RefreshCw, Bell } from "lucide-react";
import { Logo } from "./logo";

export function HubShell({ orgName, userName, logout, children }: { orgName: string; userName: string; logout: () => Promise<void>; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/apps"><Logo /></Link>
          <nav className="flex items-center gap-1 text-sm">
            <Link href="/apps" className="btn-ghost"><LayoutGrid size={16} /> Applications</Link>
            <Link href="/synchronisation" className="btn-ghost"><RefreshCw size={16} /> Synchronisation</Link>
            <Link href="/alertes" className="btn-ghost"><Bell size={16} /> Alertes</Link>
            <form action={logout}><button className="btn-ghost text-rose-700"><LogOut size={16} /> Déconnexion</button></form>
          </nav>
        </div>
        <div className="mx-auto max-w-7xl px-4 pb-2 text-xs text-slate-500 sm:px-6">{orgName} · {userName}</div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
