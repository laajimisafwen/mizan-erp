import { HubShell } from "@/components/hub-shell";
import { logoutAction } from "@/app/actions/auth";
import { pageCtx } from "@/lib/page";

export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { s } = await pageCtx();
  return <HubShell orgName={s.orgName} userName={s.name} logout={logoutAction}>{children}</HubShell>;
}
