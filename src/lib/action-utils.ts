import "server-only";
import { revalidatePath } from "next/cache";
import { getDb, type DB } from "@/db";
import { AppError } from "@/server/core";
import { InvoiceValidationError } from "@/lib/tax/invoice";
import { PayrollValidationError } from "@/lib/tax/payroll";
import { requireSession, type Session } from "./session";

export interface ActionState {
  error?: string;
  success?: string;
  /** Incrémenté à chaque succès pour réinitialiser les formulaires côté client. */
  nonce?: number;
}

export function isBusinessError(e: unknown): e is Error {
  return e instanceof AppError || e instanceof InvoiceValidationError || e instanceof PayrollValidationError;
}

/**
 * Exécute une mutation métier : session + base + gestion des erreurs fonctionnelles.
 * Les erreurs techniques (et les redirections Next.js) sont propagées.
 */
export async function mutate(
  fn: (db: DB, s: Session) => Promise<string | void>,
  successMessage = "Enregistré",
): Promise<ActionState> {
  const s = await requireSession();
  const db = await getDb();
  try {
    const msg = await fn(db, s);
    revalidatePath("/", "layout");
    return { success: msg || successMessage, nonce: Date.now() };
  } catch (e) {
    if (isBusinessError(e)) return { error: e.message };
    console.error(e);
    return { error: "Une erreur technique est survenue. Réessayez." };
  }
}

export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
export const optStr = (fd: FormData, k: string) => str(fd, k) || null;
export const numF = (fd: FormData, k: string, def = 0) => {
  const v = str(fd, k).replace(",", ".").replace(/\s/g, "");
  if (v === "") return def;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new AppError(`Valeur numérique invalide : ${k}`);
  return n;
};
export const boolF = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return v === "on" || v === "true" || v === "1";
};
export const ids = (fd: FormData, k = "ids") => fd.getAll(k).map(String).filter(Boolean);

export type OpHandler = (db: DB, s: Session, fd: FormData) => Promise<string | { message?: string; redirect: string } | void>;

/**
 * Exécute l'opération « op » d'un formulaire parmi un ensemble de gestionnaires.
 * Un gestionnaire peut demander une redirection après succès.
 */
export async function dispatch(ops: Record<string, OpHandler>, fd: FormData): Promise<ActionState & { redirectTo?: string }> {
  const op = str(fd, "op");
  const handler = ops[op];
  if (!handler) return { error: `Action inconnue : ${op}` };
  let redirectTo: string | undefined;
  const res = await mutate(async (db, s) => {
    const r = await handler(db, s, fd);
    if (r && typeof r === "object") {
      redirectTo = r.redirect;
      return r.message;
    }
    return r ?? undefined;
  });
  return { ...res, redirectTo };
}

export const numList = (fd: FormData, k: string) => fd.getAll(k).map((v) => Number(String(v).replace(",", "."))).filter((n) => Number.isFinite(n));
