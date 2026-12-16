/**
 * Étape de build Vercel : migrations + données de démo (idempotentes).
 * Désactiver la démo : variable d'environnement SEED_DEMO=false.
 */
import "dotenv/config";
import { execSync } from "node:child_process";

execSync("npx tsx scripts/migrate.ts", { stdio: "inherit" });
if (process.env.SEED_DEMO !== "false") {
  execSync("npx tsx scripts/seed.ts", { stdio: "inherit" });
}
