"use server";

import { redirect } from "next/navigation";
import { createUser, setModule } from "@/server/accounts";
import { runFullSync, SYNC_LINKS, updateSyncSettings } from "@/server/sync";
import type { Role } from "@/server/core";
import { boolF, dispatch, str, type ActionState, type OpHandler } from "@/lib/action-utils";

const ops: Record<string, OpHandler> = {
  "sync.save": async (db, s, fd) => {
    const settings = Object.fromEntries(SYNC_LINKS.map((l) => [l.key, boolF(fd, l.key)]));
    await updateSyncSettings(db, s, settings);
    return "Liens de synchronisation enregistrés";
  },
  "sync.run": async (db, s) => {
    const r = await runFullSync(db, s);
    return `Synchronisation terminée : ${r.rates} coût(s) horaire(s), ${r.adjustments} ajustement(s) de coût projet`;
  },
  "module.toggle": async (db, s, fd) => {
    await setModule(db, s, str(fd, "module") as "facture", boolF(fd, "enabled"));
    return "Application mise à jour";
  },
  "user.create": async (db, s, fd) => {
    await createUser(db, s, { name: str(fd, "name"), email: str(fd, "email"), password: str(fd, "password"), role: (str(fd, "role") || "employee") as Role });
    return "Utilisateur créé";
  },
};

export async function hubAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const res = await dispatch(ops, fd);
  if (!res.error && res.redirectTo) redirect(res.redirectTo);
  return res;
}
