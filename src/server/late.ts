import "server-only";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db } from "@/db";
import { activityLogs, appointments, customers, members } from "@/db/schema";
import { createT, getMessages } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { lateOf, MAX_LATE, spreadLate } from "@/lib/late";
import { dayBounds, formatTime } from "@/lib/time";
import type { AppContext } from "@/server/context";
import { notifyLate } from "@/server/notifications";
import { normalizeMsisdn } from "@/server/sms";

export type LateClient = {
  id: string; name: string; service: string; time: string; start: number; end: number;
  /** Son heure est déjà passée : sans doute dans le fauteuil ou déjà sur place. Pas coché au départ. */
  started: boolean;
  /** Retard déjà annoncé, en minutes. */
  told: number; email: boolean; phone: string | null; locale: string; url: string;
};
export type LateDay = { memberId: string; member: string; clients: LateClient[] };
const appUrl = () => (process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "");

/** Les rendez-vous d'aujourd'hui encore à venir (ou commencés depuis moins d'une heure) d'une personne de l'équipe. */
export async function lateDay(ctx: AppContext, memberId: string, now = new Date()): Promise<LateDay | null> {
  const [m] = await db.select({ id: members.id, name: members.displayName }).from(members).where(and(eq(members.id, memberId), eq(members.businessId, ctx.business.id), eq(members.status, "active")));
  if (!m) return null;
  const tz = ctx.business.timezone, from = new Date(Math.max(dayBounds(now, tz).start.getTime(), now.getTime() - 60 * 60_000));
  const rows = await db.select({ a: appointments, fullName: customers.fullName }).from(appointments).leftJoin(customers, eq(customers.id, appointments.customerId))
    .where(and(eq(appointments.businessId, ctx.business.id), eq(appointments.memberId, m.id), eq(appointments.kind, "appointment"), eq(appointments.status, "confirmed"), eq(appointments.noShow, false), gte(appointments.startsAt, from), lt(appointments.startsAt, dayBounds(now, tz).end)))
    .orderBy(asc(appointments.startsAt)).limit(60);
  return {
    memberId: m.id, member: m.name,
    clients: rows.map(({ a, fullName }) => ({
      id: a.id, name: a.contactName || fullName || "Client", service: a.serviceName ?? "", time: formatTime(a.startsAt, tz), start: a.startsAt.getTime(), end: a.endsAt.getTime(),
      started: a.startsAt <= now, told: lateOf(a), email: !!a.contactEmail, phone: a.contactPhone ? normalizeMsisdn(a.contactPhone) || null : null, locale: a.locale, url: `${appUrl()}/r/${a.manageToken}`,
    })),
  };
}

export type LateSent = { id: string; name: string; time: string; minutes: number; byEmail: boolean; /** Lien WhatsApp avec le message prêt : la personne l'envoie elle-même. */ whatsapp: string | null };

/** Annonce (ou corrige, ou annule avec 0) un retard. Les heures de l'agenda ne bougent pas. */
export async function announceLate(ctx: AppContext, memberId: string, ids: string[], minutes: number): Promise<{ ok: true; sent: LateSent[] } | { ok: false; error: string }> {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_LATE) return { ok: false, error: "Choisissez un retard entre 0 et 180 minutes." };
  const day = await lateDay(ctx, memberId);
  if (!day) return { ok: false, error: "Personne introuvable." };
  // À l'heure : on ne prévient que ceux à qui un retard avait été annoncé.
  const picked = day.clients.filter((c) => (minutes ? ids.includes(c.id) : c.told > 0));
  if (!picked.length) return { ok: false, error: minutes ? "Choisissez au moins un client." : "Aucun retard n'avait été annoncé." };
  const delays = spreadLate(picked, minutes), sent: LateSent[] = [];
  for (const c of picked) {
    const n = delays.get(c.id) ?? 0;
    // Rien de neuf pour cette personne : pas de deuxième message.
    if (n === c.told) continue;
    // Compare-et-écrit : deux envois en même temps ne préviennent pas deux fois.
    const [row] = await db.update(appointments).set({ lateMinutes: n || null, lateFor: n ? new Date(c.start) : null }).where(and(eq(appointments.id, c.id), eq(appointments.businessId, ctx.business.id), eq(appointments.startsAt, new Date(c.start)), eq(appointments.status, "confirmed"))).returning({ id: appointments.id });
    if (!row) continue;
    const t = createT(getMessages(isLocale(c.locale) ? c.locale : "fr")), to = formatTime(new Date(c.start + n * 60_000), ctx.business.timezone);
    const text = n ? t("email.lateText", { name: c.name.split(" ")[0]!, business: ctx.business.name, from: c.time, to, n }) : t("email.onTimeText", { name: c.name.split(" ")[0]!, business: ctx.business.name, from: c.time });
    sent.push({ id: c.id, name: c.name, time: c.time, minutes: n, byEmail: await notifyLate(c.id, n), whatsapp: c.phone ? `https://wa.me/${c.phone}?text=${encodeURIComponent(`${text}\n${c.url}`)}` : null });
  }
  if (!sent.length) return { ok: false, error: "Ces clients ont déjà reçu cette information." };
  await db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action: "appointment.late", description: minutes ? `Retard de ${minutes} min annoncé à ${sent.length} client${sent.length > 1 ? "s" : ""}` : `Retour à l'heure annoncé à ${sent.length} client${sent.length > 1 ? "s" : ""}` }).catch(() => {});
  return { ok: true, sent };
}

