import "server-only";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { AppError } from "@/server/core";
import { requireSession } from "./session";

export async function pageCtx() {
  const s = await requireSession();
  const db = await getDb();
  return { s, db };
}

/** Transforme une erreur « introuvable » en page 404. */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
}

export function currentYear() {
  return new Date().getFullYear();
}
