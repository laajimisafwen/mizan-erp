import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { organizations, users } from "@/db/schema";
import { AppError, assertCan, audit, type Ctx, type Role } from "./core";

export interface RegisterInput {
  orgName: string;
  name: string;
  email: string;
  password: string;
  taxId?: string;
  city?: string;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function assertPassword(pw: string) {
  if (pw.length < 8) throw new AppError("Le mot de passe doit contenir au moins 8 caractères");
}

/** Inscription : crée la société (tenant) et son administrateur. */
export async function registerOrganization(db: DB, input: RegisterInput) {
  const email = normalizeEmail(input.email);
  if (!input.orgName.trim()) throw new AppError("Le nom de la société est obligatoire");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AppError("Adresse e-mail invalide");
  assertPassword(input.password);

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length) throw new AppError("Un compte existe déjà avec cette adresse e-mail", "CONFLICT");

  const passwordHash = await bcrypt.hash(input.password, 10);
  return db.transaction(async (tx) => {
    const [org] = await tx
      .insert(organizations)
      .values({ name: input.orgName.trim(), taxId: input.taxId, city: input.city, email })
      .returning();
    const [user] = await tx
      .insert(users)
      .values({ orgId: org.id, name: input.name.trim(), email, passwordHash, role: "admin" })
      .returning();
    return { org, user };
  });
}

export async function authenticate(db: DB, email: string, password: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, normalizeEmail(email)), eq(users.active, true)))
    .limit(1);
  if (!user) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  return ok ? user : null;
}

export async function createUser(
  db: DB,
  ctx: Ctx,
  input: { name: string; email: string; password: string; role: Role },
) {
  assertCan(ctx, "settings");
  const email = normalizeEmail(input.email);
  assertPassword(input.password);
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length) throw new AppError("Cette adresse e-mail est déjà utilisée", "CONFLICT");
  const [user] = await db
    .insert(users)
    .values({
      orgId: ctx.orgId,
      name: input.name,
      email,
      role: input.role,
      passwordHash: await bcrypt.hash(input.password, 10),
    })
    .returning({ id: users.id, name: users.name, email: users.email, role: users.role });
  await audit(db, ctx, "create", "user", user.id, { email, role: input.role });
  return user;
}

export async function listUsers(db: DB, ctx: Ctx) {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, active: users.active })
    .from(users)
    .where(eq(users.orgId, ctx.orgId))
    .orderBy(users.name);
}

export async function getOrganization(db: DB, ctx: Ctx) {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, ctx.orgId));
  if (!org) throw new AppError("Société introuvable", "NOT_FOUND");
  return org;
}

export type OrgSettingsInput = Partial<
  Pick<
    typeof organizations.$inferInsert,
    | "name"
    | "legalForm"
    | "taxId"
    | "tradeRegister"
    | "cnssEmployerNumber"
    | "address"
    | "city"
    | "phone"
    | "email"
    | "bankRib"
    | "stampDuty"
    | "fodecRate"
    | "withholdingThreshold"
    | "defaultPaymentTermsDays"
    | "invoicePrefix"
    | "quotePrefix"
    | "creditNotePrefix"
    | "deliveryPrefix"
    | "exitPrefix"
    | "feeNotePrefix"
    | "receiptPrefix"
    | "postalCode"
    | "activity"
    | "subscription"
    | "payrollSettings"
  >
>;

export async function updateOrganization(db: DB, ctx: Ctx, input: OrgSettingsInput) {
  assertCan(ctx, "settings");
  if (input.stampDuty !== undefined && input.stampDuty < 0) throw new AppError("Timbre fiscal invalide");
  const [org] = await db.update(organizations).set(input).where(eq(organizations.id, ctx.orgId)).returning();
  await audit(db, ctx, "update", "organization", org.id);
  return org;
}

/* ───────────── Abonnement & applications ───────────── */

export const DEFAULT_SUBSCRIPTION = { plan: "Gratuit", docQuota: 1000, employeeQuota: 50, projectQuota: 20 };

export function subscriptionOf(org: typeof organizations.$inferSelect) {
  return {
    ...DEFAULT_SUBSCRIPTION,
    startedAt: org.createdAt.toISOString().slice(0, 10),
    ...(org.subscription ?? {}),
  };
}

export function modulesOf(org: typeof organizations.$inferSelect) {
  return { facture: true, paie: true, projets: true, ...(org.modules ?? {}) };
}

/** Active / désactive une application pour la société (offre gratuite, sans paiement). */
export async function setModule(db: DB, ctx: Ctx, module: "facture" | "paie" | "projets", enabled: boolean) {
  assertCan(ctx, "settings");
  const org = await getOrganization(db, ctx);
  const modules = { ...modulesOf(org), [module]: enabled };
  if (!modules.facture && !modules.paie && !modules.projets) throw new AppError("Au moins une application doit rester active");
  await db.update(organizations).set({ modules }).where(eq(organizations.id, ctx.orgId));
  await audit(db, ctx, enabled ? "enable_module" : "disable_module", "organization", ctx.orgId, { module });
  return modules;
}
