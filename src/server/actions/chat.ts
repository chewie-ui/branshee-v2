"use server";

import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { chatChannels, chatFiles, chatMessages, chatReactions, chatReads, members } from "@/db/schema";
import { rateLimit } from "@/server/auth/rate-limit";
import { REACTIONS } from "@/lib/chat";
import { requireContext, type AppContext } from "@/server/context";
import { chatChannelFor, chatOverview, chatRights, directKey, dropChatFiles, postChatMessage, tellChannel } from "@/server/chat";

type Result = { ok: true; message?: string; id?: string } | { ok: false; error: string };
const SUPERVISION = { ok: false as const, error: "Action réservée au titulaire du compte (session de supervision)." };
type ChatFile = { kind: string; name: string; size: number; seconds: number | null; width: number | null; height: number | null; peaks: string | null };
export type ChatMessage = {
  id: string; memberId: string | null; author: string | null; body: string; createdAt: string; deleted: boolean;
  file: ChatFile | null;
  reply: { id: string; memberId: string | null; author: string | null; body: string; deleted: boolean } | null;
  reactions: { memberId: string; emoji: string }[];
};
export type ChatRead = { memberId: string; at: string };

/**
 * Messages d'un salon : les 100 derniers, ou seulement les nouveaux après une date (rafraîchissement).
 * `changes` ajoute ceux qui ont changé depuis (réaction, suppression). `seen: false` : la discussion n'est pas à l'écran, rien n'est marqué comme lu.
 */
export async function fetchMessages(channelId: string, after?: string | null, opts: { changes?: boolean; seen?: boolean } = {}): Promise<{ ok: true; messages: ChatMessage[]; reads: ChatRead[]; now: string } | { ok: false; error: string }> {
  const ctx = await requireContext(undefined, { app: "messagerie", allowLocked: true });
  const c = await chatChannelFor(ctx, channelId);
  if (!c) return { ok: false, error: "Discussion introuvable." };
  const now = new Date();
  // Avec les changements, on relit quelques secondes en arrière : un message enregistré au même instant n'est jamais sauté.
  const since = after && !Number.isNaN(Date.parse(after)) ? new Date(Date.parse(after) - (opts.changes ? 5000 : 0)) : null;
  const source = alias(chatMessages, "source"), sourceAuthor = alias(members, "source_author");
  const rows = await db
    .select({
      id: chatMessages.id, memberId: chatMessages.memberId, author: members.displayName, body: chatMessages.body, createdAt: chatMessages.createdAt, deletedAt: chatMessages.deletedAt,
      file: { kind: chatFiles.kind, name: chatFiles.name, size: chatFiles.size, seconds: chatFiles.seconds, width: chatFiles.width, height: chatFiles.height, peaks: chatFiles.peaks },
      replyId: source.id, replyMember: source.memberId, replyAuthor: sourceAuthor.displayName, replyBody: source.body, replyDeleted: source.deletedAt,
    })
    .from(chatMessages)
    .leftJoin(members, eq(members.id, chatMessages.memberId))
    .leftJoin(chatFiles, eq(chatFiles.messageId, chatMessages.id))
    .leftJoin(source, and(eq(source.id, chatMessages.replyToId), eq(source.channelId, c.id)))
    .leftJoin(sourceAuthor, eq(sourceAuthor.id, source.memberId))
    .where(and(eq(chatMessages.channelId, c.id), since ? (opts.changes ? or(gt(chatMessages.createdAt, since), gt(chatMessages.updatedAt, since)) : gt(chatMessages.createdAt, since)) : undefined))
    .orderBy(desc(chatMessages.createdAt))
    .limit(100);
  const reacted = rows.length ? await db.select({ messageId: chatReactions.messageId, memberId: chatReactions.memberId, emoji: chatReactions.emoji }).from(chatReactions).where(inArray(chatReactions.messageId, rows.map((r) => r.id))).orderBy(asc(chatReactions.createdAt)) : [];
  const reads = await db.select({ memberId: chatReads.memberId, at: chatReads.lastReadAt }).from(chatReads).where(eq(chatReads.channelId, c.id));
  if (!ctx.impersonating && opts.seen !== false) {
    const mine = reads.find((r) => r.memberId === ctx.member.id);
    if (!mine || !c.lastMessageAt || mine.at <= c.lastMessageAt) {
      await db.insert(chatReads).values({ channelId: c.id, memberId: ctx.member.id, lastReadAt: now }).onConflictDoUpdate({ target: [chatReads.channelId, chatReads.memberId], set: { lastReadAt: now } });
      // « Vu » chez les autres. Seulement s'il y avait du nouveau : jamais d'aller-retour sans fin entre deux écrans.
      if (c.lastMessageAt) await tellChannel(c, { k: "read", w: ctx.member.id, at: now.toISOString() });
    }
  }
  return {
    ok: true,
    now: now.toISOString(),
    reads: reads.filter((r) => r.memberId !== ctx.member.id).map((r) => ({ memberId: r.memberId, at: r.at.toISOString() })),
    messages: rows.reverse().map((m) => ({
      id: m.id, memberId: m.memberId, author: m.author, body: m.deletedAt ? "" : m.body, createdAt: m.createdAt.toISOString(), deleted: !!m.deletedAt,
      file: m.deletedAt ? null : m.file,
      reply: m.replyId && !m.deletedAt ? { id: m.replyId, memberId: m.replyMember, author: m.replyAuthor, body: m.replyDeleted ? "" : (m.replyBody ?? "").slice(0, 200), deleted: !!m.replyDeleted } : null,
      reactions: reacted.filter((r) => r.messageId === m.id).map((r) => ({ memberId: r.memberId, emoji: r.emoji })),
    })),
  };
}

/** Liste des salons (pastilles non lus), rafraîchie régulièrement par la page. */
export async function chatList() {
  const ctx = await requireContext(undefined, { app: "messagerie", allowLocked: true });
  return (await chatOverview(ctx)).channels;
}

export async function sendMessage(channelId: string, body: string, replyToId?: string | null): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "messagerie" });
  if (ctx.impersonating) return SUPERVISION;
  const v = z.string().trim().min(1).max(4000).safeParse(body);
  if (!v.success) return { ok: false, error: "Message vide ou trop long (4 000 caractères maximum)." };
  if (!rateLimit(`chat:${ctx.member.id}`, 30, 60_000).ok) return { ok: false, error: "Vous envoyez trop de messages en peu de temps. Patientez un instant." };
  const c = await chatChannelFor(ctx, channelId);
  if (!c) return { ok: false, error: "Discussion introuvable." };
  return postChatMessage(ctx, c, { body: v.data, replyToId });
}

/** Le message, s'il est dans un salon que la personne peut lire. */
async function messageFor(ctx: AppContext, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [m] = await db.select({ id: chatMessages.id, memberId: chatMessages.memberId, channelId: chatMessages.channelId }).from(chatMessages).where(and(eq(chatMessages.id, id), eq(chatMessages.businessId, ctx.business.id), isNull(chatMessages.deletedAt)));
  const c = m ? await chatChannelFor(ctx, m.channelId) : null;
  return m && c ? { m, c } : null;
}

/** Réagit à un message (une réaction par personne) ; `null` la retire. */
export async function reactToMessage(id: string, emoji: string | null): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "messagerie" });
  if (ctx.impersonating) return SUPERVISION;
  const v = z.enum(REACTIONS).nullable().safeParse(emoji);
  if (!v.success) return { ok: false, error: "Réaction inconnue." };
  if (!rateLimit(`chat-react:${ctx.member.id}`, 60, 60_000).ok) return { ok: false, error: "Vous envoyez trop de réactions en peu de temps. Patientez un instant." };
  const r = await messageFor(ctx, id);
  if (!r) return { ok: false, error: "Message introuvable." };
  if (v.data) await db.insert(chatReactions).values({ messageId: id, memberId: ctx.member.id, emoji: v.data }).onConflictDoUpdate({ target: [chatReactions.messageId, chatReactions.memberId], set: { emoji: v.data } });
  else await db.delete(chatReactions).where(and(eq(chatReactions.messageId, id), eq(chatReactions.memberId, ctx.member.id)));
  await db.update(chatMessages).set({ updatedAt: new Date() }).where(eq(chatMessages.id, id));
  await tellChannel(r.c);
  return { ok: true };
}

export async function deleteMessage(id: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "messagerie" });
  if (ctx.impersonating) return SUPERVISION;
  const r = await messageFor(ctx, id);
  if (!r) return { ok: false, error: "Message introuvable." };
  if (r.m.memberId !== ctx.member.id && !chatRights(ctx).manage) return { ok: false, error: "Vous ne pouvez supprimer que vos messages." };
  await db.update(chatMessages).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(chatMessages.id, id));
  await dropChatFiles(ctx.business.id, [id]);
  await tellChannel(r.c);
  return { ok: true };
}

export async function createChannel(name: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "messagerie" });
  if (ctx.impersonating) return SUPERVISION;
  const v = z.string().trim().min(1, "Donnez un nom au groupe.").max(40).safeParse(name);
  if (!v.success) return { ok: false, error: v.error.issues[0]!.message };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(chatChannels).where(and(eq(chatChannels.businessId, ctx.business.id), eq(chatChannels.kind, "channel")));
  if (n >= 50) return { ok: false, error: "50 groupes maximum." };
  const [c] = await db.insert(chatChannels).values({ businessId: ctx.business.id, kind: "channel", name: v.data, createdById: ctx.member.id }).returning({ id: chatChannels.id });
  return { ok: true, id: c!.id, message: "Groupe créé." };
}

export async function deleteChannel(id: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "messagerie" });
  if (ctx.impersonating) return SUPERVISION;
  if (!chatRights(ctx).manage) return { ok: false, error: "Seul le responsable peut supprimer un groupe." };
  const c = await chatChannelFor(ctx, id);
  if (!c || c.kind !== "channel") return { ok: false, error: "Groupe introuvable." };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(chatChannels).where(and(eq(chatChannels.businessId, ctx.business.id), eq(chatChannels.kind, "channel")));
  if (n <= 1) return { ok: false, error: "Gardez au moins un groupe." };
  const files = await db.select({ id: chatFiles.messageId }).from(chatFiles).innerJoin(chatMessages, eq(chatMessages.id, chatFiles.messageId)).where(eq(chatMessages.channelId, c.id));
  await dropChatFiles(ctx.business.id, files.map((f) => f.id));
  await db.delete(chatChannels).where(eq(chatChannels.id, c.id));
  return { ok: true, message: "Groupe supprimé." };
}

/** Ouvre (ou crée) la discussion privée avec un membre de l'équipe. */
export async function openDirect(memberId: string): Promise<Result> {
  const ctx = await requireContext(undefined, { app: "messagerie" });
  if (!z.uuid().safeParse(memberId).success || memberId === ctx.member.id) return { ok: false, error: "Personne introuvable." };
  const [m] = await db.select({ id: members.id }).from(members).where(and(eq(members.id, memberId), eq(members.businessId, ctx.business.id), isNotNull(members.userId)));
  if (!m) return { ok: false, error: "Personne introuvable." };
  const key = directKey(ctx.member.id, memberId);
  const [existing] = await db.select({ id: chatChannels.id }).from(chatChannels).where(and(eq(chatChannels.businessId, ctx.business.id), eq(chatChannels.directKey, key)));
  if (existing) return { ok: true, id: existing.id };
  if (ctx.impersonating) return SUPERVISION;
  const [c] = await db.insert(chatChannels).values({ businessId: ctx.business.id, kind: "direct", directKey: key, createdById: ctx.member.id }).onConflictDoNothing().returning({ id: chatChannels.id });
  if (c) return { ok: true, id: c.id };
  const [again] = await db.select({ id: chatChannels.id }).from(chatChannels).where(and(eq(chatChannels.businessId, ctx.business.id), eq(chatChannels.directKey, key)));
  return again ? { ok: true, id: again.id } : { ok: false, error: "Discussion impossible." };
}
