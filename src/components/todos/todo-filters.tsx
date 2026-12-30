"use client";

import { CalendarDays, Flag, FolderKanban, Paperclip, UserRound, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { colorClass } from "@/lib/projects";
import { useT } from "@/components/app-locale";
import { filterCount, NO_FILTER, WHEN, type TaskFilters } from "@/lib/task-filters";
import { dueLabel, PRIORITY_LABEL } from "@/lib/todos";
import { PickMenu, type PickOption } from "@/components/todos/pick-menu";

const flip = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const Dot = ({ className }: { className: string }) => <span className={cn("size-3 shrink-0 rounded-full", className)} aria-hidden="true" />;

/** Filtrer la liste : plusieurs choix possibles dans chaque menu, tout se retire d'un clic. */
export function TodoFilters({ value: f, onChange, shown, today, projects, people, withFiles }: {
  value: TaskFilters;
  onChange: (f: TaskFilters) => void;
  /** Tâches affichées avec ces filtres. */
  shown: number;
  today: string;
  /** Projets présents dans la liste ; null sans l'application Projets. */
  projects: { id: string; name: string; color: string }[] | null;
  /** Personnes ; vide quand on est seul. */
  people: PickOption[];
  /** Au moins une tâche a un fichier. */
  withFiles: boolean;
}) {
  const t = useT();
  const set = (p: Partial<TaskFilters>) => onChange({ ...f, ...p });
  const pill = (on: boolean) => cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-1.5 text-left text-sm font-medium transition-colors", on ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");
  const text = (all: string, names: string[], many: string) => (!names.length ? all : names.length === 1 ? names[0]! : `${names.length} ${many}`);

  const projectOptions: PickOption[] = [
    { id: "any", label: t("Toutes les tâches de projets"), lead: <FolderKanban className="size-4 shrink-0" aria-hidden="true" /> },
    { id: "none", label: t("Sans projet"), lead: <Dot className="border-2 border-border-strong" /> },
    ...(projects ?? []).map((p) => ({ id: p.id, label: p.name, lead: <Dot className={colorClass(p.color)} /> })),
  ];
  const dates = f.when.filter((w) => /^\d/.test(w)).sort();
  const whenOptions: PickOption[] = [...WHEN.map(([id, label]) => ({ id, label: t(label) })), ...dates.map((d) => ({ id: d, label: t(dueLabel(d, today).text) }))];
  const names = (ids: string[], options: PickOption[]) => ids.map((id) => options.find((o) => o.id === id)?.label ?? t("Projet terminé"));
  const n = filterCount(f);

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("Filtrer les tâches")}>
      <span className="mr-1 text-sm text-muted">{t("Afficher")}</span>
      {projects ? (
        <PickMenu label={t("Filtrer par projet")} title={t("Quels projets ?")} value={null} values={f.projects} options={projectOptions} className={pill(!!f.projects.length)} onPick={(id) => set({ projects: id === "any" ? (f.projects.includes("any") ? [] : ["any"]) : flip(f.projects.filter((x) => x !== "any"), id) })}>
          <FolderKanban className="size-4 shrink-0" aria-hidden="true" />{text(t("Tous les projets"), names(f.projects, projectOptions), t("projets"))}
        </PickMenu>
      ) : null}
      <PickMenu label={t("Filtrer par priorité")} title={t("Quelles priorités ?")} value={null} values={f.prios.map(String)} options={[1, 2, 4, 3].map((p) => ({ id: String(p), label: t(PRIORITY_LABEL[p]!) }))} className={pill(!!f.prios.length)} onPick={(id) => set({ prios: flip(f.prios, Number(id)) })}>
        <Flag className="size-4 shrink-0" aria-hidden="true" />{text(t("Toutes les priorités"), f.prios.map((p) => t(PRIORITY_LABEL[p]!)), t("priorités"))}
      </PickMenu>
      <PickMenu
        label={t("Filtrer par date")} title={t("Quelles dates ?")} value={null} values={f.when} options={whenOptions} className={pill(!!f.when.length)} onPick={(id) => set({ when: flip(f.when, id) })}
        footer={() => <label className="block px-3 py-2 text-sm font-medium">{t("Ajouter une date précise")}<input type="date" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} onChange={(e) => { const d = e.target.value; if (/^20\d{2}-/.test(d) && !f.when.includes(d)) { set({ when: [...f.when, d] }); } }} className="mt-1.5 h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base sm:text-sm" /></label>}
      >
        <CalendarDays className="size-4 shrink-0" aria-hidden="true" />{text(t("Toutes les dates"), names(f.when, whenOptions), t("dates"))}
      </PickMenu>
      {people.length ? (
        <PickMenu label={t("Filtrer par personne")} title={t("Tâches de qui ?")} value={null} values={f.people} options={people} className={pill(!!f.people.length)} onPick={(id) => set({ people: flip(f.people, id) })}>
          <UserRound className="size-4 shrink-0" aria-hidden="true" />{text(t("Tout le monde"), names(f.people, people), t("personnes"))}
        </PickMenu>
      ) : null}
      {withFiles || f.files ? <button type="button" aria-pressed={f.files} onClick={() => set({ files: !f.files })} className={cn(pill(f.files), "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent")}><Paperclip className="size-4 shrink-0" aria-hidden="true" />{t("Avec un fichier")}</button> : null}
      {n ? (
        <>
          <button type="button" onClick={() => onChange(NO_FILTER)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-accent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><X className="size-4" aria-hidden="true" />{t("Tout afficher")}</button>
          <span className="text-sm text-muted tabular-nums" role="status">{shown === 1 ? t("1 tâche affichée") : t("{n} tâches affichées", { n: shown })}</span>
        </>
      ) : null}
    </div>
  );
}
