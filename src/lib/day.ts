export type Slot = { start: string };
export type Stop = { label: string; past: boolean };
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const MAX = 5;

/** Points et étoile de « la ligne de la journée » : cinq horaires au plus, autour de maintenant. Même calcul que l'application. `now` : « 14:30 ». */
export function dayLine(slots: Slot[], now: string): { stops: Stop[]; at: number } {
  const t = min(now);
  const all = [...new Set(slots.map((s) => s.start))].sort();
  if (!all.length) return { stops: [], at: (t - 7 * 60) / (13 * 60) };
  const started = all.filter((s) => min(s) <= t).length;
  const from = Math.max(0, Math.min(started - 2, all.length - MAX)), shown = all.slice(from, from + MAX);
  const stops = shown.map((s) => ({ label: s, past: min(s) <= t }));
  const k = started - from;
  if (k <= 0) return { stops, at: -1 };
  if (k >= shown.length) return { stops, at: shown.length };
  const a = min(shown[k - 1]!), b = min(shown[k]!);
  // L'étoile ne recouvre jamais un point : elle reste entre 35 % et 65 % de l'intervalle.
  return { stops, at: k - 1 + Math.min(0.65, Math.max(0.35, (t - a) / Math.max(1, b - a))) };
}
/** Nuit de 18 h à 5 h, aube le reste du temps. */
export const isNight = (now: string) => { const h = Number(now.slice(0, 2)); return h >= 18 || h < 5; };
