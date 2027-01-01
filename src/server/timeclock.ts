import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";

import { db } from "@/db";
import { members, shifts, clockEntries, timeclockSettings, type ClockBreak } from "@/db/schema";
import { dayIn, workedMinutes } from "@/lib/timeclock";
import type { AppContext } from "@/server/context";

export type ClockEntry = { id: string; memberId: string; day: string; clockIn: string; clockOut: string | null; breaks: ClockBreak[]; note: string | null; source: "clock" | "manual"; edited: boolean };

/** Qui fait quoi : tout le monde pointe pour soi ; voir l'équipe et corriger selon le grade. */
export function timeclockRights(ctx: AppContext) {
  const manage = ctx.member.isOwner || ctx.can("timeclock.manage") || ctx.can("availability.manageOthersSchedule");
  return { manage, viewTeam: manage || ctx.can("timeclock.viewTeam") };
}

export const tzOf = (ctx: AppContext) => ctx.business.timezone || "Europe/Brussels";

const view = (r: typeof clockEntries.$inferSelect): ClockEntry => ({
  id: r.id,
  memberId: r.memberId,
  day: r.day,
  clockIn: r.clockIn.toISOString(),
  clockOut: r.clockOut?.toISOString() ?? null,
  breaks: r.breaks ?? [],
  note: r.note,
  source: r.source,
  edited: !!r.editedAt,
});

/** Pointage ouvert du membre (s'il y en a un), sinon son dernier pointage du jour. */
export async function myClock(ctx: AppContext) {
  const today = dayIn(tzOf(ctx));
  const [open] = await db.select().from(clockEntries).where(and(eq(clockEntries.memberId, ctx.member.id), isNull(clockEntries.clockOut))).limit(1);
  const todayRows = await db.select().from(clockEntries).where(and(eq(clockEntries.memberId, ctx.member.id), eq(clockEntries.day, today))).orderBy(asc(clockEntries.clockIn));
  const [shift] = await db.select({ start: shifts.startTime, end: shifts.endTime, label: shifts.label }).from(shifts).where(and(eq(shifts.memberId, ctx.member.id), eq(shifts.day, today))).orderBy(asc(shifts.startTime)).limit(1);
  const entries = todayRows.map(view);
  const minutesToday = entries.reduce((a, e) => a + workedMinutes(e), 0);
  return { today, open: open ? view(open) : null, entries, minutesToday, shift: shift ? { start: shift.start.slice(0, 5), end: shift.end.slice(0, 5), label: shift.label } : null };
}

/** Le rappel « Pensez à pointer » ne concerne que les personnes qui pointent déjà (au moins une fois en 45 jours). */
export async function usesClock(ctx: AppContext) {
  if (ctx.impersonating || ctx.user.isDemo || !ctx.canApp("horaires")) return false;
  const [r] = await db.select({ id: clockEntries.id }).from(clockEntries).where(and(eq(clockEntries.memberId, ctx.member.id), gte(clockEntries.clockIn, new Date(Date.now() - 45 * 86400_000)))).limit(1);
  return !!r;
}

/** Pointages d'une période (tout le monde si on voit l'équipe, sinon les siens) avec les membres et le planning prévu. */
export async function clockRange(ctx: AppContext, from: string, to: string) {
  const { viewTeam } = timeclockRights(ctx);
  const team = await db
    .select({ id: members.id, name: members.displayName, color: members.calendarColor })
    .from(members)
    .where(and(eq(members.businessId, ctx.business.id), eq(members.isActive, true), inArray(members.status, ["active", "invited"]), viewTeam ? undefined : eq(members.id, ctx.member.id)))
    .orderBy(asc(members.displayName));
  const ids = team.map((m) => m.id);
  if (!ids.length) return { team, entries: [] as ClockEntry[], planned: [] as { memberId: string; day: string; start: string; end: string; breakMinutes: number }[] };
  const [rows, plan] = await Promise.all([
    db.select().from(clockEntries).where(and(eq(clockEntries.businessId, ctx.business.id), inArray(clockEntries.memberId, ids), gte(clockEntries.day, from), lte(clockEntries.day, to))).orderBy(desc(clockEntries.day), asc(clockEntries.clockIn)),
    db.select({ memberId: shifts.memberId, day: shifts.day, start: shifts.startTime, end: shifts.endTime, breakMinutes: shifts.breakMinutes }).from(shifts).where(and(eq(shifts.businessId, ctx.business.id), inArray(shifts.memberId, ids), gte(shifts.day, from), lte(shifts.day, to))),
  ]);
  return { team, entries: rows.map(view), planned: plan.map((p) => ({ ...p, start: p.start.slice(0, 5), end: p.end.slice(0, 5) })) };
}

export async function timeclockSettingsOf(businessId: string) {
  const [s] = await db.select().from(timeclockSettings).where(eq(timeclockSettings.businessId, businessId));
  return { payrollFromClock: s?.payrollFromClock ?? false };
}

/** Minutes pointées (pointages terminés) par membre sur une période, pour la Paie. */
export async function clockedMinutesByMember(businessId: string, from: string, to: string) {
  const rows = await db.select({ memberId: clockEntries.memberId, day: clockEntries.day, clockIn: clockEntries.clockIn, clockOut: clockEntries.clockOut, breaks: clockEntries.breaks }).from(clockEntries).where(and(eq(clockEntries.businessId, businessId), gte(clockEntries.day, from), lte(clockEntries.day, to)));
  const out = new Map<string, { minutes: number; days: Set<string> }>();
  for (const r of rows) {
    if (!r.clockOut) continue;
    const cur = out.get(r.memberId) ?? { minutes: 0, days: new Set<string>() };
    cur.minutes += workedMinutes(r);
    cur.days.add(r.day);
    out.set(r.memberId, cur);
  }
  return out;
}

/** Borne de pointage (responsable) : lien secret et qui a déjà choisi son code. */
export async function kioskInfo(ctx: AppContext) {
  const [[s], team] = await Promise.all([
    db.select({ token: timeclockSettings.kioskToken }).from(timeclockSettings).where(eq(timeclockSettings.businessId, ctx.business.id)),
    db.select({ id: members.id, name: members.displayName, pin: members.clockPinHash }).from(members).where(and(eq(members.businessId, ctx.business.id), eq(members.isActive, true), inArray(members.status, ["active", "invited"]))).orderBy(asc(members.displayName)),
  ]);
  return { token: s?.token ?? null, people: team.map((m) => ({ id: m.id, name: m.name, hasPin: !!m.pin })) };
}
