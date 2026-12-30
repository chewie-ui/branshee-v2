import { addDays, bucketOf } from "@/lib/todos";

/** Filtres de « Mes tâches ». Dans un même filtre, les choix s'ajoutent (l'un OU l'autre) ; entre deux filtres, ils se croisent. */
export type TaskFilters = {
  /** « any » : toutes celles d'un projet, « none » : sans projet, sinon l'identifiant du projet. */
  projects: string[];
  prios: number[];
  /** late, today, tomorrow, week, month, none, ou une date AAAA-MM-JJ. */
  when: string[];
  /** Identifiants des personnes, « none » : à attribuer. */
  people: string[];
  files: boolean;
};
export const NO_FILTER: TaskFilters = { projects: [], prios: [], when: [], people: [], files: false };
export const WHEN = [["late", "En retard"], ["today", "Aujourd'hui"], ["tomorrow", "Demain"], ["week", "7 prochains jours"], ["month", "Ce mois-ci"], ["none", "Sans date"]] as const;

type Task = { dueDate: string | null; priority: number; assignee: string | null; createdBy: string | null; project?: { id: string }; files?: number };
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export function inWhen(due: string | null, today: string, w: string) {
  if (w === "tomorrow") return due === addDays(today, 1);
  if (w === "month") return !!due && due.slice(0, 7) === today.slice(0, 7);
  if (isDate(w)) return due === w;
  return bucketOf(due, today) === w;
}

/** Une tâche simple confiée à personne est à celui qui l'a créée ; dans un projet, elle est « à attribuer ». */
const holder = (t: Task) => t.assignee ?? (t.project ? "none" : t.createdBy ?? "none");

export function matchesFilters(t: Task, f: TaskFilters, today: string) {
  return (!f.projects.length || f.projects.some((p) => (p === "any" ? !!t.project : p === "none" ? !t.project : t.project?.id === p)))
    && (!f.prios.length || f.prios.includes(t.priority))
    && (!f.when.length || f.when.some((w) => inWhen(t.dueDate, today, w)))
    && (!f.people.length || f.people.includes(holder(t)))
    && (!f.files || !!t.files);
}
export const filterCount = (f: TaskFilters) => f.projects.length + f.prios.length + f.when.length + f.people.length + Number(f.files);

/** Les filtres vivent dans l'adresse : ils restent après une actualisation, et la page filtrée se met en favori. */
export function filtersToQuery(f: TaskFilters, done: boolean) {
  const q = new URLSearchParams();
  if (f.projects.length) q.set("projet", f.projects.join(","));
  if (f.prios.length) q.set("priorite", f.prios.join(","));
  if (f.when.length) q.set("quand", f.when.join(","));
  if (f.people.length) q.set("qui", f.people.join(","));
  if (f.files) q.set("fichier", "1");
  if (done) q.set("terminees", "1");
  return `?${q.toString().replaceAll("%2C", ",")}`;
}
const list = (v: string | null, ok: (s: string) => boolean) => [...new Set((v ?? "").split(",").filter((s) => s && ok(s)))].slice(0, 100);
const uuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
export function filtersFromQuery(q: { get(k: string): string | null }): TaskFilters {
  return {
    projects: list(q.get("projet"), (s) => s === "any" || s === "none" || uuid(s)),
    prios: list(q.get("priorite"), (s) => /^[1-4]$/.test(s)).map(Number),
    when: list(q.get("quand"), (s) => isDate(s) || WHEN.some(([k]) => k === s)),
    people: list(q.get("qui"), (s) => s === "none" || uuid(s)),
    files: q.get("fichier") === "1",
  };
}
