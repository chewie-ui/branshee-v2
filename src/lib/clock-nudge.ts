/** « Vous travaillez ? Pensez à pointer. » : règles pures (testées). Tout reste dans le navigateur de la personne. */
export type Nudge = { /** Temps actif cumulé, ms. */ active: number; /** Dernière activité. */ last: number; /** Silence jusqu'à. */ quiet: number };
export const SLICE = 15_000;
export const NEEDED = 3 * 60_000;
/** Après un quart d'heure sans rien faire, on repart de zéro. */
const GAP = 15 * 60_000;
export const SNOOZE = 2 * 3600_000;
export const RECHECK = 20 * 60_000;
export const EMPTY: Nudge = { active: 0, last: 0, quiet: 0 };

/** Une tranche de 15 secondes où la personne a cliqué, écrit ou fait défiler. Deux onglets ne comptent pas double. */
export function addActivity(n: Nudge, now: number): Nudge {
  const since = now - n.last;
  if (since >= 0 && since < SLICE) return n;
  return { ...n, active: (since > GAP || since < 0 ? 0 : n.active) + SLICE, last: now };
}
export const shouldAsk = (n: Nudge, now: number) => now >= n.quiet && n.active >= NEEDED;
export const quietFor = (now: number, ms: number): Nudge => ({ active: 0, last: now, quiet: now + ms });
