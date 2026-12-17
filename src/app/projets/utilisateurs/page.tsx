import { UsersView } from "@/components/account";
import { pageCtx } from "@/lib/page";
export default async function Page() { const { s, db } = await pageCtx(); return <UsersView db={db} s={s} app="projets" />; }
