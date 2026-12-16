import { sql } from "drizzle-orm";
import type { DB } from "@/db";
import { auditLog } from "@/db/schema";

export type Role = "admin" | "manager" | "accountant" | "hr" | "employee";

export interface Ctx {
  orgId: string;
  userId: string;
  role: Role;
}

export class AppError extends Error {
  constructor(
    message: string,
    public code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" = "VALIDATION",
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new AppError(`${what} introuvable`, "NOT_FOUND");

/** Contrôle d'accès par rôle (RBAC simple). */
const PERMISSIONS: Record<string, Role[]> = {
  sales: ["admin", "manager", "accountant"],
  payroll: ["admin", "hr", "accountant"],
  projects: ["admin", "manager"],
  time: ["admin", "manager", "employee", "hr", "accountant"],
  approve: ["admin", "manager"],
  settings: ["admin"],
};

export function assertCan(ctx: Ctx, area: keyof typeof PERMISSIONS): void {
  if (!PERMISSIONS[area].includes(ctx.role)) {
    throw new AppError("Vous n'avez pas les droits nécessaires pour cette action", "FORBIDDEN");
  }
}

export function can(role: Role, area: keyof typeof PERMISSIONS): boolean {
  return PERMISSIONS[area].includes(role);
}

/**
 * Numérotation atomique et continue (sans trou) par société et par clé (ex. « invoice-2026 »).
 * Un UPSERT avec incrément garantit l'unicité même en cas d'appels concurrents.
 */
export async function nextSequence(db: DB, orgId: string, key: string): Promise<number> {
  const res = await db.execute(sql`
    insert into number_sequences (org_id, key, last_value) values (${orgId}, ${key}, 1)
    on conflict (org_id, key) do update set last_value = number_sequences.last_value + 1
    returning last_value
  `);
  const rows = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as { last_value: number }[];
  return Number(rows[0].last_value);
}

export function formatNumber(prefix: string, year: number, seq: number, pad = 5): string {
  return `${prefix}-${year}-${String(seq).padStart(pad, "0")}`;
}

export async function audit(
  db: DB,
  ctx: Ctx,
  action: string,
  entity: string,
  entityId?: string | null,
  details?: Record<string, unknown>,
): Promise<void> {
  await db.insert(auditLog).values({
    orgId: ctx.orgId,
    userId: ctx.userId,
    action,
    entity,
    entityId: entityId ?? null,
    details: details ?? null,
  });
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
