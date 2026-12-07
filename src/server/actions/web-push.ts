"use server";

import { and, eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { webPushSubscriptions } from "@/db/schema";
import { requireSuperadmin } from "@/server/admin";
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
