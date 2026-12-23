"use server";

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { canChoose, readChoice, type UiChoice } from "@/lib/ui-version";
import { getSessionUser } from "@/server/auth/session";
import { setUiCookie } from "@/server/ui-version";

type Result = { ok: true } | { ok: false; error: string };

async function patch(change: UiChoice): Promise<Result> {
  const s = await getSessionUser();
  if (!s) return { ok: false, error: "Session expirée : reconnectez-vous." };
  if (s.impersonatedById) return { ok: false, error: "Lecture seule pendant la supervision." };
  if (!canChoose({ createdAt: s.user.createdAt, launch: process.env.SKYDEV_V2_LAUNCH, now: new Date() })) return { ok: false, error: "L'ancienne version n'est plus disponible." };
  const next = JSON.stringify({ ui: { ...readChoice(s.user.nudges), ...change } });
  await db.update(users).set({ nudges: sql`${users.nudges} || ${next}::jsonb` }).where(eq(users.id, s.user.id));
  if (change.v) await setUiCookie(change.v);
  return { ok: true };
}

/** Changer de version, dans un sens ou dans l'autre. L'écran se recharge ensuite sur l'accueil. */
export async function switchVersion(to: "v1" | "v2"): Promise<Result> {
  if (to !== "v1" && to !== "v2") return { ok: false, error: "Version inconnue." };
  return patch({ v: to, asked: new Date().toISOString() });
}
/** « Garder l'ancienne pour l'instant » : le message ne revient plus, il reste un bouton. */
export async function keepOldVersion(): Promise<Result> { return patch({ v: "v1", asked: new Date().toISOString() }); }
export async function closeWelcome(): Promise<Result> { return patch({ seen: new Date().toISOString() }); }
