/** Retard dans l'agenda : règles pures (testées). Heures en millisecondes. */
export type LateSlot = { id: string; start: number; end: number };
export const LATE_CHOICES = [10, 15, 20, 30, 40, 60] as const;
export const MAX_LATE = 180;
const MIN = 60_000;

/**
 * Le retard du premier client se transmet aux suivants ; un trou dans l'agenda le réduit ou l'efface.
 * Arrondi à 5 minutes. Un reste de moins de 5 minutes ne vaut pas un message.
 */
export function spreadLate(slots: LateSlot[], minutes: number): Map<string, number> {
  const out = new Map<string, number>();
  let left = minutes * MIN, end: number | null = null;
  for (const s of [...slots].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (end !== null) left = Math.min(left, Math.max(0, end + left - s.start));
    end = Math.max(end ?? 0, s.end);
    const m = left < 5 * MIN ? 0 : Math.round(left / MIN / 5) * 5;
    out.set(s.id, m);
  }
  return out;
}
/** Le retard annoncé vaut encore ? (rendez-vous pas déplacé depuis) */
export const lateOf = (a: { startsAt: Date; lateMinutes: number | null; lateFor: Date | null }) => (a.lateMinutes && a.lateFor?.getTime() === a.startsAt.getTime() ? a.lateMinutes : 0);
