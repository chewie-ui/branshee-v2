import type { ClockBreak } from "@/db/schema/planning";
import { mondayOf } from "@/lib/planning";
import { metric, type Range } from "@/lib/stats";
import { breakMinutes, workedMinutes } from "@/lib/timeclock";

/** Heures de travail (Statistiques) : totaux à partir des pointages et du planning (pur, testé). */

export type HoursEntry = { memberId: string; day: string; clockIn: Date; clockOut: Date | null; breaks: ClockBreak[] };
export type PlannedDay = { memberId: string; day: string; minutes: number };
export type WorkedDay = { memberId: string; day: string; in: Date; out: Date | null; pause: number; worked: number };

/** Au-delà, un pointage sans départ est un oubli : le compter jusqu'à maintenant fausserait les heures. */
const FORGOTTEN_MS = 16 * 3600_000;
export const isForgotten = (e: HoursEntry, now: Date) => !e.clockOut && now.getTime() - e.clockIn.getTime() > FORGOTTEN_MS;

const total = <T>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);

export function hoursSummary(all: HoursEntry[], plan: PlannedDay[], r: Range, now: Date) {
  const today = r.to;
  const entries = all.filter((e) => !isForgotten(e, now));

  const days = new Map<string, WorkedDay>();
  for (const e of entries) {
    const key = `${e.memberId}|${e.day}`, worked = workedMinutes(e, now), pause = breakMinutes(e.breaks, now);
    const d = days.get(key);
    if (!d) { days.set(key, { memberId: e.memberId, day: e.day, in: e.clockIn, out: e.clockOut, pause, worked }); continue; }
    if (e.clockIn < d.in) d.in = e.clockIn;
    d.out = !d.out || !e.clockOut ? null : e.clockOut > d.out ? e.clockOut : d.out;
    d.pause += pause;
    d.worked += worked;
  }
  const rows = [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
  const cur = rows.filter((d) => d.day >= r.from && d.day <= r.to);
  const planned = plan.filter((p) => p.day >= r.from && p.day <= r.to);

  // L'écart ne compare que ce qui est comparable : les personnes planifiées, de leur premier jour prévu jusqu'à hier (aujourd'hui n'est pas fini).
  const past = <T extends { day: string }>(x: T[]) => x.filter((d) => d.day < today);
  const firstPlanned = new Map<string, string>();
  for (const p of past(planned)) if (p.day < (firstPlanned.get(p.memberId) ?? "9")) firstPlanned.set(p.memberId, p.day);
  const of = (id: string | null) => {
    const w = cur.filter((d) => !id || d.memberId === id), p = planned.filter((d) => !id || d.memberId === id);
    const shifts = total(past(p), (d) => d.minutes);
    return { worked: total(w, (d) => d.worked), pause: total(w, (d) => d.pause), days: w.length, planned: shifts, gap: shifts ? total(past(w).filter((d) => d.day >= (firstPlanned.get(d.memberId) ?? "9")), (d) => d.worked) - shifts : null };
  };
  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  for (const d of cur) weekdays[(new Date(`${d.day}T12:00:00Z`).getUTCDay() + 6) % 7]! += d.worked;

  const monday = mondayOf(today);
  return {
    ...of(null),
    metric: metric(rows.map((d) => ({ d: d.day, n: 1, v: d.worked })), r, "v"),
    plannedSeries: metric(planned.map((p) => ({ d: p.day, n: 1, v: p.minutes })), r, "v").series,
    today: total(rows.filter((d) => d.day === today), (d) => d.worked),
    week: total(rows.filter((d) => d.day >= monday && d.day <= today), (d) => d.worked),
    people: [...new Set(cur.map((d) => d.memberId))].map((id) => ({ id, ...of(id) })).sort((a, b) => b.worked - a.worked),
    weekdays,
    rows: cur,
    forgotten: all.length - entries.length,
    live: entries.filter((e) => !e.clockOut).map((e) => ({ memberId: e.memberId, since: e.clockIn, onBreak: e.breaks.some((b) => !b.end), worked: workedMinutes(e, now) })),
  };
}
