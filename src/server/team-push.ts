import "server-only";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { businesses, chatReads, grades, members, users } from "@/db/schema";
import { clientWord } from "@/lib/terminology";
import { tr } from "@/lib/i18n/app";
import { adminOnlyApps, memberOpens } from "@/server/apps";
import type { AppContext } from "@/server/context";
import { sendWebPush } from "@/server/web-push";

/** Métier de santé : un écran verrouillé se lit par-dessus l'épaule, le contenu reste donc dans l'app. */
async function discreet(businessId: string) {
  const [b] = await db.select({ type: businesses.businessType }).from(businesses).where(eq(businesses.id, businessId));
  return clientWord(b?.type) === "patient";
}

/** Notification sur les appareils (ordinateur, téléphone) des personnes qui l'ont activée. Titre et texte dans leur langue. */
export async function pushTo(businessId: string, userIds: string[], n: { title: string; vars?: Record<string, string>; body: string; url: string; tag?: string }) {
  if (!userIds.length) return;
  const hide = await discreet(businessId);
  const rows = await db.select({ id: users.id, locale: users.locale }).from(users).where(inArray(users.id, userIds));
  for (const l of ["fr", "en"] as const) {
    const ids = rows.filter((r) => (r.locale === "en" ? "en" : "fr") === l).map((r) => r.id);
    if (ids.length) await sendWebPush(ids, { title: tr(n.title, l, n.vars), body: hide ? tr("Ouvrez Skydev pour le lire.", l) : n.body, url: `${n.url}${n.url.includes("?") ? "&" : "?"}entreprise=${businessId}`, tag: n.tag });
  }
}

/** Nouveau message d'équipe : prévient les autres, sauf ceux qui l'ont déjà sous les yeux ou qui n'ont pas la messagerie. */
export async function pushChatMessage(ctx: AppContext, c: { id: string; kind: string; name: string | null; directKey: string | null }, body: string, at: Date) {
  try {
    // Le temps que les écrans ouverts sur la discussion la marquent comme lue.
    await new Promise((r) => setTimeout(r, 5000));
    const reserved = await adminOnlyApps(ctx.business.id);
    const rows = await db
      .select({ id: members.id, userId: members.userId, owner: members.isOwner, extra: members.extraApps, permissions: grades.permissions, appAccess: grades.appAccess })
      .from(members)
      .leftJoin(grades, eq(grades.id, members.gradeId))
      .where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"), eq(members.isActive, true), isNotNull(members.userId)));
    const direct = c.kind === "direct" ? (c.directKey ?? "").split(":") : null;
    const read = new Set((await db.select({ m: chatReads.memberId, at: chatReads.lastReadAt }).from(chatReads).where(eq(chatReads.channelId, c.id))).filter((r) => r.at >= at).map((r) => r.m));
    const to = rows.filter((m) => m.id !== ctx.member.id && !read.has(m.id) && (direct ? direct.includes(m.id) : true) && memberOpens(m, "messagerie", reserved));
    await pushTo(ctx.business.id, to.map((m) => m.userId!), {
      ...(direct ? { title: "{nom} vous a écrit", vars: { nom: ctx.user.name } } : { title: "{nom} dans {groupe}", vars: { nom: ctx.user.name, groupe: c.name ?? "Général" } }),
      body: body.slice(0, 160), url: `/app/messagerie?c=${c.id}`, tag: `chat-${c.id}`,
    });
  } catch (e) {
    console.error("[messagerie] notification :", e instanceof Error ? e.message : e);
  }
}
