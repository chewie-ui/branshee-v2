"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { Check, CirclePlay, Megaphone, PartyPopper, Plus, Undo2, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { RoutineDialog, type RoutineDraft } from "@/components/routines/routine-dialog";
import { Sheet } from "@/components/routines/sheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { MOMENTS, WEEKDAY_LABELS, weekdayOf } from "@/lib/routines";
import { deleteBoardNote, saveBoardNote, tickRoutine } from "@/server/actions/routines";
import type { BoardRow } from "@/server/routines";

type Person = { id: string; name: string; photo: string | null };
export const emptyRoutine = (today: string): RoutineDraft => ({ id: null, title: "", note: "", moment: "day", repeat: "daily", weekdays: [], everyDays: null, startsOn: today, guideId: null });

/**
 * « À faire aujourd'hui ». Sur la tablette (`token`), on touche la ligne puis son nom ; dans l'espace, la personne est connue.
 * Ce qui est fait descend, barré, avec qui et à quelle heure.
 */
export function RoutineBoard({ title, rows, notes, today, guides, people = [], me = "", token, manager = false, guideBase }: { title?: string; rows: BoardRow[]; notes: { id: string; body: string; author: string }[]; today: string; guides: { id: string; title: string }[]; people?: Person[]; me?: string; token?: string; manager?: boolean; guideBase: string }) {
  const t = useT();
  const [list, apply] = useOptimistic(rows, (l, p: { id: string; done: BoardRow["done"] }) => l.map((r) => (r.id === p.id ? { ...r, done: p.done, late: r.late && !p.done } : r)));
  const [, start] = useTransition();
  const [asking, setAsking] = useState<BoardRow | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tick = (r: BoardRow, done: boolean, who?: Person) => {
    setError(null); setAsking(null);
    if (who) setRecent((l) => [who.id, ...l.filter((x) => x !== who.id)].slice(0, 3));
    start(async () => {
      apply({ id: r.id, done: done ? { by: who?.name ?? me, at: new Intl.DateTimeFormat("fr-BE", { hour: "2-digit", minute: "2-digit" }).format(new Date()) } : null });
      const res = await tickRoutine({ token, id: r.id, day: r.day, done, memberId: who?.id }).catch(() => ({ ok: false as const, error: "Pas de connexion. Ce n'est pas encore enregistré : réessayez." }));
      if (!res.ok) setError(t(res.error));
    });
  };
  const n = list.filter((r) => r.done).length;
  const names = [...recent.map((id) => people.find((p) => p.id === id)).filter((p): p is Person => !!p), ...people.filter((p) => !recent.includes(p.id))];
  return (
    <div className="space-y-6">
      {notes.map((x) => (
        <div key={x.id} className="flex items-start gap-4 rounded-2xl bg-warning-soft p-5 text-warning">
          <Megaphone className="mt-0.5 size-6 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1"><p className="text-xl leading-snug font-semibold break-words whitespace-pre-line">{x.body}</p><p className="mt-1 text-sm">{x.author}</p></div>
          {manager ? <button type="button" onClick={() => start(async () => { const r = await deleteBoardNote(x.id); if (!r.ok) setError(t(r.error)); })} aria-label={t("Enlever ce message")} title={t("Enlever ce message")} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-warning"><X className="size-5" aria-hidden="true" /></button> : null}
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {title ? <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight max-sm:basis-full">{title}</h1> : null}
        {list.length ? (
          <div className={cn("flex min-w-48 flex-1 items-center gap-4", title ? "order-last basis-full" : "max-sm:basis-full")}>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-border" aria-hidden="true"><span className={cn("block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none", n === list.length ? "bg-success" : "bg-accent")} style={{ width: `${(n / list.length) * 100}%` }} /></div>
            <p className="text-lg font-semibold tabular-nums" role="status">{t("{a} sur {b}", { a: n, b: list.length })}</p>
          </div>
        ) : title ? null : <span className="flex-1 max-sm:hidden" />}
        {manager ? <Button variant="secondary" className="h-12 max-sm:flex-1" icon={<Megaphone className="size-5" aria-hidden="true" />} onClick={() => setWriting(true)}>{t("Message")}</Button> : null}
        <Button className="h-12 max-sm:flex-1" icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setAdding(true)}>{t("Ajouter")}</Button>
      </div>
      {error ? <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">{error}</p> : null}

      {!list.length ? (
        <div className="rounded-2xl bg-surface px-6 py-14 text-center"><p className="text-xl font-semibold">{t("Aucune action requise pour l'instant")}</p><p className="mt-1 text-muted">{t("Ajoutez ce qui revient tous les jours, ou tous les mardis.")}</p></div>
      ) : n === list.length ? (
        <p className="flex items-center justify-center gap-3 rounded-2xl bg-success-soft p-5 text-xl font-semibold text-success"><PartyPopper className="size-6" aria-hidden="true" />{t("Tout est fait !")}</p>
      ) : null}

      {MOMENTS.map((m) => {
        const mine = list.filter((r) => r.moment === m.id);
        if (!mine.length) return null;
        const sorted = [...mine.filter((r) => !r.done && r.late), ...mine.filter((r) => !r.done && !r.late), ...mine.filter((r) => r.done)];
        return (
          <section key={m.id}>
            <h2 className="mb-3 flex items-baseline gap-2 text-lg font-semibold">{t(m.label)}{mine.every((r) => r.done) ? <Check className="size-5 self-center text-success" aria-label={t("Terminé")} /> : null}</h2>
            <ul className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-border">
              {sorted.map((r) => (
                <li key={r.id} className="flex items-center">
                  <button type="button" aria-pressed={!!r.done} disabled={!!r.done} onClick={() => (token ? setAsking(r) : tick(r, true))} className="group flex min-h-18 min-w-0 flex-1 items-center gap-4 px-4 py-3 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5">
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors", r.done ? "border-success bg-success text-white" : "border-border-strong text-transparent group-hover:border-accent")}><Check className="size-6" strokeWidth={3} aria-hidden="true" /></span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-lg leading-snug font-medium break-words", r.done && "text-muted line-through")}>{r.title}</span>
                      {r.done ? <span className="block text-sm text-muted">{r.done.by ? `${r.done.by} · ` : ""}{r.done.at}</span> : (
                        <>
                          {r.late ? <span className="block text-sm font-semibold text-danger">{t(`Prévu ${WEEKDAY_LABELS[weekdayOf(r.day) - 1]}, pas encore fait`)}</span> : null}
                          {r.note ? <span className="block text-base break-words whitespace-pre-line text-muted">{r.note}</span> : null}
                        </>
                      )}
                    </span>
                  </button>
                  {r.done ? <button type="button" onClick={() => tick(r, false)} className="mr-2 flex size-12 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Pas fait : {x}", { x: r.title })} title={t("Annuler")}><Undo2 className="size-5" aria-hidden="true" /></button>
                    : r.guideId ? <Link href={`${guideBase}/${r.guideId}`} className="mr-3 flex min-h-12 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-medium text-accent transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><CirclePlay className="size-6" aria-hidden="true" /><span className="max-sm:sr-only">{t("Comment faire")}</span></Link> : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {asking ? (
        <Sheet title={t("Qui l'a fait ?")} onClose={() => setAsking(null)}>
          <p className="-mt-2 mb-4 text-lg text-muted">{asking.title}</p>
          <ul className="grid grid-cols-2 gap-3">{names.map((p) => <li key={p.id}><button type="button" onClick={() => tick(asking, true, p)} className="flex min-h-18 w-full items-center gap-3 rounded-2xl border border-border-strong bg-surface p-3 text-left text-base font-medium transition-colors hover:border-accent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><Avatar name={p.name} src={p.photo} size="md" /><span className="min-w-0 break-words">{p.name}</span></button></li>)}</ul>
        </Sheet>
      ) : null}
      {adding ? <RoutineDialog draft={emptyRoutine(today)} today={today} guides={guides} token={token} onClose={() => setAdding(false)} /> : null}
      {writing ? <NoteDialog onClose={() => setWriting(false)} /> : null}
    </div>
  );
}

function NoteDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [body, setBody] = useState("");
  const [todayOnly, setTodayOnly] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const opt = (on: boolean) => cn("min-h-12 rounded-xl border px-4 text-left text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-accent bg-accent-soft text-accent" : "border-border-strong hover:bg-surface-muted");
  return (
    <Sheet title={t("Message à l'équipe")} onClose={onClose} footer={<Button className="h-12 flex-1 text-base" loading={pending} onClick={() => start(async () => { const r = await saveBoardNote({ body, todayOnly }).catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." })); if (r.ok) onClose(); else setError(t(r.error)); })}>{t("Afficher")}</Button>}>
      <div className="space-y-5">
        <Textarea autoFocus value={body} maxLength={400} rows={3} onChange={(e) => { setBody(e.target.value); setError(null); }} placeholder={t("Ex. Attention, n'oubliez pas les poubelles !")} aria-label={t("Message à l'équipe")} className="text-lg" />
        <div className="grid gap-2"><button type="button" aria-pressed={todayOnly} className={opt(todayOnly)} onClick={() => setTodayOnly(true)}>{t("Seulement aujourd'hui")}</button><button type="button" aria-pressed={!todayOnly} className={opt(!todayOnly)} onClick={() => setTodayOnly(false)}>{t("Jusqu'à ce que je l'enlève")}</button></div>
        {error ? <p role="alert" className="text-danger">{error}</p> : null}
      </div>
    </Sheet>
  );
}
