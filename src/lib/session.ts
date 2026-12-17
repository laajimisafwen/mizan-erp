import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, users } from "@/db/schema";
import type { Ctx, Role } from "@/server/core";

const COOKIE = "mizan_session";
const MAX_AGE = 60 * 60 * 12; // 12 h

export interface Session extends Ctx {
  name: string;
  email: string;
  orgName: string;
}

let cachedSecret: Uint8Array | null = null;

/**
 * Secret de signature des sessions : AUTH_SECRET si défini, sinon un secret aléatoire
 * généré au premier démarrage et conservé en base (aucune configuration manuelle requise).
 */
async function secret(): Promise<Uint8Array> {
  if (cachedSecret) return cachedSecret;
  const env = process.env.AUTH_SECRET;
  if (env && env.length >= 32) {
    cachedSecret = new TextEncoder().encode(env);
    return cachedSecret;
  }
  const db = await getDb();
  const generated = Buffer.from(crypto.getRandomValues(new Uint8Array(48))).toString("base64url");
  await db.insert(appSettings).values({ key: "auth_secret", value: generated }).onConflictDoNothing();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "auth_secret"));
  cachedSecret = new TextEncoder().encode(row.value);
  return cachedSecret;
}

export async function createSession(s: Session) {
  const token = await new SignJWT({ ...s })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(await secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

/** Session courante — le jeton doit être valide ET l'utilisateur doit toujours exister dans sa société. */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let s: Session;
  try {
    const { payload } = await jwtVerify(token, await secret());
    s = {
      orgId: String(payload.orgId),
      userId: String(payload.userId),
      role: payload.role as Role,
      name: String(payload.name),
      email: String(payload.email),
      orgName: String(payload.orgName),
    };
  } catch {
    return null;
  }
  // Un compte supprimé (ou une démo régénérée) invalide les sessions existantes.
  const db = await getDb();
  const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, s.userId), eq(users.orgId, s.orgId), eq(users.active, true)));
  return u ? s : null;
});

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}
