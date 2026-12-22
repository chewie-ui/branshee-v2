"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2, Plus, UserRound } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";
import { QuickInput } from "@/components/todos/quick-input";
import { PRIORITY_LABEL, dueLabel } from "@/lib/todos";
import { addTask, updateTask } from "@/server/actions/todos";

export type TeamTask = { id: string; title: string; dueDate: string | null; priority: number; assignee: string | null; listId: string | null };

/**
 * Qui fait quoi : une colonne par personne, plus une colonne « Personne » pour ce qui n'est confié à personne.
 * On déplace une tâche d'une colonne à l'autre pour la confier — c'est le geste qu'on fait vraiment
 * quand on répartit le travail à deux devant un écran.
 */
export function TeamBoard({ tasks, team, today, me, listId }: { tasks: TeamTask[]; team: { id: string; name: string }[]; today: string; me: string; listId: string | null }) {
  const t = useT();
  const router = useRouter();
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const columns = [{ id: "", name: t("Personne") }, ...team];
  const give = (taskId: string, to: string) => {
    const task = tasks.find((x) => x.id === taskId);
    if (!task || (task.assignee ?? "") === to) return;
    start(async () => {
      setErr(null);
      const r = await updateTask(taskId, { assigneeId: to || null }).catch(() => ({ ok: false as const, error: t("Action impossible.") }));
      if (!r.ok) return setErr(r.error);
      router.refresh();
    });
  };

  return (
    <div className="space-y-3">
      {err ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{err}</p> : null}
      <p className="text-sm text-muted">{t("Écrivez une tâche chez quelqu'un, ou glissez-la d'une personne à l'autre. La personne est prévenue.")}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {columns.map((col) => {
          const mine = tasks.filter((x) => (x.assignee ?? "") === col.id);
          const late = mine.filter((x) => x.dueDate && x.dueDate < today).length;
          return (
            <section
              key={col.id || "none"}
              aria-label={col.name}
              onDragOver={(e) => { e.preventDefault(); setOver(col.id); }}
              onDragLeave={() => setOver((o) => (o === col.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); if (drag) give(drag, col.id); setDrag(null); }}
              className={cn("rounded-xl border border-border bg-surface p-3 transition-colors", over === col.id && "border-accent bg-surface-muted", pending && "opacity-70")}
            >
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <UserRound className="size-4 text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{col.id === me ? t("Vous") : col.name}</span>
                <span className="shrink-0 rounded bg-surface-muted px-1.5 text-xs font-medium text-muted">{mine.length}</span>
              </h2>
              {late ? <p className="mt-1 text-xs text-danger">{late} {t("en retard")}</p> : null}
              <ul className="mt-2 space-y-1.5">
                {mine.map((x) => {
                  const d = x.dueDate ? dueLabel(x.dueDate, today) : null;
                  return (
                    <li
                      key={x.id}
                      draggable
                      onDragStart={() => setDrag(x.id)}
                      onDragEnd={() => { setDrag(null); setOver(null); }}
                      className={cn("cursor-grab rounded-lg border border-border bg-surface-muted px-2.5 py-2 text-sm active:cursor-grabbing", drag === x.id && "opacity-50")}
                    >
                      <p className="break-words">{x.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        {d ? <span className={cn("inline-flex items-center gap-1", x.dueDate! < today && "text-danger")}><CalendarClock className="size-3" aria-hidden="true" />{d.text}</span> : null}
                        {x.priority < 4 ? <span>{PRIORITY_LABEL[x.priority]}</span> : null}
                      </p>
                      <label className="sr-only" htmlFor={`give-${x.id}`}>{t("Confier à")}</label>
                      <select
                        id={`give-${x.id}`}
                        value={x.assignee ?? ""}
                        onChange={(e) => give(x.id, e.target.value)}
                        className="mt-1.5 w-full rounded border border-border bg-surface px-1.5 py-1 text-xs sm:hidden"
                      >
                        <option value="">{t("Personne")}</option>
                        {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </li>
                  );
                })}
              </ul>
              <AddTo assigneeId={col.id || null} name={col.id === me ? t("Vous") : col.name} listId={listId} team={team} />
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Ajout direct dans une colonne : la tâche est confiée à la personne chez qui on l'écrit. Le champ reste actif pour en enchaîner plusieurs. */
function AddTo({ assigneeId, name, listId, team }: { assigneeId: string | null; name: string; listId: string | null; team: { id: string; name: string }[] }) {
  const t = useT();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || pending) return;
    start(async () => {
      setErr(null);
      const r = await addTask({ text: value, assigneeId, listId }).catch(() => ({ ok: false as const, error: t("Action impossible.") }));
      if (!r.ok) return setErr(t(r.error));
      setText("");
      router.refresh();
      input.current?.focus();
    });
  };
  return (
    <form onSubmit={submit} className="mt-2">
      <div className="flex items-center gap-1 rounded-lg border border-dashed border-border pl-2.5 focus-within:border-solid focus-within:border-accent">
        <QuickInput
          inputRef={input}
          value={text}
          onValue={setText}
          people={team}
          readOnly={pending}
          maxLength={500}
          autoComplete="off"
          enterKeyHint="done"
          aria-label={`${t("Ajouter une tâche")} : ${name}`}
          placeholder={t("Ajouter une tâche…")}
          className="h-11 min-w-0 bg-transparent text-base outline-none placeholder:text-muted sm:h-9 sm:text-sm"
        />
        <button type="submit" disabled={!text.trim() || pending} aria-label={t("Ajouter")} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-accent hover:bg-surface-muted disabled:cursor-not-allowed disabled:text-muted sm:size-9">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {err ? <p className="mt-1 text-xs text-danger" role="alert">{err}</p> : null}
    </form>
  );
}
