/** Routines du lieu de travail : quand elles reviennent. Pur, testé. Dates « AAAA-MM-JJ » dans le fuseau de l'entreprise. */
export type Repeat = "once" | "daily" | "days" | "every";
export type Moment = "open" | "day" | "close";
export const MOMENTS: { id: Moment; label: string }[] = [{ id: "open", label: "Ouverture" }, { id: "day", label: "Journée" }, { id: "close", label: "Fermeture" }];
export const WEEKDAY_LABELS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export type RoutineRule = { repeat: Repeat; weekdays: number[]; everyDays: number | null; startsOn: string };

const DAY = 86_400_000;
const num = (d: string) => Math.round(Date.parse(`${d}T12:00:00Z`) / DAY - 0.5);
const str = (n: number) => new Date(n * DAY + DAY / 2).toISOString().slice(0, 10);
/** 1 = lundi … 7 = dimanche. */
export const weekdayOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() || 7;

/** Dernier jour prévu, aujourd'hui compris. Null si la routine n'a pas encore commencé. */
export function lastDue(r: RoutineRule, today: string): string | null {
  const t = num(today), s = num(r.startsOn);
  if (t < s) return null;
  if (r.repeat === "once") return r.startsOn;
  if (r.repeat === "daily") return today;
  if (r.repeat === "every") { const n = Math.max(1, r.everyDays ?? 1); return str(s + Math.floor((t - s) / n) * n); }
  for (let k = 0; k < 7; k++) { const d = str(t - k); if (t - k < s) return null; if (r.weekdays.includes(weekdayOf(d))) return d; }
  return null;
}

/**
 * Faut-il la montrer aujourd'hui ? Une chose rare (une fois, une ou deux fois par semaine, tous les 3 jours et plus)
 * oubliée le jour prévu reste affichée en retard. Une chose de tous les jours repart à zéro chaque matin.
 * `done` : le dernier jour prévu déjà coché, et le jour où il l'a été.
 */
export function dueToday(r: RoutineRule, today: string, done: { day: string; on: string } | null): { day: string; late: boolean; done: boolean } | null {
  const day = lastDue(r, today);
  if (!day) return null;
  if (done && done.day >= day) return done.on === today ? { day, late: false, done: true } : null;
  if (day === today) return { day, late: false, done: false };
  const rare = r.repeat === "once" || (r.repeat === "days" && r.weekdays.length <= 2) || (r.repeat === "every" && (r.everyDays ?? 1) >= 3);
  return rare ? { day, late: true, done: false } : null;
}

/** « Tous les mardis », « Lundi, mercredi et vendredi », « Tous les 3 jours ». */
export function repeatText(r: RoutineRule, t: (s: string, v?: Record<string, string | number>) => string): string {
  if (r.repeat === "once") return t("Une seule fois");
  if (r.repeat === "every") return (r.everyDays ?? 1) === 1 ? t("Tous les jours") : t("Tous les {n} jours", { n: r.everyDays ?? 1 });
  const d = [...new Set(r.weekdays)].sort((a, b) => a - b);
  if (r.repeat === "daily" || d.length === 7) return t("Tous les jours");
  if (d.join() === "1,2,3,4,5") return t("Du lundi au vendredi");
  if (d.length === 1) return t(`Tous les ${WEEKDAY_LABELS[d[0]! - 1]}s`);
  const names = d.map((x) => t(WEEKDAY_LABELS[x - 1]!));
  const s = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${t("et")} ${names.at(-1)}` : "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}
