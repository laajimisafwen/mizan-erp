"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { organizations } from "@/db/schema";
import { authenticate, registerOrganization } from "@/server/accounts";
import { createSession, destroySession } from "@/lib/session";
import { isBusinessError, str, type ActionState } from "@/lib/action-utils";

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const db = await getDb();
  const user = await authenticate(db, str(fd, "email"), str(fd, "password"));
  if (!user) return { error: "E-mail ou mot de passe incorrect" };
  const [org] = await db.select().from(organizations).where(eq(organizations.id, user.orgId));
  await createSession({
    orgId: user.orgId,
    userId: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    orgName: org.name,
  });
  redirect("/dashboard");
}

export async function registerAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const db = await getDb();
  try {
    const { org, user } = await registerOrganization(db, {
      orgName: str(fd, "orgName"),
      name: str(fd, "name"),
      email: str(fd, "email"),
      password: str(fd, "password"),
      taxId: str(fd, "taxId") || undefined,
      city: str(fd, "city") || undefined,
    });
    await createSession({
      orgId: org.id,
      userId: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      orgName: org.name,
    });
  } catch (e) {
    if (isBusinessError(e)) return { error: e.message };
    throw e;
  }
  redirect("/dashboard");
}

export async function demoLoginAction(): Promise<ActionState> {
  const fd = new FormData();
  fd.set("email", "demo@mizan.tn");
  fd.set("password", "Demo2026!");
  const res = await loginAction({}, fd);
  if (res.error) return { error: "Le compte de démonstration n'est pas encore initialisé (npm run db:seed)" };
  return res;
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
