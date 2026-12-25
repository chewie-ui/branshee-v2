import "server-only";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, businesses, grades, members } from "@/db/schema";
import { can } from "@/lib/permissions";
import type { AppContext } from "@/server/context";

/** Ce qui attend la personne dans une autre de ses entreprises. */
export type OtherAlert = { chat: number; asks: number; total: number };

/**
 * Messages non lus et demandes de rendez-vous en attente dans les AUTRES entreprises de la personne,
 * pour les signaler sans devoir ouvrir chaque entreprise. Une lecture qui échoue renvoie simplement « rien ».
 */
export async function otherBusinessAlerts(ctx: AppContext): Promise<Record<string, OtherAlert>> {
  if (ctx.businesses.length < 2 || ctx.user.isDemo || ctx.impersonating) return {};
  try {
    const mine = await db
      .select({ memberId: members.id, businessId: members.businessId, isOwner: members.isOwner, permissions: grades.permissions })
      .from(members)
      .innerJoin(businesses, eq(businesses.id, members.businessId))
      .leftJoin(grades, eq(grades.id, members.gradeId))
      .where(and(eq(members.userId, ctx.user.id), ne(members.businessId, ctx.business.id), eq(members.status, "active"), eq(members.isActive, true), isNull(businesses.deletedAt)));
    if (!mine.length) return {};
    const out: Record<string, OtherAlert> = {};
    const asksFor = mine.filter((m) => can(m.permissions ?? null, "appointments.manage", m.isOwner)).map((m) => m.businessId);
    const [chats, asks] = await Promise.all([
      Promise.all(
        mine.map(async (m) => {
          const [row] = await db.execute<{ n: number }>(sql`
            select count(*)::int as n from chat_messages msg
            join chat_channels c on c.id = msg.channel_id
            where c.business_id = ${m.businessId}
              and (c.kind = 'channel' or c.direct_key like ${`%${m.memberId}%`})
              and msg.deleted_at is null
              and (msg.member_id is null or msg.member_id <> ${m.memberId})
              and msg.created_at > coalesce((select r.last_read_at from chat_reads r where r.channel_id = c.id and r.member_id = ${m.memberId}), 'epoch'::timestamptz)`);
          return [m.businessId, Number(row?.n ?? 0)] as const;
        }),
      ),
      asksFor.length
        ? db
            .select({ businessId: appointments.businessId, n: sql<number>`count(*)::int` })
            .from(appointments)
            .where(and(inArray(appointments.businessId, asksFor), eq(appointments.kind, "appointment"), eq(appointments.status, "pending"), sql`${appointments.startsAt} > now()`))
            .groupBy(appointments.businessId)
        : Promise.resolve([] as { businessId: string; n: number }[]),
    ]);
    for (const [id, n] of chats) if (n) out[id] = { chat: n, asks: 0, total: n };
    for (const a of asks) {
      const n = Number(a.n);
      if (!n) continue;
      const cur = out[a.businessId] ?? { chat: 0, asks: 0, total: 0 };
      out[a.businessId] = { chat: cur.chat, asks: n, total: cur.chat + n };
    }
    return out;
  } catch (e) {
    console.error("[autres entreprises]", e instanceof Error ? e.message : e);
    return {};
  }
}

/** Total à signaler sur le bouton « Menu ». */
export const alertsTotal = (a: Record<string, OtherAlert>) => Object.values(a).reduce((n, x) => n + x.total, 0);
