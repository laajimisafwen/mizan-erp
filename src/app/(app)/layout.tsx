import { Sidebar } from "@/components/sidebar";
import { requireSession } from "@/lib/session";
import { logoutAction } from "@/app/actions/auth";
import { ROLES } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  return (
    <div className="min-h-screen">
      <Sidebar orgName={s.orgName} userName={s.name} roleLabel={ROLES[s.role] ?? s.role} logout={logoutAction} />
      <main className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
