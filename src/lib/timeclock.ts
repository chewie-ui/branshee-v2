import type { ClockBreak } from "@/db/schema";

/** Minutes de pause (pause en cours comptée jusqu'à `now`). */
export function breakMinutes(breaks: ClockBreak[], now: Date = new Date()): number {
  return breaks.reduce((sum, b) => {
    const s = new Date(b.start).getTime();
    const e = b.end ? new Date(b.end).getTime() : now.getTime();
    return sum + Math.max(0, Math.round((e - s) / 60000));
  }, 0);
}

/** Minutes travaillées : de l'arrivée au départ (ou à maintenant), pauses déduites. */
export function workedMinutes(entry: { clockIn: Date | string; clockOut: Date | string | null; breaks: ClockBreak[] }, now: Date = new Date()): number {
  const s = new Date(entry.clockIn).getTime();
  const e = entry.clockOut ? new Date(entry.clockOut).getTime() : now.getTime();
  return Math.max(0, Math.round((e - s) / 60000) - breakMinutes(entry.breaks, now));
}

/** État d'un pointage : pas commencé, en service, en pause, terminé. */
export function clockState(entry: { clockOut: Date | string | null; breaks: ClockBreak[] } | null): "off" | "working" | "break" | "done" {
  if (!entry) return "off";
  if (entry.clockOut) return "done";
  return entry.breaks.some((b) => !b.end) ? "break" : "working";
}

/** 125 → « 2 h 05 ». */
export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.abs(min % 60);
  return h ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

/** Date du jour (AAAA-MM-JJ) dans un fuseau. */
export function dayIn(tz: string, d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Heure « 08:05 » dans un fuseau. */
export function timeIn(tz: string, d: Date | string): string {
  return new Intl.DateTimeFormat("fr-BE", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
}

/**
 * Date-heure locale (« 2026-11-30 », « 08:05 ») dans un fuseau → instant UTC.
 * Calcule le décalage du fuseau à cette date (heure d'été comprise).
 */
export function zonedToUtc(day: string, time: string, tz: string): Date {
  const [y, mo, d] = day.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const offset = (t: number) => {
    const parts = fmt.formatToParts(new Date(t));
    const get = (k: string) => Number(parts.find((p) => p.type === k)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) - t;
  };
  // Deux passages : le décalage se lit à l'instant trouvé, pas à l'instant deviné (nuits de changement d'heure).
  const first = guess - offset(guess);
  const second = offset(first);
  return new Date(second === offset(guess) ? first : guess - second);
}

/**
 * Résultat d'un essai de code PIN déjà réservé (n° `slot`, compté avant la vérification).
 * - "over" : la limite était déjà atteinte par d'autres essais en même temps → refusé sans vérifier ;
 * - "lock" : ce dernier essai autorisé est faux → on bloque ;
 * - "wrong" / "ok".
 */
export function pinAttempt(slot: number, max: number, check: () => boolean): "ok" | "wrong" | "lock" | "over" {
  if (slot > max) return "over";
  if (check()) return "ok";
  return slot >= max ? "lock" : "wrong";
}
