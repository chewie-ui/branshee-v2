import { addDays, mondayOf } from "@/lib/planning";

/** Application Statistiques : périodes, regroupement par jour, semaine ou mois, comparaison (pur, testé). */
export const PERIODS = [
  { id: "7j", label: "7 jours" },
  { id: "30j", label: "30 jours" },
  { id: "3m", label: "3 mois" },
  { id: "12m", label: "12 mois" },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];
export const asPeriod = (v: unknown): PeriodId => PERIODS.find((p) => p.id === v)?.id ?? "30j";
export const PERIOD_COOKIE = "sky-stats";

export type SectionId = "temps" | "argent" | "rendez-vous" | "clients" | "ventes" | "heures" | "equipe";

export type Bucket = { from: string; to: string };
export type Range = { id: PeriodId; from: string; to: string; prevFrom: string; prevTo: string; unit: "day" | "week" | "month"; buckets: Bucket[] };

const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const lastDay = (ym: string) => addDays(`${shiftMonth(ym, 1)}-01`, -1);

/** La période jusqu'à aujourd'hui compris, et la précédente, de même longueur (même moment de l'année pour 12 mois). */
export function rangeOf(id: PeriodId, today: string): Range {
  if (id === "12m") {
    const ym = today.slice(0, 7);
    const months = Array.from({ length: 12 }, (_, i) => shiftMonth(ym, i - 11));
    const from = `${months[0]}-01`;
    const prevEnd = lastDay(shiftMonth(ym, -12));
    const sameDay = `${shiftMonth(ym, -12)}-${today.slice(8)}`;
    return { id, from, to: today, prevFrom: `${shiftMonth(ym, -23)}-01`, prevTo: sameDay < prevEnd ? sameDay : prevEnd, unit: "month", buckets: months.map((m) => ({ from: `${m}-01`, to: lastDay(m) })) };
  }
  if (id === "3m") {
    const from = addDays(mondayOf(today), -84);
    return { id, from, to: today, prevFrom: addDays(from, -91), prevTo: addDays(today, -91), unit: "week", buckets: Array.from({ length: 13 }, (_, i) => ({ from: addDays(from, i * 7), to: addDays(from, i * 7 + 6) })) };
  }
  const n = id === "7j" ? 7 : 30;
  const from = addDays(today, 1 - n);
  return { id, from, to: today, prevFrom: addDays(from, -n), prevTo: addDays(from, -1), unit: "day", buckets: Array.from({ length: n }, (_, i) => ({ from: addDays(from, i), to: addDays(from, i) })) };
}

export type DayRow = { d: string; n: number; v: number };
export type Metric = { cur: number; prev: number; series: number[] };

/** Totaux de la période et de la précédente, et une valeur par barre du graphique. */
export function metric(rows: DayRow[], r: Range, field: "n" | "v" = "n"): Metric {
  const sum = (from: string, to: string) => rows.reduce((a, x) => (x.d >= from && x.d <= to ? a + x[field] : a), 0);
  return { cur: sum(r.from, r.to), prev: sum(r.prevFrom, r.prevTo), series: r.buckets.map((b) => sum(b.from, b.to < r.to ? b.to : r.to)) };
}

/** Évolution en pour cent ; null quand il n'y a rien à comparer. */
export const evolution = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

export type Unit = "n" | "min" | "eur" | "pct" | "days";

/** Valeur affichée : 1 250 €, 2 h 30, 45 %, 12. */
export function fmtValue(v: number, unit: Unit, locale = "fr-BE") {
  if (unit === "eur") return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v / 100);
  if (unit === "pct") return `${Math.round(v)} %`;
  if (unit === "min") { const m = Math.round(v), h = Math.floor(m / 60), r = m % 60; return h ? `${new Intl.NumberFormat(locale).format(h)} h${r ? ` ${String(r).padStart(2, "0")}` : ""}` : `${r} min`; }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(v);
}
