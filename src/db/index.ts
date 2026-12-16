import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;
export { schema };

type Global = typeof globalThis & { __mizanDb?: Promise<DB> };
const g = globalThis as Global;

/**
 * Connexion à la base :
 *  - DATABASE_URL défini (Neon / PostgreSQL) → driver postgres.js
 *  - sinon → PGlite (PostgreSQL embarqué en WebAssembly) persistant dans ./.data — zéro installation.
 */
async function connect(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url && url.startsWith("postgres")) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const client = postgres(url, { prepare: false, max: 5, ssl: url.includes("localhost") ? false : "require" });
    return drizzle(client, { schema }) as unknown as DB;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dataDir = url?.startsWith("pglite:") ? url.slice("pglite:".length) : "./.data/pglite";
  if (dataDir !== "memory") {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(dataDir, { recursive: true });
  }
  const client = dataDir === "memory" ? new PGlite() : new PGlite(dataDir);
  const db = drizzle(client, { schema }) as unknown as DB;
  // En local, les migrations sont appliquées automatiquement au démarrage.
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  await migrate(db as never, { migrationsFolder: "./drizzle" });
  return db;
}

export function getDb(): Promise<DB> {
  if (!g.__mizanDb) g.__mizanDb = connect();
  return g.__mizanDb;
}
