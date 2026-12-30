"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { CalendarClock, Check, History, ListChecks, MessageSquare, Plus, Repeat, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";
import { eventLine, shortDay } from "@/components/todos/event-line";
import { QuickInput } from "@/components/todos/quick-input";
import { FilesChip } from "@/components/todos/task-files";
import { PRIO_CHIP, PrioFlag, ProjectChip, TaskDetail, initials, type TodoTask } from "@/components/todos/todo-board";
import { LateBar, TodoSummary, matches, type SummaryFilter } from "@/components/todos/todo-summary";
import { useTasks } from "@/components/todos/use-tasks";
import { PRIORITY_LABEL, byPriority, RECURRENCE_LABEL, dueText, parseQuickAdd, type Recurrence } from "@/lib/todos";
import { intlLocale } from "@/lib/i18n/app";
import { addProjectTask, assignProjectTask, moveTask } from "@/server/actions/projects";
import { addTask, toggleTask, updateTask } from "@/server/actions/todos";
import type { ProjectChoice } from "@/server/projects";
import type { TeamActivity } from "@/server/todos";

export type DoneTask = TodoTask & { completedBy: string | null };
type Person = { id: string; name: string };
type Res = { ok: true; message?: string } | { ok: false; error: string };

/**
 * Qui fait quoi : une colonne par personne, plus une colonne pour ce qui n'est confié à personne.
 * On déplace une tâche d'une colonne à l'autre pour la confier — c'est le geste qu'on fait vraiment
 * quand on répartit le travail à deux devant un écran.
 */
export function TeamBoard({ open: tasks, done, subs, comments, activity, projects, team, today, me, listId }: { open: TodoTask[]; done: DoneTask[]; subs: TodoTask[]; comments: Record<string, number>; activity: TeamActivity[]; projects: ProjectChoice[] | null; team: Person[]; today: string; me: string; listId: string | null }) {
  const t = useT();
  const [list, apply] = useTasks(tasks);
  const [filter, setFilter] = useState<SummaryFilter>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [, start] = useTransition();

  const open = list.filter((x) => !x.completedAt);
  const who = (id: string | null) => (id === me ? t("Vous") : team.find((p) => p.id === id)?.name ?? "");
  const run = (show: () => void, fn: () => Promise<Res>, failed?: () => void) =>
    start(async () => {
      setErr(null);
      show();
      const r = await fn().catch((): Res => ({ ok: false, error: "Action impossible. Vérifiez votre connexion." }));
      if (!r.ok) { setErr(r.error); failed?.(); }
    });
  const give = (id: string, to: string) => {
    const task = list.find((x) => x.id === id);
    if (task && (task.assignee ?? "") !== to) run(() => apply({ id, set: { assignee: to || null } }), () => (task.project ? assignProjectTask(id, to || null) : updateTask(id, { assigneeId: to || null })));
  };
  const finish = (x: TodoTask) => run(() => { if (!x.recurrence) apply({ id: x.id, set: { completedAt: new Date().toISOString() } }); }, () => (x.project ? moveTask(x.id, "done") : toggleTask(x.id)));
  const add = (text: string, assignee: string | null, failed: () => void) => {
    const id = crypto.randomUUID();
    const q = parseQuickAdd(text, today, projects ?? [], team), project = projects?.find((p) => p.id === q.listId);
    run(
      () => apply({ add: { id, title: q.title, notes: null, dueDate: q.dueDate, dueTime: q.dueTime, priority: q.priority, recurrence: q.recurrence, listId: project ? null : listId, parentId: null, assignee: q.assigneeId ?? assignee, createdBy: me, completedAt: null, ...(project ? { project: { id: project.id, name: project.name, color: project.color } } : {}) } }),
      () => (project ? addProjectTask({ id, projectId: project.id, text, assigneeId: assignee }) : addTask({ id, text, assigneeId: assignee, listId })),
      failed,
    );
  };

  const all = [...list, ...done, ...subs];
  const shown = detail ? all.find((x) => x.id === detail) ?? null : null;
  const late = open.filter((x) => x.dueDate && x.dueDate < today && (x.assignee ?? x.createdBy) === me).length;
  // « À attribuer » d'abord : c'est ce qui attend une décision.
  const columns = [{ id: "", name: t("À attribuer") }, ...team];
  const time = (iso: string) => new Date(iso).toLocaleTimeString(intlLocale(t.locale), { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-4">
      <TodoSummary dues={open.map((x) => x.dueDate)} today={today} done={done.length} filter={filter} onFilter={setFilter} />
      <LateBar count={late} />
      {err ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{t(err)}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {columns.map((col) => {
          const mine = open.filter((x) => (x.assignee ?? "") === col.id);
          const finished = done.filter((x) => (x.assignee ?? "") === col.id);
          const items = filter === "done" ? [] : byPriority(mine.filter((x) => matches(x.dueDate, today, filter)));
          const lateHere = mine.filter((x) => x.dueDate && x.dueDate < today).length;
          const total = mine.length + finished.length;
          return (
            <section
              key={col.id || "none"}
              aria-label={col.id === me ? t("Vous") : col.name}
              onDragOver={(e) => { e.preventDefault(); setOver(col.id); }}
              onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); if (drag) give(drag, col.id); setDrag(null); }}
              className={cn("rounded-xl border border-border bg-surface p-3 transition-colors", over === col.id && "border-accent bg-accent-soft")}
            >
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold", col.id === me ? "bg-accent text-accent-foreground" : "bg-surface-muted")}>{col.id ? initials(col.name) : <UserRound className="size-4 text-muted" />}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-semibold">{col.id === me ? t("Vous") : col.name}</h2>
                  <p className="text-xs text-muted tabular-nums">{mine.length} {t("à faire")}{finished.length ? ` · ${finished.length} ${t(finished.length > 1 ? "terminées" : "terminée")}` : ""}{lateHere ? <span className="text-danger"> · {lateHere} {t("en retard")}</span> : null}</p>
                </div>
              </div>
              {finished.length ? <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-muted" role="img" aria-label={`${finished.length} / ${total}`}><div className="h-full rounded-full bg-success transition-[width]" style={{ width: `${(finished.length / total) * 100}%` }} /></div> : null}

              {items.length ? (
                <ul className="mt-3 space-y-2">
                  {items.map((x) => {
                    const kids = subs.filter((s) => s.parentId === x.id), isLate = !!x.dueDate && x.dueDate < today;
                    return (
                      <li
                        key={x.id}
                        draggable
                        onDragStart={() => setDrag(x.id)}
                        onDragEnd={() => { setDrag(null); setOver(null); }}
                        className={cn("flex cursor-grab items-start gap-1 rounded-lg border border-border bg-surface-muted py-1.5 pr-2.5 active:cursor-grabbing", drag === x.id && "opacity-50")}
                      >
                        <button type="button" onClick={() => finish(x)} aria-label={`${t("Terminer")} « ${x.title} »`} className="group flex size-9 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent">
                          <span className="flex size-5 items-center justify-center rounded-full border-2 border-border-strong bg-surface group-hover:border-accent"><Check className="size-3 text-accent opacity-0 group-hover:opacity-100" aria-hidden="true" /></span>
                        </button>
                        <div className="min-w-0 flex-1 py-1.5">
                          {x.project ? <Link href={`/app/projets/${x.project.id}?tache=${x.id}`} draggable={false} className="block text-sm break-words hover:underline focus-visible:outline-2 focus-visible:outline-accent">{x.title}</Link> : <button type="button" onClick={() => setDetail(x.id)} className="block w-full text-left text-sm break-words hover:underline focus-visible:outline-2 focus-visible:outline-accent">{x.title}</button>}
                          {x.notes ? <p className="mt-0.5 line-clamp-2 text-xs text-muted">{x.notes}</p> : null}
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted empty:hidden">
                            {x.dueDate ? <span className={cn("inline-flex items-center gap-1", isLate && "text-danger")}><CalendarClock className="size-3.5" aria-hidden="true" />{t(dueText(x.dueDate, today))}{x.dueTime ? ` ${x.dueTime}` : ""}</span> : null}
                            {x.priority < 4 ? <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", PRIO_CHIP[x.priority])}><PrioFlag p={x.priority} className="size-3" />{t(PRIORITY_LABEL[x.priority]!)}</span> : null}
                            {x.recurrence ? <span className="inline-flex items-center gap-1"><Repeat className="size-3.5" aria-hidden="true" />{t(RECURRENCE_LABEL[x.recurrence as Recurrence])}</span> : null}
                            <FilesChip n={x.files} />
                            {kids.length ? <span className="inline-flex items-center gap-1 tabular-nums"><ListChecks className="size-3.5" aria-label={t("Sous-tâches")} />{kids.filter((s) => s.completedAt).length}/{kids.length}</span> : null}
                            {comments[x.id] ? <span className="inline-flex items-center gap-1 tabular-nums"><MessageSquare className="size-3.5" aria-label={t("Messages")} />{comments[x.id]}</span> : null}
                            {x.project ? <ProjectChip p={x.project} /> : null}
                            {x.createdBy && x.createdBy !== x.assignee && x.createdBy !== me && who(x.createdBy) ? <span>{t("par")} {who(x.createdBy)}</span> : null}
                          </p>
                          <label className="sr-only" htmlFor={`give-${x.id}`}>{t("Confier à")}</label>
                          <select id={`give-${x.id}`} value={x.assignee ?? ""} onChange={(e) => give(x.id, e.target.value)} className="mt-2 h-10 w-full rounded-lg border border-border bg-surface px-2 text-sm pointer-fine:hidden">
                            <option value="">{t("À attribuer")}</option>
                            {team.map((p) => <option key={p.id} value={p.id}>{p.id === me ? t("Vous") : p.name}</option>)}
                          </select>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              {filter === null || filter === "done" ? <Finished items={finished} open={filter === "done"} onOpen={setDetail} who={who} /> : null}
              {filter === null ? <AddTo assigneeId={col.id || null} name={col.id === me ? t("Vous") : col.name} team={team} projects={projects ?? []} onAdd={add} /> : !items.length && !(filter === "done" && finished.length) ? <p className="mt-3 text-sm text-muted">{t("Rien ici.")}</p> : null}
            </section>
          );
        })}
      </div>

      {activity.length ? (
        <section aria-labelledby="todo-activity" className="rounded-xl border border-border bg-surface p-4">
          <h2 id="todo-activity" className="flex items-center gap-2 text-sm font-semibold"><History className="size-4 text-muted" aria-hidden="true" />{t("Derniers changements")}</h2>
          <ul className="mt-2 divide-y divide-border">
            {activity.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => setDetail(e.taskId)} disabled={!all.some((x) => x.id === e.taskId)} className="flex min-h-11 w-full flex-wrap items-baseline gap-x-2 py-2 text-left text-sm enabled:hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent sm:flex-nowrap">
                  <span className="min-w-0 flex-1 break-words"><span className="font-medium">{e.author || t("Quelqu'un")}</span> <span className="text-muted">{eventLine(e, t, team)} ·</span> {e.title}{e.kind === "comment" && e.body ? <span className="block truncate text-muted">« {e.body} »</span> : null}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">{shortDay(e.at, t)} {time(e.at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {shown ? <TaskDetail key={shown.id} task={shown} subs={subs.filter((s) => s.parentId === shown.id)} projects={projects} team={team} today={today} onClose={() => setDetail(null)} onOpen={setDetail} /> : null}
    </div>
  );
}

/** Ce que la personne a terminé depuis 7 jours, replié pour laisser la place au travail à faire. */
function Finished({ items, open, onOpen, who }: { items: DoneTask[]; open: boolean; onOpen: (id: string) => void; who: (id: string | null) => string }) {
  const t = useT();
  if (!items.length) return null;
  return (
    <details key={String(open)} open={open} className="mt-3 text-sm">
      <summary className="cursor-pointer rounded py-1.5 text-xs font-medium text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent">{t("Terminées depuis 7 jours")} ({items.length})</summary>
      <ul className="mt-1 space-y-1">
        {items.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => onOpen(x.id)} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">
              <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words text-muted"><span className="line-through">{x.title}</span><span className="block text-xs">{x.completedAt ? shortDay(x.completedAt, t) : ""}{x.completedBy && x.completedBy !== x.assignee ? ` · ${t("par")} ${who(x.completedBy)}` : ""}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Ajout direct dans une colonne : la tâche s'affiche tout de suite et le champ se vide, pour en enchaîner plusieurs. */
function AddTo({ assigneeId, name, team, projects, onAdd }: { assigneeId: string | null; name: string; team: Person[]; projects: Person[]; onAdd: (text: string, assignee: string | null, failed: () => void) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    // Refusée ou hors connexion : le texte revient, sauf si la personne a déjà commencé la suivante.
    onAdd(value, assigneeId, () => setText((now) => now || value));
    input.current?.focus();
  };
  return (
    <form onSubmit={submit} className="mt-3">
      <div className="flex items-center gap-1 rounded-lg border border-dashed border-border pl-2.5 focus-within:border-solid focus-within:border-accent">
        <QuickInput
          inputRef={input}
          value={text}
          onValue={setText}
          people={team}
          projects={projects}
          maxLength={500}
          autoComplete="off"
          enterKeyHint="done"
          aria-label={`${t("Ajouter une tâche")} : ${name}`}
          placeholder={t("Ajouter une tâche…")}
          className="h-11 min-w-0 bg-transparent text-base outline-none placeholder:text-muted sm:h-10 sm:text-sm"
        />
        <button type="submit" disabled={!text.trim()} aria-label={t("Ajouter")} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-accent hover:bg-surface-muted disabled:cursor-not-allowed disabled:text-muted sm:size-10"><Plus className="size-4" aria-hidden="true" /></button>
      </div>
    </form>
  );
}
