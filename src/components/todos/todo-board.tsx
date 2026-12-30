"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Check, Flag, FolderKanban, ListChecks, Lock, Paperclip, Plus, Repeat, Trash2, UserPlus, UserRound, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { PRIORITY_LABEL, byPriority, RECURRENCE_LABEL, dueLabel, dueText, addDays, parseQuickAdd, withoutMention, type Recurrence } from "@/lib/todos";
import { colorClass } from "@/lib/projects";
import { addProjectTask, assignProjectTask, moveTask, setTaskPriority } from "@/server/actions/projects";
import type { ProjectChoice } from "@/server/projects";
import { ProjectDialog } from "@/components/projects/project-form";
import { addTask, deleteTask, moveToProject, toggleTask, updateTask } from "@/server/actions/todos";
import { useT } from "@/components/app-locale";
import { QuickInput } from "@/components/todos/quick-input";
import { PickMenu, type PickOption } from "@/components/todos/pick-menu";
import { LateBar, TodoSummary, type SummaryFilter } from "@/components/todos/todo-summary";
import { TodoFilters } from "@/components/todos/todo-filters";
import { DraftFiles, FileButton, FilesChip, TaskFiles, filesIn, sendFiles } from "@/components/todos/task-files";
import { filterCount, filtersFromQuery, filtersToQuery, matchesFilters, type TaskFilters } from "@/lib/task-filters";
import { MAX_TASK_FILES } from "@/lib/task-files";
import { useTasks } from "@/components/todos/use-tasks";
import { TaskThread } from "@/components/todos/task-thread";

export type TodoTask = { id: string; title: string; notes: string | null; dueDate: string | null; dueTime: string | null; priority: number; recurrence: string | null; listId: string | null; parentId: string | null; assignee: string | null; createdBy: string | null; completedAt: string | null; /** Nombre de fichiers joints. */ files?: number; /** Tâche d'un projet : elle s'ouvre dans son projet. */ project?: { id: string; name: string; color: string } };
type Person = { id: string; name: string };
type Res = { ok: boolean; message?: string; error?: string; id?: string };

const PRIO_RING: Record<number, string> = { 1: "border-danger text-danger", 2: "border-warning text-warning", 3: "border-border-strong text-muted", 4: "border-border-strong text-muted" };
const PRIO_FILL: Record<number, string> = { 1: "bg-red-600", 2: "bg-orange-500", 3: "bg-muted", 4: "bg-muted" };
/** Priorité d'une tâche : couleur et drapeau, jamais la couleur seule (le mot est toujours écrit). */
export const PRIO_CHIP: Record<number, string> = { 1: "bg-danger-soft text-danger", 2: "bg-warning-soft text-warning", 3: "bg-surface-muted text-muted" };
const PRIO_TEXT: Record<number, string> = { 1: "text-danger", 2: "text-warning", 3: "text-muted", 4: "text-muted" };
export const PrioFlag = ({ p, className }: { p: number; className?: string }) => <Flag className={cn("size-4 shrink-0", PRIO_TEXT[p], p < 3 && "fill-current", className)} aria-hidden="true" />;
export const initials = (n: string) => n.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();

/** Le projet d'une tâche, à toucher pour l'ouvrir. */
export const ProjectChip = ({ p }: { p: NonNullable<TodoTask["project"]> }) => <span className="inline-flex items-center gap-1.5"><FolderKanban className="size-3.5 shrink-0" aria-hidden="true" /><span className={cn("size-2 shrink-0 rounded-full", colorClass(p.color))} aria-hidden="true" /><span className="break-words">{p.name}</span></span>;

const Face = ({ name, me }: { name: string; me: boolean }) => <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", me ? "bg-accent text-accent-foreground" : "bg-surface-muted text-text ring-1 ring-border-strong")}>{initials(name)}</span>;

/** « Mes tâches » : ajout rapide, rangement par urgence et détail. `projects` : null quand la personne n'a pas les projets. */
export function TodoBoard({ title, tasks: served, given = [], doneWeek, subs, projects, team, guests = [], today, me, showDone }: { /** Invités de mes projets : seulement pour écrire leur nom. */ guests?: Person[]; title: string; tasks: TodoTask[]; /** Tâches que j'ai confiées à d'autres. */ given?: TodoTask[]; doneWeek: number; subs: TodoTask[]; projects: ProjectChoice[] | null; team: Person[]; today: string; me: string; showDone: boolean }) {
  const t = useT();
  const router = useRouter();
  const [tasks, apply] = useTasks(served);
  const query = useSearchParams();
  const [filters, setFilters] = useState<TaskFilters>(() => filtersFromQuery(query));
  // « Terminées » se regarde seule : les autres chiffres du résumé sont des filtres de date.
  const [onlyDone, setOnlyDone] = useState(false);
  const show = (f: TaskFilters) => { setFilters(f); window.history.replaceState(null, "", filtersToQuery(f, showDone)); };
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const pickFiles = (list: File[]) => { setMsg(list.length + files.length > MAX_TASK_FILES ? { ok: false, text: `${MAX_TASK_FILES} fichiers maximum par tâche.` } : null); setFiles((x) => [...x, ...list].slice(0, MAX_TASK_FILES)); };
  const [text, setText] = useState("");
  // Projet de la nouvelle tâche (chaîne vide : aucun, la tâche ne se voit que par les personnes concernées).
  const [dest, setDest] = useState("");
  // À qui : moi par défaut. Vide = à attribuer (seulement dans un projet).
  const [person, setPerson] = useState<string>(me);
  const [due, setDue] = useState<string | null>(null);
  // Choisie avec le bouton, elle passe avant le mot écrit dans la tâche.
  const [prio, setPrio] = useState<number | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  const [, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  // « Créer › Une tâche » : le curseur est déjà dans le champ.
  const asked = query.get("nouvelle");
  useEffect(() => { if (asked) input.current?.focus(); }, [asked]);
  const preview = useMemo(() => (text.trim() ? parseQuickAdd(text, today, projects ?? [], team) : null), [text, today, projects, team]);
  const byId = new Map((projects ?? []).map((p) => [p.id, p] as const));
  const who = new Map([...guests, ...team].map((p) => [p.id, p.name] as const));
  const subsOf = (id: string) => subs.filter((s) => s.parentId === id);
  const run = (fn: () => Promise<Res>, after?: (r: Res) => void) =>
    start(async () => {
      const r: Res = await fn().catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      if (!r.ok || r.message) setMsg({ ok: r.ok, text: r.ok ? r.message! : (r.error ?? t("Action impossible.")) });
      if (r.ok) after?.(r);
    });
  const toggle = (tp: TodoTask) => {
    setOptimistic((o) => ({ ...o, [tp.id]: !tp.completedAt }));
    run(() => (tp.project ? moveTask(tp.id, tp.completedAt || optimistic[tp.id] ? "todo" : "done") : toggleTask(tp.id)), () => setTimeout(() => setOptimistic((o) => { const n = { ...o }; delete n[tp.id]; return n; }), 600));
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setMsg(null);
    setText("");
    const id = crypto.randomUUID(), value = text, q = parseQuickAdd(text, today, projects ?? [], team);
    const project = byId.get(q.listId ?? dest);
    // Sans projet, « pour moi » reste une tâche privée, sans mention de personne.
    const assignee = q.assigneeId ?? (person === me && !project ? null : person || null);
    const dueDate = q.dueDate ?? due;
    const here = !assignee || assignee === me;
    setPerson(me);
    setDue(null);
    setPrio(null);
    const attached = files;
    setFiles([]);
    const priority = prio ?? q.priority;
    start(async () => {
      // Affichée tout de suite ; si l'envoi échoue, elle disparaît et le texte revient dans le champ.
      const fresh: TodoTask = { id, title: q.title, notes: null, dueDate, dueTime: q.dueTime, priority, recurrence: q.recurrence, listId: null, parentId: null, assignee, createdBy: me, completedAt: null, files: attached.length, ...(project ? { project: { id: project.id, name: project.name, color: project.color } } : {}) };
      if (here) apply({ add: fresh });
      const r: Res = await (project ? addProjectTask({ id, projectId: project.id, text: value, assigneeId: assignee, dueDate: due, priority }) : addTask({ id, text: value, assigneeId: assignee, dueDate: due, priority })).catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      if (!r.ok) { setMsg({ ok: false, text: r.error ?? t("Action impossible.") }); setText((now) => now || value); setFiles((now) => (now.length ? now : attached)); return; }
      let bad: string | null = null;
      if (attached.length) { setSending(true); bad = await sendFiles(project ? "project" : "todo", id, attached, t); setSending(false); }
      if (bad) setMsg({ ok: false, text: `${t("La tâche est ajoutée, mais un fichier manque.")} ${bad}` });
      else if (assignee && assignee !== me && who.get(assignee)) setMsg({ ok: true, text: t("Tâche confiée à {name}.", { name: who.get(assignee)! }) });
      else if (onlyDone || !matchesFilters(fresh, filters, today)) setMsg({ ok: true, text: t("Tâche ajoutée. Vos filtres la masquent pour l'instant.") });
    });
  };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "q" && !open && !newProject && document.activeElement === document.body) { e.preventDefault(); input.current?.focus(); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open, newProject]);

  // Ce qui est écrit dans le texte passe en premier, comme à l'enregistrement ; les boutons le montrent.
  const chosen = { project: preview?.listId ?? dest, person: preview?.assigneeId ?? person, due: preview?.dueDate ?? due, prio: prio ?? preview?.priority ?? 4 };
  const prioOptions: PickOption[] = [1, 2, 4, 3].map((p) => ({ id: String(p), label: t(PRIORITY_LABEL[p]!), lead: <PrioFlag p={p} /> }));
  const people: PickOption[] = [...team].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((p) => ({ id: p.id, label: p.id === me ? t("Moi") : p.name, lead: <Face name={p.name} me={p.id === me} /> }));
  const nobody: PickOption = { id: "", label: t("À attribuer"), hint: t("Quelqu'un la prendra plus tard"), lead: <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-muted"><UserRound className="size-4 text-muted" aria-hidden="true" /></span> };
  const projectOptions: PickOption[] = [{ id: "", label: t("Aucun projet"), lead: <span className="size-3 shrink-0 rounded-full border-2 border-border-strong" aria-hidden="true" /> }, ...(projects ?? []).map((p) => ({ id: p.id, label: p.name, lead: <span className={cn("size-3 shrink-0 rounded-full", colorClass(p.color))} aria-hidden="true" /> }))];
  /** Un projet réservé à certaines personnes ne se confie qu'à elles. */
  const peopleFor = (projectId: string | undefined) => { const only = projectId ? byId.get(projectId)?.people : null; return only ? people.filter((p) => only.includes(p.id)) : people; };
  const change = (tp: TodoTask, set: { assignee?: string | null; priority?: number }) => {
    setMsg(null);
    start(async () => {
      apply({ id: tp.id, set });
      const r: Res = await (tp.project
        ? set.priority !== undefined ? setTaskPriority(tp.id, set.priority) : assignProjectTask(tp.id, set.assignee ?? null)
        : updateTask(tp.id, { ...(set.assignee !== undefined ? { assigneeId: set.assignee } : {}), ...(set.priority !== undefined ? { priority: set.priority } : {}) })
      ).catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      if (!r.ok) setMsg({ ok: false, text: r.error ?? t("Action impossible.") });
      else if (set.assignee && set.assignee !== me) setMsg({ ok: true, text: t("Tâche confiée à {name}.", { name: who.get(set.assignee) ?? "" }) });
    });
  };
  const store = (tp: TodoTask, projectId: string) => {
    const p = byId.get(projectId);
    if (!p) return;
    setMsg(null);
    start(async () => {
      apply({ id: tp.id, set: { project: { id: p.id, name: p.name, color: p.color } } });
      const r: Res = await moveToProject(tp.id, projectId).catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      setMsg({ ok: r.ok, text: r.ok ? r.message! : (r.error ?? t("Action impossible.")) });
    });
  };
  const colleague = (close: () => void) => team.length > 1 ? null : <Link href="/app/equipe" onClick={close} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-accent hover:bg-surface-muted"><Plus className="size-4" aria-hidden="true" />{t("Ajouter un collègue")}</Link>;
  const chosenProject = chosen.project ? byId.get(chosen.project) : undefined;
  const pill = (on: boolean) => cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-1.5 text-left text-sm font-medium transition-colors", on ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");

  const done = (tp: TodoTask) => optimistic[tp.id] ?? !!tp.completedAt;
  const groups: { key: string; label: string; items: TodoTask[] }[] = [];
  // Une seule page, rangée par urgence : « Aujourd'hui », « À venir » et « Boîte de réception » montraient les mêmes tâches trois fois.
  groups.push(
    { key: "late", label: t("En retard"), items: byPriority(tasks.filter((tp) => tp.dueDate && tp.dueDate < today)) },
    { key: "today", label: t("Aujourd'hui"), items: byPriority(tasks.filter((tp) => tp.dueDate === today)) },
    { key: "next", label: t("À venir"), items: tasks.filter((tp) => tp.dueDate && tp.dueDate > today) },
    { key: "none", label: t("Sans date"), items: byPriority(tasks.filter((tp) => !tp.dueDate)) },
  );
  if (given.length) groups.push({ key: "given", label: t("Confiées à d'autres"), items: given });
  const fits = (tp: TodoTask) => matchesFilters(tp, filters, today);
  const filtered = filterCount(filters) > 0;
  const shown = onlyDone ? [{ key: "done", label: "", items: tasks.filter((tp) => done(tp) && matchesFilters(tp, { ...filters, when: [] }, today)) }] : !filtered ? groups : groups.map((g) => ({ ...g, items: g.items.filter(fits) }));
  const openMine = tasks.filter((tp) => !done(tp));
  // Un chiffre du résumé allumé = ce seul filtre de date.
  const tile: SummaryFilter = onlyDone ? "done" : filters.when.length === 1 && ["late", "today", "week", "none"].includes(filters.when[0]!) ? (filters.when[0] as SummaryFilter) : null;
  const seen = [...tasks, ...given];
  const inUse = projects ? [...new Map(seen.flatMap((tp) => (tp.project ? [[tp.project.id, tp.project] as const] : []))).values()].sort((a, b) => a.name.localeCompare(b.name)) : null;
  const openTask = [...tasks, ...given].find((tp) => tp.id === open) ?? subs.find((tp) => tp.id === open) ?? null;
  const total = openMine.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <span className="text-sm text-muted tabular-nums">{total} tâche{total > 1 ? "s" : ""}</span>
        <div className="ml-auto flex gap-2">
          <Link href={filtersToQuery(filters, !showDone)} onClick={() => setOnlyDone(false)} className="inline-flex h-9 items-center rounded-lg px-3 text-sm text-muted hover:bg-surface-muted hover:text-text">{showDone ? t("Masquer les terminées") : t("Afficher les terminées")}</Link>
        </div>
      </div>

      <TodoSummary dues={openMine.map((tp) => tp.dueDate)} today={today} done={doneWeek} filter={tile} onFilter={(f) => { setOnlyDone(f === "done"); if (f === "done") router.push(filtersToQuery(filters, true), { scroll: false }); else show({ ...filters, when: f ? [f] : [] }); }} /><LateBar count={openMine.filter((tp) => tp.dueDate && tp.dueDate < today).length} />

      <form
        onSubmit={add}
        onPaste={(e) => { const f = filesIn(e.clipboardData); if (f.length) { e.preventDefault(); pickFiles(f); } }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
        onDrop={(e) => { const f = filesIn(e.dataTransfer); if (f.length) { e.preventDefault(); pickFiles(f); } }}
        className="rounded-xl border border-border bg-surface p-3 shadow-sm focus-within:border-accent"
      >
        <label htmlFor="todo-add" className="sr-only">{t("Ajouter une tâche")}</label>
        {/* Sur téléphone, « Ajouter » vient en dernier : on écrit, on choisit, on ajoute. */}
        <div className="flex flex-wrap items-center gap-2">
          <Plus className="size-5 shrink-0 text-accent" aria-hidden="true" />
          <QuickInput inputRef={input} id="todo-add" value={text} onValue={setText} people={team} projects={projects ?? []} maxLength={500} autoComplete="off" placeholder={t("Ajouter une tâche…")} className="h-10 min-w-0 bg-transparent text-base outline-none placeholder:text-muted sm:text-sm" />
          <Button type="submit" size="sm" className="max-sm:hidden" disabled={!text.trim()}>{t("Ajouter")}</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PickMenu label={`${t("Pour qui ?")} ${chosen.person === me ? t("Moi") : who.get(chosen.person) ?? t("À attribuer")}`} title={t("Pour qui ?")} value={chosen.person} options={chosen.project ? [...peopleFor(chosen.project), nobody] : people} footer={team.length > 1 ? undefined : colleague} className={pill(!!chosen.person && chosen.person !== me)} onPick={(id) => { setText((x) => (preview?.assigneeId ? withoutMention(x, "@", team) : x)); setPerson(id); }}>
            <UserRound className="size-4 shrink-0" aria-hidden="true" />{chosen.person === me ? t("Pour moi") : who.get(chosen.person) ?? t("À attribuer")}
          </PickMenu>
          {projects ? <PickMenu
            label={`${t("Dans quel projet ?")} ${chosenProject?.name ?? t("Aucun projet")}`}
            title={t("Dans quel projet ?")}
            value={chosen.project}
            options={projectOptions}
            className={pill(!!chosenProject)}
            onPick={(id) => { setText((x) => (preview?.listId ? withoutMention(x, "#", projects) : x)); setDest(id); const only = byId.get(id)?.people; if ((!id && !person) || (only && person && !only.includes(person))) setPerson(me); }}
            footer={(close) => <button type="button" onClick={() => { close(); setNewProject(true); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-accent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><Plus className="size-4" aria-hidden="true" />{t("Nouveau projet")}</button>}
          >
            {chosenProject ? <span className={cn("size-3 shrink-0 rounded-full", colorClass(chosenProject.color))} aria-hidden="true" /> : <FolderKanban className="size-4 shrink-0" aria-hidden="true" />}{chosenProject?.name ?? t("Projet")}
          </PickMenu> : null}
          <PickMenu
            label={`${t("Pour quand ?")} ${chosen.due ? dueLabel(chosen.due, today).text : t("Sans date")}`}
            title={t("Pour quand ?")}
            value={chosen.due ?? ""}
            options={preview?.dueDate ? [{ id: preview.dueDate, label: dueLabel(preview.dueDate, today).text, hint: t("Écrit dans la tâche") }] : [{ id: today, label: t("Aujourd'hui") }, { id: addDays(today, 1), label: t("Demain") }, { id: addDays(today, 7), label: t("Dans une semaine") }, { id: "", label: t("Sans date") }]}
            className={pill(!!chosen.due)}
            onPick={(id) => { if (!preview?.dueDate) setDue(id || null); }}
            footer={preview?.dueDate ? undefined : (close) => <label className="block px-3 py-2 text-sm font-medium">{t("Autre date")}<input type="date" min={today} value={due ?? ""} onChange={(e) => { setDue(e.target.value || null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); close(); } }} className="mt-1.5 h-11 w-full rounded-xl border border-border-strong bg-surface px-3 text-base sm:text-sm" /></label>}
          >
            <CalendarDays className="size-4 shrink-0" aria-hidden="true" />{chosen.due ? `${dueLabel(chosen.due, today).text}${preview?.dueTime ? ` ${preview.dueTime}` : ""}` : t("Date")}
          </PickMenu>
          <PickMenu label={`${t("Quelle priorité ?")} ${t(PRIORITY_LABEL[chosen.prio]!)}`} title={t("Quelle priorité ?")} value={String(chosen.prio)} options={prioOptions} onPick={(id) => setPrio(Number(id))} className={cn(pill(false), chosen.prio < 4 && cn("border-transparent", PRIO_CHIP[chosen.prio]))}>
            <PrioFlag p={chosen.prio} className={chosen.prio === 4 ? "text-current" : undefined} />{chosen.prio === 4 ? t("Priorité") : t(PRIORITY_LABEL[chosen.prio]!)}
          </PickMenu>
          <FileButton onFiles={pickFiles} className={pill(!!files.length)}><Paperclip className="size-4 shrink-0" aria-hidden="true" />{t("Fichier")}</FileButton>
          {preview?.recurrence ? <span className="inline-flex items-center gap-1.5 px-1 text-sm text-muted"><Repeat className="size-4" aria-hidden="true" />{RECURRENCE_LABEL[preview.recurrence]}</span> : null}
        </div>
        {files.length ? <div className="mt-3"><DraftFiles files={files} onRemove={(i) => setFiles((x) => x.filter((_, k) => k !== i))} /></div> : null}
        <p className="mt-3 flex items-center gap-1.5 text-sm text-muted">
          {chosenProject && (chosenProject.visibility !== "private" || chosenProject.guests) ? <Users className="size-4 shrink-0" aria-hidden="true" /> : <Lock className="size-4 shrink-0" aria-hidden="true" />}
          <span>{chosenProject?.visibility === "team" ? t("Toute l'équipe la voit.") : chosenProject?.visibility === "members" || chosenProject?.guests ? t("Les personnes de ce projet la voient.") : chosen.person && chosen.person !== me ? t("Vous et la personne choisie la voyez.") : t("Elle n'est visible que par vous.")}<span className="max-sm:hidden"> {t(projects ? "Vous pouvez aussi tout écrire : « Appeler Marc demain 14h urgent #projet @prénom »." : "Vous pouvez aussi tout écrire : « Appeler Marc demain 14h urgent @prénom ».")}</span></span>
        </p>
        <Button type="submit" className="mt-3 w-full sm:hidden" disabled={!text.trim()}>{t("Ajouter")}</Button>
      </form>
      {sending ? <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm" role="status">{t("Envoi des fichiers…")}</p> : null}
      {msg ? <p className={cn("rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

      {seen.length ? <TodoFilters value={filters} onChange={(f) => { setOnlyDone(false); show(f); }} shown={shown.reduce((n, g) => n + g.items.length, 0)} today={today} projects={inUse} people={team.length > 1 ? [...people, { ...nobody, id: "none", hint: undefined }] : []} withFiles={seen.some((tp) => tp.files)} /> : null}

      {!tasks.length && !given.length && !tile ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <ListChecks className="mx-auto size-10 text-muted" aria-hidden="true" />
          <p className="mt-3 font-medium">{t("Aucune tâche")}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{t("Saisissez une tâche ci-dessus. Astuce : la touche Q place le curseur dans le champ.")}</p>
        </div>
      ) : !shown.some((g) => g.items.length) ? <p className="py-6 text-center text-sm text-muted">{t(filtered ? "Aucune tâche ne correspond à ces filtres." : "Rien ici.")}</p> : shown.map((g) => g.items.length ? (
        <section key={g.key} aria-label={g.label || title} className="sky:rounded-xl sky:bg-surface sky:px-4 sky:pt-4 sky:pb-2 sky:sm:px-5">
          {g.label ? <h2 className={cn("mb-1 border-b border-border pb-1 text-sm font-semibold first-letter:uppercase", g.key === "late" && "text-danger")}>{t(g.label)}</h2> : null}
          <ul>
            {g.items.map((tp) => {
              const sub = subsOf(tp.id);
              const due = tp.dueDate ? dueLabel(tp.dueDate, today) : null;
              const isDone = done(tp);
              return (
                <li key={tp.id} className="group flex items-start gap-3 border-b border-border/60 py-2.5">
                  <button type="button" onClick={() => toggle(tp)} aria-label={t(isDone ? "Rouvrir « {titre} »" : "Terminer « {titre} »", { titre: tp.title })} aria-pressed={isDone} className={cn("relative mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors after:absolute after:-inset-3 sky:max-sm:size-6", PRIO_RING[tp.priority] ?? PRIO_RING[4], isDone && cn(PRIO_FILL[tp.priority], "border-transparent text-white"))}>
                    <Check className={cn("size-3", isDone ? "opacity-100" : "opacity-0 group-hover:opacity-60")} aria-hidden="true" />
                  </button>
                  <Open task={tp} onOpen={setOpen}>
                    <span className={cn("block text-sm", isDone && "text-muted line-through")}>{t(tp.title)}</span>
                    {tp.notes ? <span className="block truncate text-xs text-muted">{tp.notes}</span> : null}
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                      {tp.priority < 4 ? <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", PRIO_CHIP[tp.priority], isDone && "opacity-50")}><PrioFlag p={tp.priority} className="size-3" />{t(PRIORITY_LABEL[tp.priority]!)}</span> : null}
                      {due && tp.dueDate !== today ? <span className={cn("inline-flex items-center gap-1", due.late && !isDone && "text-danger")}><CalendarDays className="size-3.5" aria-hidden="true" />{t(dueText(tp.dueDate!, today))}{tp.dueTime ? ` ${tp.dueTime}` : ""}</span> : tp.dueTime ? <span>{tp.dueTime}</span> : null}
                      {tp.recurrence ? <Repeat className="size-3.5" aria-label={RECURRENCE_LABEL[tp.recurrence as Recurrence]} /> : null}
                      {sub.length ? <span className="inline-flex items-center gap-1"><ListChecks className="size-3.5" aria-hidden="true" />{sub.filter((s) => s.completedAt).length}/{sub.length}</span> : null}
                      <FilesChip n={tp.files} />
                      {tp.project ? <ProjectChip p={tp.project} /> : null}
                    </span>
                  </Open>
                  {tp.createdBy && tp.createdBy !== me && tp.assignee === me && who.get(tp.createdBy) ? <span className="hidden shrink-0 pt-1 text-xs text-muted sm:inline">{t("par")} {who.get(tp.createdBy)}</span> : null}
                  {/* Ranger dans un projet sans ouvrir la tâche. */}
                  {!tp.project && projects?.length ? (
                    <div className="max-sm:hidden">
                      <PickMenu align="right" label={t("Ranger dans un projet")} title={t("Dans quel projet ?")} value="" options={projectOptions.slice(1)} onPick={(id) => store(tp, id)} className="flex h-9 items-center gap-2 rounded-full px-3 text-sm text-muted opacity-0 transition-colors group-hover:opacity-100 hover:bg-surface-muted focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100">
                        <FolderKanban className="size-4 shrink-0" aria-hidden="true" />{t("Projet")}
                      </PickMenu>
                    </div>
                  ) : null}
                  <PickMenu align="right" label={`${t("Quelle priorité ?")} ${t(PRIORITY_LABEL[tp.priority] ?? PRIORITY_LABEL[4]!)}`} title={t("Quelle priorité ?")} value={String(tp.priority)} options={prioOptions} onPick={(id) => { if (Number(id) !== tp.priority) change(tp, { priority: Number(id) }); }} className="relative flex size-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-muted after:absolute after:-inset-1 after:-right-0">
                    <PrioFlag p={tp.priority} className="size-5" />
                  </PickMenu>
                  <PickMenu align="right" label={tp.assignee ? `${t("Confiée à")} ${who.get(tp.assignee) ?? t("un membre")}` : t("Confier à quelqu'un")} title={t("Pour qui ?")} value={tp.assignee ?? ""} options={[...peopleFor(tp.project?.id), { ...nobody, label: tp.project ? t("À attribuer") : t("Personne"), hint: undefined }]} footer={team.length > 1 ? undefined : colleague} onPick={(id) => { if (id !== (tp.assignee ?? "")) change(tp, { assignee: id || null }); }} className="relative flex size-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-muted after:absolute after:-inset-1">
                    {tp.assignee ? <Face name={who.get(tp.assignee) ?? "?"} me={tp.assignee === me} /> : <UserPlus className="size-5 text-muted" aria-hidden="true" />}
                  </PickMenu>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null)}

      {openTask ? <TaskDetail key={openTask.id} task={openTask} subs={subsOf(openTask.id)} projects={projects} team={team} today={today} onClose={() => setOpen(null)} onOpen={setOpen} /> : null}
      {newProject ? <ProjectDialog project={null} customers={[]} canManage={false} team={team} me={me} onCreated={(id) => setDest(id)} onClose={() => setNewProject(false)} onDone={() => { setNewProject(false); router.refresh(); }} /> : null}
    </div>
  );
}

/** La tâche d'un projet s'ouvre dans son projet, une tâche simple dans le panneau de droite. */
function Open({ task, onOpen, children }: { task: TodoTask; onOpen: (id: string) => void; children: React.ReactNode }) {
  const look = "min-w-0 flex-1 rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  return task.project ? <Link href={`/app/projets/${task.project.id}?tache=${task.id}`} className={look}>{children}</Link> : <button type="button" onClick={() => onOpen(task.id)} className={look}>{children}</button>;
}

export function TaskDetail({ task, subs, projects, team, today, onClose, onOpen }: { task: TodoTask; subs: TodoTask[]; projects: ProjectChoice[] | null; team: Person[]; today: string; onClose: () => void; onOpen: (id: string) => void }) {
  const t = useT();
  const [f, setF] = useState({ title: task.title, notes: task.notes ?? "" });
  const [sub, setSub] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const save = (patch: Parameters<typeof updateTask>[1]) => start(async () => { const r: Res = await updateTask(task.id, patch).catch(() => ({ ok: false, error: t("Enregistrement impossible.") })); setErr(r.ok ? null : (r.error ?? t("Enregistrement impossible."))); });
  const act = (fn: () => Promise<Res>, after?: () => void) => start(async () => { const r: Res = await fn().catch(() => ({ ok: false, error: t("Action impossible.") })); setErr(r.ok ? null : (r.error ?? t("Action impossible."))); if (r.ok) after?.(); });
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="td-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <div ref={ref} className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-surface shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border px-5 py-3">
          <h2 id="td-title" className="flex-1 font-semibold">{task.parentId ? "Sous-tâche" : "Tâche"}</h2>
          <button type="button" onClick={onClose} className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-muted" aria-label={t("Fermer")}><X className="size-5" aria-hidden="true" /></button>
        </div>
        <div className="space-y-4 p-5">
          <Field label="Titre" htmlFor="td-tp"><Input id="td-tp" value={f.title} maxLength={300} onChange={(e) => setF({ ...f, title: e.target.value })} onBlur={() => f.title.trim() && f.title !== task.title && save({ title: f.title })} /></Field>
          <Field label="Notes" htmlFor="td-n"><Textarea id="td-n" rows={3} value={f.notes} maxLength={5000} onChange={(e) => setF({ ...f, notes: e.target.value })} onBlur={() => f.notes !== (task.notes ?? "") && save({ notes: f.notes })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Échéance" htmlFor="td-d"><Input id="td-d" type="date" defaultValue={task.dueDate ?? ""} onChange={(e) => save({ dueDate: e.target.value || null })} /></Field>
            <Field label="Heure" htmlFor="td-h"><Input id="td-h" type="time" defaultValue={task.dueTime ?? ""} onChange={(e) => save({ dueTime: e.target.value || null })} /></Field>
            <Field label="Priorité" htmlFor="td-p"><Select id="td-p" defaultValue={task.priority} onChange={(e) => save({ priority: Number(e.target.value) })}>{[1, 2, 4, 3].map((p) => <option key={p} value={p}>{t(PRIORITY_LABEL[p]!)}</option>)}</Select></Field>
            {!task.parentId ? <Field label="Répéter" htmlFor="td-r"><Select id="td-r" defaultValue={task.recurrence ?? ""} onChange={(e) => save({ recurrence: (e.target.value || null) as Recurrence | null })}><option value="">Jamais</option>{Object.entries(RECURRENCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field> : <span />}
            <Field label={t("Confiée à")} htmlFor="td-a"><Select id="td-a" defaultValue={task.assignee ?? ""} onChange={(e) => save({ assigneeId: e.target.value || null })}><option value="">Personne</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            {!task.parentId && projects?.length ? <Field label={t("Projet")} htmlFor="td-l"><Select id="td-l" value="" disabled={pending} onChange={(e) => { const id = e.target.value; if (id) act(() => moveToProject(task.id, id), onClose); }}><option value="">{t("Aucun projet")}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field> : null}
          </div>
          {task.dueDate && task.dueDate < today && !task.completedAt ? <p className="text-sm text-danger">{t("En retard")} · {t(dueText(task.dueDate, today))}.</p> : null}
          {!task.parentId ? (
            <section aria-labelledby="td-subs" className="space-y-2">
              <h3 id="td-subs" className="text-sm font-semibold">Sous-tâches</h3>
              <ul className="space-y-1">
                {subs.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-sm">
                    <button type="button" onClick={() => act(() => toggleTask(s.id))} aria-pressed={!!s.completedAt} aria-label={s.completedAt ? `Rouvrir « ${s.title} »` : `Terminer « ${s.title} »`} className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border-2 border-border-strong", s.completedAt && "border-transparent bg-muted text-white")}>{s.completedAt ? <Check className="size-2.5" aria-hidden="true" /> : null}</button>
                    <button type="button" onClick={() => onOpen(s.id)} className={cn("flex-1 text-left hover:underline", s.completedAt && "text-muted line-through")}>{t(s.title)}</button>
                  </li>
                ))}
              </ul>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (sub.trim()) act(() => addTask({ text: sub, parentId: task.id }), () => setSub("")); }}>
                <label htmlFor="td-sub" className="sr-only">{t("Ajouter une sous-tâche")}</label>
                <Input id="td-sub" value={sub} onChange={(e) => setSub(e.target.value)} maxLength={500} placeholder={t("Ajouter une sous-tâche")} />
                <Button type="submit" size="sm" variant="secondary" disabled={!sub.trim() || pending}>{t("Ajouter")}</Button>
              </form>
            </section>
          ) : null}
          <TaskFiles kind="todo" taskId={task.id} />
          <TaskThread taskId={task.id} team={team} />
          {err ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{err}</p> : null}
          <div className="flex gap-2 border-tp border-border pt-4">
            <Button variant="secondary" disabled={pending} onClick={() => act(() => toggleTask(task.id), onClose)}>{task.completedAt ? "Rouvrir" : "Terminer"}</Button>
            <Button variant="ghost" className="ml-auto text-danger" icon={<Trash2 className="size-4" aria-hidden="true" />} disabled={pending} onClick={() => act(() => deleteTask(task.id), onClose)}>Supprimer</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
