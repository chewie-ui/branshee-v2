"use server";

import { and, eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { webPushSubscriptions } from "@/db/schema";
import { requireSuperadmin } from "@/server/admin";
import { getSessionUser } from "@/server/auth/session";
import { tr } from "@/lib/i18n/app";
import { allowedPushEndpoint, sendWebPush, webPushReady } from "@/server/web-push";

type Result = { ok: boolean; error?: string };
const schema = z.object({ endpoint: z.string().url().max(1000), p256dh: z.string().min(40).max(200), auth: z.string().min(10).max(100) });

/** Active les notifications de l'admin sur cet appareil, puis envoie une notification d'essai. */
export async function saveAdminPush(input: z.input<typeof schema>): Promise<Result> {
  const admin = await requireSuperadmin();
  if (!webPushReady()) return { ok: false, error: "Les notifications ne sont pas encore configurées sur le serveur." };
  const v = schema.safeParse(input);
  if (!v.success || !allowedPushEndpoint(v.data.endpoint)) return { ok: false, error: "Ce navigateur n'est pas pris en charge." };
  await db
    .insert(webPushSubscriptions)
    .values({ userId: admin.id, ...v.data })
    .onConflictDoUpdate({ target: webPushSubscriptions.endpoint, set: { userId: admin.id, p256dh: v.data.p256dh, auth: v.data.auth } });
  const r = await sendWebPush([admin.id], { title: "Notifications activées", body: "Vous serez prévenu ici dès qu'un client écrit à l'assistance.", url: "/admin/support", tag: "test" });
  return r.sent ? { ok: true } : { ok: false, error: "Enregistré, mais la notification d'essai n'est pas partie. Réessayez." };
}

export async function removeAdminPush(endpoint: string): Promise<Result> {
  const admin = await requireSuperadmin();
  await db.delete(webPushSubscriptions).where(and(eq(webPushSubscriptions.userId, admin.id), eq(webPushSubscriptions.endpoint, String(endpoint))));
  return { ok: true };
}

/** Espace professionnel : tâches et messages de l'équipe sur cet appareil, avec une notification d'essai. */
export async function saveDevicePush(input: z.input<typeof schema>): Promise<Result> {
  const s = await getSessionUser();
  if (!s) return { ok: false, error: "Session expirée : reconnectez-vous." };
  if (s.impersonatedById) return { ok: false, error: "Lecture seule pendant la supervision." };
  if (!webPushReady()) return { ok: false, error: "Les notifications ne sont pas encore configurées sur le serveur." };
  const v = schema.safeParse(input);
  if (!v.success || !allowedPushEndpoint(v.data.endpoint)) return { ok: false, error: "Ce navigateur n'est pas pris en charge." };
  await db
    .insert(webPushSubscriptions)
    .values({ userId: s.user.id, ...v.data })
    .onConflictDoUpdate({ target: webPushSubscriptions.endpoint, set: { userId: s.user.id, p256dh: v.data.p256dh, auth: v.data.auth } });
  const l = s.user.locale === "en" ? "en" : "fr";
  const r = await sendWebPush([s.user.id], { title: tr("Notifications activées", l), body: tr("Vos messages, vos rendez-vous et vos tâches arriveront ici.", l), url: "/app", tag: "test" });
  return r.sent ? { ok: true } : { ok: false, error: "Enregistré, mais la notification d'essai n'est pas partie. Réessayez." };
}

export async function removeDevicePush(endpoint: string): Promise<Result> {
  const s = await getSessionUser();
  if (!s || s.impersonatedById) return { ok: false };
  await db.delete(webPushSubscriptions).where(and(eq(webPushSubscriptions.userId, s.user.id), eq(webPushSubscriptions.endpoint, String(endpoint))));
  return { ok: true };
}
