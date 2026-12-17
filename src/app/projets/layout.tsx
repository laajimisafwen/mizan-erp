import { AppLayout } from "@/lib/app-layout";

export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AppLayout app="projets">{children}</AppLayout>;
}
