import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import type { DB } from "@/db";
import { registerOrganization } from "@/server/accounts";
import type { Ctx } from "@/server/core";

/** Base PostgreSQL en mémoire (PGlite) avec le schéma migré — une par fichier de test. */
export async function createTestDb(): Promise<DB> {
  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as DB;
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  return db;
}

let counter = 0;
export async function createTenant(db: DB, role: Ctx["role"] = "admin"): Promise<Ctx> {
  counter += 1;
  const { org, user } = await registerOrganization(db, {
    orgName: `Société Test ${counter}`,
    name: "Admin Test",
    email: `admin${counter}-${Date.now()}@test.tn`,
    password: "motdepasse123",
  });
  return { orgId: org.id, userId: user.id, role };
}
