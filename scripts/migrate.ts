/**
 * Applique les migrations SQL (dossier ./drizzle) :
 *  - sur PostgreSQL / Neon si DATABASE_URL est défini,
 *  - sinon sur la base PGlite locale (./.data/pglite).
 */
import "dotenv/config";

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
  if (url && url.startsWith("postgres")) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const client = postgres(url, { max: 1, ssl: url.includes("localhost") ? false : "require" });
    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
    await client.end();
    console.log("✔ Migrations appliquées sur PostgreSQL");
  } else {
    const { getDb } = await import("../src/db");
    await getDb(); // PGlite applique les migrations à l'ouverture
    console.log("✔ Migrations appliquées sur PGlite (./.data/pglite)");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
