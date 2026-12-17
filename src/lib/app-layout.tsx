import "server-only";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { logoutAction } from "@/app/actions/auth";
import { getOrganization, modulesOf } from "@/server/accounts";
import type { AppKey } from "./nav";
import { pageCtx } from "./page";

export async function AppLayout({ app, children }: { app: AppKey; children: React.ReactNode }) {
  const { s, db } = await pageCtx();
  const org = await getOrganization(db, s);
  const modules = modulesOf(org);
  if (!modules[app]) redirect(`/apps?inactive=${app}`);
  return (
    <AppShell app={app} orgName={org.name} userName={s.name} modules={modules as Record<AppKey, boolean>} alerts={0} logout={logoutAction}>
      {children}
    </AppShell>
  );
}
