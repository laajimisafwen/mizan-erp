/**
 * Gestion des ressources (Project Operations) : compétences, demandes de ressources,
 * réservations, disponibilité, taux d'occupation et recherche de la meilleure ressource.
 * Les ressources sont les salariés de l'application Paie & RH (synchronisation).
 */
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import type { DB } from "@/db";
import { bookings, employeeSkills, employees, projects, resourceRequests, roles, skills } from "@/db/schema";
import { round2 } from "@/lib/money";
import { AppError, addDays, assertCan, notFound, type Ctx } from "./core";
import { addMember, getProjectRow } from "./projects";

/** Jours ouvrés (lundi → vendredi) entre deux dates incluses. */
export function workingDaysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  let d = start;
  while (d <= end) {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

/** Lundi de la semaine d'une date. */
export function weekStartOf(iso: string): string {
  const wd = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, wd === 0 ? -6 : 1 - wd);
}

/* ───────────── Compétences ───────────── */

export async function listSkills(db: DB, ctx: Ctx) {
  return db.select().from(skills).where(eq(skills.orgId, ctx.orgId)).orderBy(asc(skills.name));
}

export async function createSkill(db: DB, ctx: Ctx, input: { name: string; category?: string | null }) {
  assertCan(ctx, "projects");
  if (!input.name?.trim()) throw new AppError("Nom de compétence obligatoire");
  const [s] = await db.insert(skills).values({ orgId: ctx.orgId, name: input.name.trim(), category: input.category ?? null }).returning();
  return s;
}

export async function setEmployeeSkill(db: DB, ctx: Ctx, employeeId: string, skillId: string, level: number) {
  assertCan(ctx, "projects");
  if (level < 1 || level > 5) throw new AppError("Le niveau doit être compris entre 1 et 5");
  const [e] = await db.select().from(employees).where(and(eq(employees.id, employeeId), eq(employees.orgId, ctx.orgId)));
  if (!e) throw notFound("Ressource");
  await db.insert(employeeSkills).values({ employeeId, skillId, level }).onConflictDoUpdate({ target: [employeeSkills.employeeId, employeeSkills.skillId], set: { level } });
}

export async function setEmployeeRole(db: DB, ctx: Ctx, employeeId: string, roleId: string | null, capacityHours?: number) {
  assertCan(ctx, "projects");
  const set: Partial<typeof employees.$inferInsert> = { roleId };
  if (capacityHours !== undefined) {
    if (!(capacityHours > 0 && capacityHours <= 12)) throw new AppError("Capacité journalière invalide");
    set.capacityHours = capacityHours;
  }
  await db.update(employees).set(set).where(and(eq(employees.id, employeeId), eq(employees.orgId, ctx.orgId)));
}

/** Ressources = salariés actifs avec rôle, compétences et capacité. */
export async function listResources(db: DB, ctx: Ctx) {
  const emps = await db
    .select({ e: employees, roleName: roles.name })
    .from(employees)
    .leftJoin(roles, eq(roles.id, employees.roleId))
    .where(and(eq(employees.orgId, ctx.orgId), eq(employees.active, true)))
    .orderBy(asc(employees.lastName));
  const sk = emps.length
    ? await db
        .select({ es: employeeSkills, name: skills.name })
        .from(employeeSkills)
        .innerJoin(skills, eq(skills.id, employeeSkills.skillId))
        .where(inArray(employeeSkills.employeeId, emps.map((x) => x.e.id)))
    : [];
  return emps.map(({ e, roleName }) => ({ ...e, roleName, skills: sk.filter((s) => s.es.employeeId === e.id).map((s) => ({ id: s.es.skillId, name: s.name, level: s.es.level })) }));
}

/* ───────────── Demandes de ressources & réservations ───────────── */

export async function createResourceRequest(
  db: DB,
  ctx: Ctx,
  input: { projectId: string; roleId?: string | null; skillId?: string | null; hours: number; startDate: string; endDate: string },
) {
  assertCan(ctx, "projects");
  await getProjectRow(db, ctx, input.projectId);
  if (!(input.hours > 0)) throw new AppError("Nombre d'heures invalide");
  if (input.endDate < input.startDate) throw new AppError("Période invalide");
  const [r] = await db.insert(resourceRequests).values({ orgId: ctx.orgId, ...input }).returning();
  return r;
}

export async function listResourceRequests(db: DB, ctx: Ctx, status?: "open" | "fulfilled" | "cancelled") {
  const conds = [eq(resourceRequests.orgId, ctx.orgId)];
  if (status) conds.push(eq(resourceRequests.status, status));
  return db
    .select({ r: resourceRequests, roleName: roles.name, projectCode: projects.code, projectName: projects.name, skillName: skills.name })
    .from(resourceRequests)
    .innerJoin(projects, eq(projects.id, resourceRequests.projectId))
    .leftJoin(roles, eq(roles.id, resourceRequests.roleId))
    .leftJoin(skills, eq(skills.id, resourceRequests.skillId))
    .where(and(...conds))
    .orderBy(asc(resourceRequests.startDate));
}

/** Heures réservées par jour pour une ressource sur une période. */
async function bookedHoursByDay(db: DB, ctx: Ctx, employeeId: string, start: string, end: string) {
  const bs = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.orgId, ctx.orgId), eq(bookings.employeeId, employeeId), lte(bookings.startDate, end), gte(bookings.endDate, start)));
  const map = new Map<string, number>();
  for (const b of bs) {
    for (const d of workingDaysBetween(b.startDate > start ? b.startDate : start, b.endDate < end ? b.endDate : end)) {
      map.set(d, round2((map.get(d) ?? 0) + b.hoursPerDay));
    }
  }
  return map;
}

/** Disponibilité (heures libres) d'une ressource sur une période. */
export async function availability(db: DB, ctx: Ctx, employeeId: string, start: string, end: string) {
  const [e] = await db.select().from(employees).where(and(eq(employees.id, employeeId), eq(employees.orgId, ctx.orgId)));
  if (!e) throw notFound("Ressource");
  const days = workingDaysBetween(start, end);
  const booked = await bookedHoursByDay(db, ctx, employeeId, start, end);
  const capacity = round2(days.length * e.capacityHours);
  const used = round2(days.reduce((a, d) => a + (booked.get(d) ?? 0), 0));
  return { capacity, booked: used, free: round2(Math.max(0, capacity - used)), days: days.length };
}

/**
 * Recherche de ressources pour une demande : score = adéquation du rôle (50) + compétence (jusqu'à 30)
 * + disponibilité (jusqu'à 20). Les ressources sans disponibilité sont classées en dernier.
 */
export async function matchResources(db: DB, ctx: Ctx, requestId: string) {
  const [req] = await db.select().from(resourceRequests).where(and(eq(resourceRequests.id, requestId), eq(resourceRequests.orgId, ctx.orgId)));
  if (!req) throw notFound("Demande de ressource");
  const res = await listResources(db, ctx);
  const out = [];
  for (const r of res) {
    const av = await availability(db, ctx, r.id, req.startDate, req.endDate);
    const roleScore = req.roleId ? (r.roleId === req.roleId ? 50 : 0) : 25;
    const sk = req.skillId ? r.skills.find((s) => s.id === req.skillId) : null;
    const skillScore = req.skillId ? (sk ? sk.level * 6 : 0) : 15;
    const availScore = av.capacity > 0 ? Math.min(20, (av.free / Math.max(1, req.hours)) * 20) : 0;
    out.push({ resource: r, availability: av, score: Math.round(roleScore + skillScore + availScore) });
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * Réserve une ressource sur une demande : crée la réservation (heures réparties sur les jours ouvrés),
 * l'affecte à l'équipe du projet et clôt la demande.
 */
export async function bookResource(db: DB, ctx: Ctx, requestId: string, employeeId: string) {
  assertCan(ctx, "projects");
  const [req] = await db.select().from(resourceRequests).where(and(eq(resourceRequests.id, requestId), eq(resourceRequests.orgId, ctx.orgId)));
  if (!req) throw notFound("Demande de ressource");
  if (req.status !== "open") throw new AppError("Cette demande n'est plus ouverte");
  const days = workingDaysBetween(req.startDate, req.endDate);
  if (!days.length) throw new AppError("La période ne contient aucun jour ouvré");
  const hoursPerDay = round2(req.hours / days.length);
  const av = await availability(db, ctx, employeeId, req.startDate, req.endDate);
  if (av.free + 0.001 < req.hours) throw new AppError(`Ressource insuffisamment disponible (${av.free} h libres pour ${req.hours} h demandées)`);
  const [b] = await db
    .insert(bookings)
    .values({ orgId: ctx.orgId, projectId: req.projectId, employeeId, requestId, startDate: req.startDate, endDate: req.endDate, hoursPerDay, status: "hard" })
    .returning();
  await addMember(db, ctx, req.projectId, { employeeId, roleId: req.roleId });
  await db.update(resourceRequests).set({ status: "fulfilled" }).where(eq(resourceRequests.id, requestId));
  return b;
}

export async function createBooking(
  db: DB,
  ctx: Ctx,
  input: { projectId: string; employeeId: string; startDate: string; endDate: string; hoursPerDay: number; status?: "soft" | "hard" },
) {
  assertCan(ctx, "projects");
  await getProjectRow(db, ctx, input.projectId);
  if (input.endDate < input.startDate) throw new AppError("Période invalide");
  if (!(input.hoursPerDay > 0 && input.hoursPerDay <= 12)) throw new AppError("Heures par jour invalides");
  const [b] = await db.insert(bookings).values({ orgId: ctx.orgId, ...input, status: input.status ?? "hard" }).returning();
  await addMember(db, ctx, input.projectId, { employeeId: input.employeeId });
  return b;
}

/** Tableau d'occupation : % réservé par ressource et par semaine. */
export async function utilizationBoard(db: DB, ctx: Ctx, from: string, weeks = 8) {
  const start = weekStartOf(from);
  const res = await listResources(db, ctx);
  const weekStarts = Array.from({ length: weeks }, (_, i) => addDays(start, i * 7));
  const end = addDays(weekStarts[weeks - 1], 6);
  const rows = [];
  for (const r of res) {
    const booked = await bookedHoursByDay(db, ctx, r.id, start, end);
    const cells = weekStarts.map((ws) => {
      const days = workingDaysBetween(ws, addDays(ws, 6));
      const cap = days.length * r.capacityHours;
      const used = days.reduce((a, d) => a + (booked.get(d) ?? 0), 0);
      return { weekStart: ws, hours: round2(used), pct: cap > 0 ? Math.round((used / cap) * 100) : 0 };
    });
    rows.push({ resource: r, cells });
  }
  return { weekStarts, rows };
}
