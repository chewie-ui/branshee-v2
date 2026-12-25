import "server-only";
import { after } from "next/server";
import { and, asc, eq, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chatChannels, chatFiles, chatMessages, chatReactions, members } from "@/db/schema";
import { chatFileType, cleanFileName, fileLabel, MAX_CHAT_TOTAL, MAX_FILE, MAX_VOICE_SECONDS } from "@/lib/chat";
import type { AppContext } from "@/server/context";
import { publishChat, type ChatEvent } from "@/server/realtime";
import { deletePrivateFile, savePrivateFile } from "@/server/storage";
import { pushChatMessage } from "@/server/team-push";

export const directKey = (a: string, b: string) => [a, b].sort().join(":");
export const chatRights = (ctx: AppContext) => ({ manage: ctx.member.isOwner || ctx.can("settings.manage") });

/** Le salon est-il visible par ce membre ? (salon d'équipe : tous ; discussion privée : les deux membres). */
export async function chatChannelFor(ctx: AppContext, channelId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(channelId)) return null;
  const [c] = await db.select().from(chatChannels).where(and(eq(chatChannels.id, channelId), eq(chatChannels.businessId, ctx.business.id)));
  if (!c) return null;
  if (c.kind === "direct" && !c.directKey?.split(":").includes(ctx.member.id)) return null;
  return c;
}

/** Salons, discussions privées et nombre de messages non lus. Crée le salon « Général » au premier passage. */
export async function chatOverview(ctx: AppContext) {
  const [general] = await db.select({ id: chatChannels.id }).from(chatChannels).where(and(eq(chatChannels.businessId, ctx.business.id), eq(chatChannels.kind, "channel"))).limit(1);
  if (!general)
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${ctx.business.id}:chat-general`}))`);
      const [again] = await tx.select({ id: chatChannels.id }).from(chatChannels).where(and(eq(chatChannels.businessId, ctx.business.id), eq(chatChannels.kind, "channel"))).limit(1);
      if (!again) await tx.insert(chatChannels).values({ businessId: ctx.business.id, kind: "channel", name: "Général" });
    });
  const me = ctx.member.id;
  const rows = await db
    .select({
      id: chatChannels.id,
      kind: chatChannels.kind,
      name: chatChannels.name,
      directKey: chatChannels.directKey,
      lastMessageAt: chatChannels.lastMessageAt,
      unread: sql<number>`(select count(*)::int from chat_messages m where m.channel_id = "chat_channels"."id" and m.deleted_at is null and (m.member_id is null or m.member_id <> ${me}) and m.created_at > coalesce((select r.last_read_at from chat_reads r where r.channel_id = "chat_channels"."id" and r.member_id = ${me}), 'epoch'::timestamptz))`,
    })
    .from(chatChannels)
    .where(and(eq(chatChannels.businessId, ctx.business.id), or(eq(chatChannels.kind, "channel"), like(chatChannels.directKey, `%${me}%`))))
    .orderBy(asc(chatChannels.kind), asc(chatChannels.createdAt));
  const team = await db.select({ id: members.id, name: members.displayName }).from(members).where(and(eq(members.businessId, ctx.business.id), eq(members.status, "active"), eq(members.isActive, true), isNotNull(members.userId))).orderBy(asc(members.displayName));
  return { channels: rows.map((r) => ({ ...r, lastMessageAt: r.lastMessageAt?.toISOString() ?? null })), team };
}

type Channel = NonNullable<Awaited<ReturnType<typeof chatChannelFor>>>;

/** Prévient les écrans ouverts ; une discussion privée ne concerne que ses deux membres. */
export const tellChannel = (c: Pick<Channel, "id" | "businessId" | "kind" | "directKey">, extra: Pick<ChatEvent, "k" | "w" | "at"> = {}) =>
  publishChat({ b: c.businessId, c: c.id, ...(c.kind === "direct" && c.directKey ? { m: c.directKey.split(":") } : {}), ...extra });

type Upload = { data: Buffer; name: string; voice: boolean; seconds: number | null; width: number | null; height: number | null; peaks: string | null };

/** Enregistre un message (texte, ou fichier) puis prévient l'équipe. Les droits sur le salon sont déjà vérifiés. */
export async function postChatMessage(ctx: AppContext, c: Channel, m: { body: string; replyToId?: string | null; file?: Upload }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  let replyToId: string | null = null;
  if (m.replyToId && /^[0-9a-f-]{36}$/i.test(m.replyToId)) {
    const [r] = await db.select({ id: chatMessages.id }).from(chatMessages).where(and(eq(chatMessages.id, m.replyToId), eq(chatMessages.channelId, c.id), isNull(chatMessages.deletedAt)));
    if (!r) return { ok: false, error: "Le message auquel vous répondez a été supprimé." };
    replyToId = r.id;
  }
  let file: { ref: string; kind: string; name: string; mime: string; size: number; seconds: number | null; width: number | null; height: number | null; peaks: string | null } | null = null;
  if (m.file) {
    const f = m.file;
    if (!f.data.length) return { ok: false, error: "Fichier vide." };
    if (f.data.length > MAX_FILE) return { ok: false, error: "Fichier trop lourd (8 Mo maximum)." };
    const type = chatFileType(f.data.subarray(0, 16), f.name, f.voice);
    if (!type) return { ok: false, error: f.voice ? "Enregistrement illisible : réessayez." : "Ce type de fichier ne passe pas. Envoyez une photo, un PDF, ou un fichier Word, Excel ou PowerPoint." };
    const px = (n: number | null) => (type.kind === "image" && n && n > 0 && n <= 20_000 ? Math.round(n) : null);
    file = {
      ref: await savePrivateFile(f.data), kind: type.kind, mime: type.mime, size: f.data.length, name: cleanFileName(f.name),
      seconds: type.kind === "audio" ? Math.min(MAX_VOICE_SECONDS, Math.max(1, Math.round(f.seconds ?? 1))) : null, width: px(f.width), height: px(f.height), peaks: type.kind === "audio" && f.peaks && /^\d{32}$/.test(f.peaks) ? f.peaks : null,
    };
  }
  const body = file ? fileLabel(file.kind, file.name) : m.body;
  const sent = await db.transaction(async (tx) => {
    if (file) {
      // Deux envois au même moment ne dépassent pas la place de l'entreprise.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${ctx.business.id}:chat-files`}))`);
      const [{ used }] = await tx.select({ used: sql<string>`coalesce(sum(${chatFiles.size}::bigint), 0)` }).from(chatFiles).where(eq(chatFiles.businessId, ctx.business.id));
      if (Number(used) + file.size > MAX_CHAT_TOTAL) return null;
    }
    const [row] = await tx.insert(chatMessages).values({ businessId: ctx.business.id, channelId: c.id, memberId: ctx.member.id, body, replyToId }).returning({ id: chatMessages.id, at: chatMessages.createdAt });
    if (file) await tx.insert(chatFiles).values({ messageId: row!.id, businessId: ctx.business.id, ...file });
    return row!;
  }).catch(async (e) => { await deletePrivateFile(file?.ref); throw e; });
  if (!sent) {
    await deletePrivateFile(file?.ref);
    return { ok: false, error: "Plus de place pour les fichiers de la messagerie (1 Go). Supprimez d'anciens messages avec fichier." };
  }
  await db.update(chatChannels).set({ lastMessageAt: new Date() }).where(eq(chatChannels.id, c.id));
  await tellChannel(c);
  after(() => pushChatMessage(ctx, c, body, sent.at));
  return { ok: true, id: sent.id };
}

/** Efface du disque et de la base les fichiers de ces messages, et leurs réactions. */
export async function dropChatFiles(businessId: string, messageIds: string[]) {
  if (!messageIds.length) return;
  const gone = await db.delete(chatFiles).where(and(eq(chatFiles.businessId, businessId), inArray(chatFiles.messageId, messageIds))).returning({ ref: chatFiles.ref });
  await db.delete(chatReactions).where(inArray(chatReactions.messageId, messageIds));
  for (const g of gone) await deletePrivateFile(g.ref).catch(() => {});
}
