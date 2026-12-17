import { RubricsView } from "@/components/rubrics-view";
import { pageCtx } from "@/lib/page";
export const metadata = { title: "Primes" };
export default async function Page() { const { s, db } = await pageCtx(); return <RubricsView db={db} s={s} mode="primes" />; }
