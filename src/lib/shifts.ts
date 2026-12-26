import { addDays, shiftMinutes } from "@/lib/planning";

/** Contingent annuel à cotisations réduites d'un étudiant (650 heures par année civile depuis 2025). */
export const STUDENT_HOURS = 650;

export type Span = { day: string; start: string; end: string };
const abs = (s: Span) => {
  const from = Date.parse(`${s.day}T${s.start.slice(0, 5)}:00Z`) / 60000;
  return [from, from + shiftMinutes(s.start.slice(0, 5), s.end.slice(0, 5))] as const;
};

/** Deux plages se chevauchent-elles ? Un service de nuit de la veille compte aussi. */
export function overlaps(a: Span, b: Span) {
  const [as, ae] = abs(a);
  const [bs, be] = abs(b);
  return as < be && bs < ae;
}

export type DayAvailability = { available: boolean; start: string | null; end: string | null };
/** Le shift tient-il dans la disponibilité indiquée ? null = rien d'indiqué ce jour-là. */
export function fits(shift: Span, a: DayAvailability | null | undefined): boolean | null {
  if (!a) return null;
  if (!a.start || !a.end) return a.available;
  if (!a.available) return !overlaps(shift, { day: shift.day, start: a.start, end: a.end });
  const [s, e] = abs(shift);
  const [from, to] = abs({ day: shift.day, start: a.start, end: a.end });
  return s >= from && e <= to;
}

/** Jours du mois, avec le nombre de cases vides avant le 1er (semaine qui commence le lundi). */
export function monthGrid(month: string) {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const days: string[] = [];
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) days.push(d);
  return { lead, days };
}
export function addMonths(month: string, n: number) {
  const d = new Date(`${month}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
export const isMonth = (s: unknown): s is string => typeof s === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(s);
