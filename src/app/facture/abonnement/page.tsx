import { SubscriptionView } from "@/components/account";
import { pageCtx } from "@/lib/page";
export default async function Page() { const { s, db } = await pageCtx(); return <SubscriptionView db={db} s={s} app="facture" />; }
