"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, CalendarDays, Check, Flag, FolderKanban, Hash, ListChecks, Lock, Pencil, Plus, Repeat, Trash2, UserPlus, UserRound, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { LIST_COLORS, PRIORITY_LABEL, byPriority, RECURRENCE_LABEL, dueLabel, dueText, addDays, parseQuickAdd, withoutMention, type Recurrence } from "@/lib/todos";
import { colorClass } from "@/lib/projects";
import { moveTask } from "@/server/actions/projects";
import { addTask, archiveList, deleteTask, saveList, toggleTask, updateTask } from "@/server/actions/todos";
import { useT } from "@/components/app-locale";
import { QuickInput } from "@/components/todos/quick-input";
import { PickMenu, type PickOption } from "@/components/todos/pick-menu";
import { LateBar, TodoSummary, matches, type SummaryFilter } from "@/components/todos/todo-summary";
import { useTasks } from "@/components/todos/use-tasks";
import { TaskThread } from "@/components/todos/task-thread";

export type TodoTask = { id: string; title: string; notes: string | null; dueDate: string | null; dueTime: string | null; priority: number; recurrence: string | null; listId: string | null; parentId: string | null; assignee: string | null; createdBy: string | null; completedAt: string | null; /** Tâche d'un projet : elle s'ouvre dans son projet. */ project?: { id: string; name: string; color: string } };
export type TodoList = { id: string; name: string; color: string; visibility: string; createdBy: string | null; open: number; memberIds?: string[] };
type Person = { id: string; name: string };
type Res = { ok: boolean; message?: string; error?: string; id?: string };

export const DOT: Record<string, string> = { slate: "bg-slate-400", red: "bg-red-500", orange: "bg-orange-500", amber: "bg-amber-500", green: "bg-green-600", teal: "bg-teal-600", blue: "bg-blue-600", violet: "bg-violet-600", pink: "bg-pink-500" };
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

/** Vue de tâches (Mes tâches, une liste) avec ajout rapide et détail. */
export function TodoBoard({ title, view, tasks: served, given = [], doneWeek, subs, lists, team, today, me, list, canEditList, showDone }: { title: string; view: "mine" | "list"; tasks: TodoTask[]; /** Tâches que j'ai confiées à d'autres (« Mes tâches »). */ given?: TodoTask[]; doneWeek?: number | null; subs: TodoTask[]; lists: TodoList[]; team: Person[]; today: string; me: string; list?: TodoList; canEditList?: boolean; showDone: boolean }) {
  const t = useT();
  const router = useRouter();
  const [tasks, apply] = useTasks(served);
  const [filter, setFilter] = useState<SummaryFilter>(null);
  const [text, setText] = useState("");
  // Destination de la nouvelle tâche. « Pour moi » (chaîne vide) n'est visible que par soi ;
  // une liste d'équipe l'est par tout le monde. Le choix est devant les yeux au lieu d'être deviné.
  const [dest, setDest] = useState<string>(list?.id ?? "");
  // À qui : moi par défaut dans « Mes tâches », personne dans une liste partagée. Vide = à attribuer.
  const [person, setPerson] = useState<string>(list ? "" : me);
  const [due, setDue] = useState<string | null>(null);
  // Choisie avec le bouton, elle passe avant le mot écrit dans la tâche.
  const [prio, setPrio] = useState<number | null>(null);
  const [newList, setNewList] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editList, setEditList] = useState(false);
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  const [, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  // « Créer › Une tâche » : le curseur est déjà dans le champ.
  const asked = useSearchParams().get("nouvelle");
  useEffect(() => { if (asked) input.current?.focus(); }, [asked]);
  const preview = useMemo(() => (text.trim() ? parseQuickAdd(text, today, lists, team) : null), [text, today, lists, team]);
  const listName = new Map(lists.map((l) => [l.id, l] as const));
  const who = new Map(team.map((p) => [p.id, p.name] as const));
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
    const id = crypto.randomUUID(), value = text, q = parseQuickAdd(text, today, lists, team);
    const listId = q.listId ?? (dest || null);
    // Sans liste, « pour moi » reste une tâche privée, sans mention de personne.
    const assignee = q.assigneeId ?? (person === me && !listId ? null : person || null);
    const dueDate = q.dueDate ?? due;
    const here = list ? listId === list.id : !assignee || assignee === me;
    setPerson(list ? "" : me);
    setDue(null);
    setPrio(null);
    const priority = prio ?? q.priority;
    start(async () => {
      // Affichée tout de suite ; si l'envoi échoue, elle disparaît et le texte revient dans le champ.
      if (here) apply({ add: { id, title: q.title, notes: null, dueDate, dueTime: q.dueTime, priority, recurrence: q.recurrence, listId, parentId: null, assignee, createdBy: me, completedAt: null } });
      const r: Res = await addTask({ id, text: value, listId: dest || null, assigneeId: assignee, dueDate: due, priority }).catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      if (!r.ok) { setMsg({ ok: false, text: r.error ?? t("Action impossible.") }); setText((now) => now || value); }
      else if (assignee && assignee !== me && who.get(assignee)) setMsg({ ok: true, text: t("Tâche confiée à {name}.", { name: who.get(assignee)! }) });
    });
  };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "q" && !open && !editList && document.activeElement === document.body) { e.preventDefault(); input.current?.focus(); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open, editList]);

  // Ce qui est écrit dans le texte passe en premier, comme à l'enregistrement ; les boutons le montrent.
  const chosen = { list: preview?.listId ?? dest, person: preview?.assigneeId ?? person, due: preview?.dueDate ?? due, prio: prio ?? preview?.priority ?? 4 };
  const prioOptions: PickOption[] = [1, 2, 4, 3].map((p) => ({ id: String(p), label: t(PRIORITY_LABEL[p]!), lead: <PrioFlag p={p} /> }));
  const people: PickOption[] = [...team].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((p) => ({ id: p.id, label: p.id === me ? t("Moi") : p.name, lead: <Face name={p.name} me={p.id === me} /> }));
  const nobody: PickOption = { id: "", label: t("À attribuer"), hint: t("Quelqu'un la prendra plus tard"), lead: <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-muted"><UserRound className="size-4 text-muted" aria-hidden="true" /></span> };
  const listOptions: PickOption[] = [{ id: "", label: t("Aucune liste"), lead: <span className="size-3 shrink-0 rounded-full border-2 border-border-strong" aria-hidden="true" /> }, ...lists.map((l) => ({ id: l.id, label: l.name, lead: <span className={cn("size-3 shrink-0 rounded-full", DOT[l.color] ?? DOT.slate)} aria-hidden="true" /> }))];
  const change = (tp: TodoTask, set: { assignee?: string | null; listId?: string | null; priority?: number }) => {
    setMsg(null);
    start(async () => {
      apply({ id: tp.id, set });
      const r: Res = await updateTask(tp.id, { ...(set.assignee !== undefined ? { assigneeId: set.assignee } : {}), ...(set.listId !== undefined ? { listId: set.listId } : {}), ...(set.priority !== undefined ? { priority: set.priority } : {}) }).catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      if (!r.ok) setMsg({ ok: false, text: r.error ?? t("Action impossible.") });
      else if (set.assignee && set.assignee !== me) setMsg({ ok: true, text: t("Tâche confiée à {name}.", { name: who.get(set.assignee) ?? "" }) });
    });
  };
  const colleague = (close: () => void) => team.length > 1 ? null : <Link href="/app/equipe" onClick={close} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-accent hover:bg-surface-muted"><Plus className="size-4" aria-hidden="true" />{t("Ajouter un collègue")}</Link>;
  const chosenList = chosen.list ? listName.get(chosen.list) : undefined;
  const pill = (on: boolean) => cn("inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 py-1.5 text-left text-sm font-medium transition-colors", on ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");

  const done = (tp: TodoTask) => optimistic[tp.id] ?? !!tp.completedAt;
  const groups: { key: string; label: string; items: TodoTask[] }[] = [];
  if (view === "mine") {
    // Une seule page, rangée par urgence : « Aujourd'hui », « À venir » et « Boîte de réception » montraient les mêmes tâches trois fois.
    groups.push(
      { key: "late", label: t("En retard"), items: byPriority(tasks.filter((tp) => tp.dueDate && tp.dueDate < today)) },
      { key: "today", label: t("Aujourd'hui"), items: byPriority(tasks.filter((tp) => tp.dueDate === today)) },
      { key: "next", label: t("À venir"), items: tasks.filter((tp) => tp.dueDate && tp.dueDate > today) },
      { key: "none", label: t("Sans date"), items: byPriority(tasks.filter((tp) => !tp.dueDate)) },
    );
    if (given.length) groups.push({ key: "given", label: t("Confiées à d'autres"), items: given });
  } else groups.push({ key: "all", label: "", items: byPriority(tasks) });
  // Le filtre du résumé ne porte que sur mes tâches ouvertes, comme ses chiffres.
  const shown = !filter ? groups : filter === "done" ? [{ key: "done", label: "", items: tasks.filter(done) }] : groups.filter((g) => g.key !== "given").map((g) => ({ ...g, items: g.items.filter((tp) => !done(tp) && matches(tp.dueDate, today, filter)) }));
  const openMine = tasks.filter((tp) => !done(tp));
  const openTask = [...tasks, ...given].find((tp) => tp.id === open) ?? subs.find((tp) => tp.id === open) ?? null;
  const total = openMine.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {list ? <span className={cn("size-3 rounded-full", DOT[list.color] ?? DOT.slate)} aria-hidden="true" /> : null}
        <h1 className="text-2xl font-semibold">{title}</h1>
        <span className="text-sm text-muted tabular-nums">{total} tâche{total > 1 ? "s" : ""}</span>
        {list ? <span className="inline-flex items-center gap-1 text-xs text-muted">{list.visibility === "team" ? <><Users className="size-3.5" aria-hidden="true" />{t("Toute l'équipe")}</> : list.visibility === "private" ? <><Lock className="size-3.5" aria-hidden="true" />Privée</> : <><UserRound className="size-3.5" aria-hidden="true" />Partagée</>}</span> : null}
        <div className="ml-auto flex gap-2">
          <Link href={`?${showDone ? "" : "terminees=1"}`} className="inline-flex h-9 items-center rounded-lg px-3 text-sm text-muted hover:bg-surface-muted hover:text-text">{showDone ? t("Masquer les terminées") : t("Afficher les terminées")}</Link>
          {list && canEditList ? <Button size="sm" variant="secondary" icon={<Pencil className="size-4" aria-hidden="true" />} onClick={() => setEditList(true)}>{t("Modifier")}</Button> : null}
        </div>
      </div>

      {view === "mine" ? <><TodoSummary dues={openMine.map((tp) => tp.dueDate)} today={today} done={doneWeek ?? 0} filter={filter} onFilter={(f) => { if (f === "done") router.push("?terminees=1", { scroll: false }); setFilter(f); }} /><LateBar count={openMine.filter((tp) => tp.dueDate && tp.dueDate < today).length} /></> : null}

      <form onSubmit={add} className="rounded-xl border border-border bg-surface p-3 shadow-sm focus-within:border-accent">
        <label htmlFor="todo-add" className="sr-only">{t("Ajouter une tâche")}</label>
        {/* Sur téléphone, « Ajouter » vient en dernier : on écrit, on choisit, on ajoute. */}
        <div className="flex flex-wrap items-center gap-2">
          <Plus className="size-5 shrink-0 text-accent" aria-hidden="true" />
          <QuickInput inputRef={input} id="todo-add" value={text} onValue={setText} people={team} lists={lists} maxLength={500} autoComplete="off" placeholder={t("Ajouter une tâche…")} className="h-10 min-w-0 bg-transparent text-base outline-none placeholder:text-muted sm:text-sm" />
          <Button type="submit" size="sm" className="max-sm:hidden" disabled={!text.trim()}>{t("Ajouter")}</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PickMenu label={`${t("Pour qui ?")} ${chosen.person === me ? t("Moi") : who.get(chosen.person) ?? t("À attribuer")}`} title={t("Pour qui ?")} value={chosen.person} options={chosen.list ? [...people, nobody] : people} footer={team.length > 1 ? undefined : colleague} className={pill(!!chosen.person && chosen.person !== me)} onPick={(id) => { setText((x) => (preview?.assigneeId ? withoutMention(x, "@", team) : x)); setPerson(id); }}>
            <UserRound className="size-4 shrink-0" aria-hidden="true" />{chosen.person === me ? t("Pour moi") : who.get(chosen.person) ?? t("À attribuer")}
          </PickMenu>
          <PickMenu
            label={`${t("Dans quelle liste ?")} ${chosenList?.name ?? t("Aucune liste")}`}
            title={t("Dans quelle liste ?")}
            value={chosen.list}
            options={listOptions}
            className={pill(!!chosenList)}
            onPick={(id) => { setText((x) => (preview?.listId ? withoutMention(x, "#", lists) : x)); setDest(id); if (!id && !person) setPerson(me); }}
            footer={(close) => <button type="button" onClick={() => { close(); setNewList(true); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-accent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><Plus className="size-4" aria-hidden="true" />{t("Nouvelle liste")}</button>}
          >
            {chosenList ? <span className={cn("size-3 shrink-0 rounded-full", DOT[chosenList.color] ?? DOT.slate)} aria-hidden="true" /> : <Hash className="size-4 shrink-0" aria-hidden="true" />}{chosenList?.name ?? t("Liste")}
          </PickMenu>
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
          {preview?.recurrence ? <span className="inline-flex items-center gap-1.5 px-1 text-sm text-muted"><Repeat className="size-4" aria-hidden="true" />{RECURRENCE_LABEL[preview.recurrence]}</span> : null}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-sm text-muted">
          {chosenList && chosenList.visibility !== "private" ? <Users className="size-4 shrink-0" aria-hidden="true" /> : <Lock className="size-4 shrink-0" aria-hidden="true" />}
          <span>{chosenList?.visibility === "team" ? t("Toute l'équipe la voit.") : chosenList?.visibility === "members" ? t("Les personnes de cette liste la voient.") : chosen.person && chosen.person !== me ? t("Vous et la personne choisie la voyez.") : t("Elle n'est visible que par vous.")}<span className="max-sm:hidden"> {t("Vous pouvez aussi tout écrire : « Appeler Marc demain 14h #liste @prénom ».")}</span></span>
        </p>
        <Button type="submit" className="mt-3 w-full sm:hidden" disabled={!text.trim()}>{t("Ajouter")}</Button>
      </form>
      {msg ? <p className={cn("rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

      {!tasks.length && !given.length && !filter ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <ListChecks className="mx-auto size-10 text-muted" aria-hidden="true" />
          <p className="mt-3 font-medium">{t("Aucune tâche")}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{t("Saisissez une tâche ci-dessus. Astuce : la touche Q place le curseur dans le champ.")}</p>
        </div>
      ) : !shown.some((g) => g.items.length) ? <p className="py-6 text-center text-sm text-muted">{t("Rien ici.")}</p> : shown.map((g) => g.items.length ? (
        <section key={g.key} aria-label={g.label || title} className="sky:rounded-xl sky:bg-surface sky:px-4 sky:pt-4 sky:pb-2 sky:sm:px-5">
          {g.label ? <h2 className={cn("mb-1 border-b border-border pb-1 text-sm font-semibold first-letter:uppercase", g.key === "late" && "text-danger")}>{t(g.label)}</h2> : null}
          <ul>
            {g.items.map((tp) => {
              const sub = subsOf(tp.id);
              const due = tp.dueDate ? dueLabel(tp.dueDate, today) : null;
              const l = tp.listId ? listName.get(tp.listId) : null;
              const isDone = done(tp);
              if (tp.project) return (
                <li key={tp.id} className="group flex items-start gap-3 border-b border-border/60 py-2.5">
                  <button type="button" onClick={() => toggle(tp)} aria-label={t(isDone ? "Rouvrir « {titre} »" : "Terminer « {titre} »", { titre: tp.title })} aria-pressed={isDone} className={cn("relative mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors after:absolute after:-inset-3 sky:max-sm:size-6", PRIO_RING[4], isDone && cn(PRIO_FILL[4], "border-transparent text-white"))}>
                    <Check className={cn("size-3", isDone ? "opacity-100" : "opacity-0 group-hover:opacity-60")} aria-hidden="true" />
                  </button>
                  <Link href={`/app/projets/${tp.project.id}`} className="min-w-0 flex-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <span className={cn("block text-sm", isDone && "text-muted line-through")}>{tp.title}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                      {due && tp.dueDate !== today ? <span className={cn("inline-flex items-center gap-1", due.late && !isDone && "text-danger")}><CalendarDays className="size-3.5" aria-hidden="true" />{t(dueText(tp.dueDate!, today))}</span> : null}
                      <ProjectChip p={tp.project} />
                    </span>
                  </Link>
                </li>
              );
              return (
                <li key={tp.id} className="group flex items-start gap-3 border-b border-border/60 py-2.5">
                  <button type="button" onClick={() => toggle(tp)} aria-label={isDone ? `Rouvrir « ${tp.title} »` : `Terminer « ${tp.title} »`} aria-pressed={isDone} className={cn("relative mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors after:absolute after:-inset-3 sky:max-sm:size-6", PRIO_RING[tp.priority] ?? PRIO_RING[4], isDone && cn(PRIO_FILL[tp.priority], "border-transparent text-white"))}>
                    <Check className={cn("size-3", isDone ? "opacity-100" : "opacity-0 group-hover:opacity-60")} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => setOpen(tp.id)} className="min-w-0 flex-1 text-left">
                    <span className={cn("block text-sm", isDone && "text-muted line-through")}>{t(tp.title)}</span>
                    {tp.notes ? <span className="block truncate text-xs text-muted">{tp.notes}</span> : null}
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                      {tp.priority < 4 ? <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium", PRIO_CHIP[tp.priority], isDone && "opacity-50")}><PrioFlag p={tp.priority} className="size-3" />{t(PRIORITY_LABEL[tp.priority]!)}</span> : null}
                      {due && tp.dueDate !== today ? <span className={cn("inline-flex items-center gap-1", due.late && !isDone && "text-danger")}><CalendarDays className="size-3.5" aria-hidden="true" />{t(dueText(tp.dueDate!, today))}{tp.dueTime ? ` ${tp.dueTime}` : ""}</span> : tp.dueTime ? <span>{tp.dueTime}</span> : null}
                      {tp.recurrence ? <Repeat className="size-3.5" aria-label={RECURRENCE_LABEL[tp.recurrence as Recurrence]} /> : null}
                      {sub.length ? <span className="inline-flex items-center gap-1"><ListChecks className="size-3.5" aria-hidden="true" />{sub.filter((s) => s.completedAt).length}/{sub.length}</span> : null}
                      {l && view !== "list" ? <span className="inline-flex items-center gap-1 sm:hidden"><span className={cn("size-2 rounded-full", DOT[l.color] ?? DOT.slate)} aria-hidden="true" />{l.name}</span> : null}
                    </span>
                  </button>
                  {tp.createdBy && tp.createdBy !== me && tp.assignee === me && who.get(tp.createdBy) ? <span className="hidden shrink-0 pt-1 text-xs text-muted sm:inline">{t("par")} {who.get(tp.createdBy)}</span> : null}
                  {/* Ranger et confier sans ouvrir la tâche. Une liste que je ne vois pas ne se change pas d'ici. */}
                  {view !== "list" && (!tp.listId || l) ? (
                    <div className="max-sm:hidden">
                      <PickMenu align="right" label={`${t("Dans quelle liste ?")} ${l?.name ?? t("Aucune liste")}`} title={t("Dans quelle liste ?")} value={tp.listId ?? ""} options={listOptions} onPick={(id) => { if (id !== (tp.listId ?? "")) change(tp, { listId: id || null }); }} className={cn("flex h-9 max-w-48 items-center gap-2 rounded-full px-3 text-sm transition-colors hover:bg-surface-muted", !l && "text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100")}>
                        {l ? <span className={cn("size-2.5 shrink-0 rounded-full", DOT[l.color] ?? DOT.slate)} aria-hidden="true" /> : <Hash className="size-4 shrink-0" aria-hidden="true" />}<span className="min-w-0 truncate">{l?.name ?? t("Liste")}</span>
                      </PickMenu>
                    </div>
                  ) : null}
                  <PickMenu align="right" label={`${t("Quelle priorité ?")} ${t(PRIORITY_LABEL[tp.priority] ?? PRIORITY_LABEL[4]!)}`} title={t("Quelle priorité ?")} value={String(tp.priority)} options={prioOptions} onPick={(id) => { if (Number(id) !== tp.priority) change(tp, { priority: Number(id) }); }} className="relative flex size-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-muted after:absolute after:-inset-1 after:-right-0">
                    <PrioFlag p={tp.priority} className="size-5" />
                  </PickMenu>
                  <PickMenu align="right" label={tp.assignee ? `${t("Confiée à")} ${who.get(tp.assignee) ?? t("un membre")}` : t("Confier à quelqu'un")} title={t("Pour qui ?")} value={tp.assignee ?? ""} options={[...people, { ...nobody, label: view === "mine" && !tp.listId ? t("Personne") : t("À attribuer"), hint: undefined }]} footer={team.length > 1 ? undefined : colleague} onPick={(id) => { if (id !== (tp.assignee ?? "")) change(tp, { assignee: id || null }); }} className="relative flex size-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-muted after:absolute after:-inset-1">
                    {tp.assignee ? <Face name={who.get(tp.assignee) ?? "?"} me={tp.assignee === me} /> : <UserPlus className="size-5 text-muted" aria-hidden="true" />}
                  </PickMenu>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null)}

      {openTask ? <TaskDetail key={openTask.id} task={openTask} subs={subsOf(openTask.id)} lists={lists} team={team} today={today} onClose={() => setOpen(null)} onOpen={setOpen} /> : null}
      {newList ? <ListDialog team={team} me={me} onCreated={(id) => { setDest(id); router.refresh(); }} onClose={() => setNewList(false)} /> : null}
      {editList && list ? <ListDialog team={team} me={me} initial={list} onClose={() => setEditList(false)} /> : null}
    </div>
  );
}

export function TaskDetail({ task, subs, lists, team, today, onClose, onOpen }: { task: TodoTask; subs: TodoTask[]; lists: TodoList[]; team: Person[]; today: string; onClose: () => void; onOpen: (id: string) => void }) {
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
            {!task.parentId ? <Field label="Liste" htmlFor="td-l"><Select id="td-l" defaultValue={task.listId ?? ""} onChange={(e) => save({ listId: e.target.value || null })}><option value="">{t("Aucune liste")}</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field> : null}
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
          <TaskThread taskId={task.id} team={team} lists={lists} />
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

/** Créer ou modifier une liste : nom, couleur, qui la voit. */
export function ListDialog({ team, me, initial, onCreated, onClose }: { team: Person[]; me: string; initial?: TodoList; /** Créée depuis une tâche : on reste sur la page. */ onCreated?: (id: string) => void; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState({ name: initial?.name ?? "", color: initial?.color ?? "blue", visibility: initial?.visibility ?? "team", memberIds: initial?.memberIds ?? [] });
  const [err, setErr] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r: Res = await saveList({ id: initial?.id, ...f, color: f.color as (typeof LIST_COLORS)[number], visibility: f.visibility as "team" | "private" | "members" }).catch(() => ({ ok: false, error: t("Enregistrement impossible.") }));
      if (!r.ok) return setErr(r.error ?? t("Enregistrement impossible."));
      onClose();
      if (!initial && r.id && onCreated) onCreated(r.id);
      else if (!initial && r.id) router.push(`/app/taches/listes/${r.id}`); else router.refresh();
    });
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="tl-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <form onSubmit={submit} className="relative max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-tp-2xl bg-surface p-6 shadow-xl sm:rounded-2xl" noValidate>
        <h2 id="tl-title" className="text-lg font-semibold">{initial ? t("Modifier la liste") : t("Nouvelle liste")}</h2>
        <Field label="Nom" htmlFor="tl-name"><Input id="tl-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} autoFocus placeholder={t("Ex. : Chantier Dupont, Courses, Admin")} /></Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Couleur</legend>
          <div className="flex flex-wrap gap-2">{LIST_COLORS.map((c) => <button key={c} type="button" onClick={() => setF({ ...f, color: c })} aria-pressed={f.color === c} aria-label={c} className={cn("size-8 rounded-full ring-offset-2 ring-offset-surface", DOT[c], f.color === c && "ring-2 ring-accent")} />)}</div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("Qui la voit ?")}</legend>
          {([["team", t("Toute l'équipe")], ["members", t("Certaines personnes")], ["private", t("Moi seul")]] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="radio" name="tl-vis" className="size-4" checked={f.visibility === k} onChange={() => setF({ ...f, visibility: k })} />{l}</label>)}
          {f.visibility === "members" ? (
            <div className="ml-6 grid gap-1.5">
              {team.filter((p) => p.id !== me).map((p) => <label key={p.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={f.memberIds.includes(p.id)} onChange={(e) => setF({ ...f, memberIds: e.target.checked ? [...f.memberIds, p.id] : f.memberIds.filter((x) => x !== p.id) })} />{p.name}</label>)}
              {team.length <= 1 ? <p className="text-xs text-muted">{t("Invitez d'abord des collègues dans Employés.")}</p> : null}
            </div>
          ) : null}
        </fieldset>
        {err ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{err}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {initial ? <Button type="button" variant="ghost" className="text-danger sm:mr-auto" icon={<Archive className="size-4" aria-hidden="true" />} disabled={pending} onClick={() => { if (!sure) return setSure(true); start(async () => { const r: Res = await archiveList(initial.id).catch(() => ({ ok: false, error: t("Action impossible.") })); if (!r.ok) return setErr(r.error ?? t("Action impossible.")); router.push("/app/taches/listes"); }); }}>{sure ? t("Oui, archiver (la liste disparaît)") : "Archiver"}</Button> : null}
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>{t("Annuler")}</Button>
          <Button type="submit" loading={pending}>{initial ? t("Enregistrer") : t("Créer la liste")}</Button>
        </div>
      </form>
    </div>
  );
}
