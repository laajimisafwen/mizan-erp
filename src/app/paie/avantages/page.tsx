import { RubricsView } from "@/components/rubrics-view";
import { pageCtx } from "@/lib/page";
export const metadata = { title: "Avantages en nature" };
export default async function Page() { const { s, db } = await pageCtx(); return <RubricsView db={db} s={s} mode="avantages" />; }
