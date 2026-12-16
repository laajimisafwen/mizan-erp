import { sql } from "drizzle-orm";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return Response.json({ status: "ok", db: "up", time: new Date().toISOString() });
  } catch (e) {
    return Response.json({ status: "error", db: "down", message: (e as Error).message }, { status: 503 });
  }
}
