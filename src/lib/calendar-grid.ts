/** Calculs du calendrier, sur des dates « AAAA-MM-JJ » (jamais d'heure : pas de décalage d'un jour selon le fuseau). */
const at = (d: string) => new Date(`${d}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addDay(d: string, n: number) {
  const x = at(d);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}
/** Premier jour du mois, n mois plus loin (« 2026-12 », 1 → « 2027-01 »). */
export function addMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return iso(new Date(Date.UTC(y, m - 1 + n, 1, 12))).slice(0, 7);
}
/** Jours du mois, précédés des cases vides pour que la semaine commence le lundi. */
export function monthCells(month: string): (string | null)[] {
  const first = `${month}-01`;
  const lead = (at(first).getUTCDay() + 6) % 7;
  const n = Number(addDay(`${addMonth(month, 1)}-01`, -1).slice(8));
  return [...Array<null>(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
}
export const dayCount = (from: string, to: string) => Math.round((at(to).getTime() - at(from).getTime()) / 86400000) + 1;
export const dayText = (d: string, locale: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(at(d));

export type DateRange = { from: string; to: string };
/** Clic sur un jour : début, puis fin. Un jour plus tôt, ou une période déjà complète, recommence une période. */
export function pickDay(r: DateRange, picking: boolean, d: string): { range: DateRange; picking: boolean } {
  if (picking && r.from && d >= r.from) return { range: { from: r.from, to: d }, picking: false };
  return { range: { from: d, to: d }, picking: true };
}
