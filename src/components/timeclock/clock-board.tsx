"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { addDays, dayLabel, shiftMinutes } from "@/lib/planning";
import { breakMinutes, clockState, dayIn, entryTimes, fmtDuration, timeIn, workedMinutes } from "@/lib/timeclock";
import { deleteTimeEntry, saveTimeEntry } from "@/server/actions/timeclock";
import type { ClockEntry } from "@/server/timeclock";

type Member = { id: string; name: string; color: string | null };
type Planned = { memberId: string; day: string; start: string; end: string; breakMinutes: number };
type Draft = { id?: string; memberId: string; day: string; start: string; endDay: string; end: string; breaks: { start: string; end: string }[]; note: string };

/** Pointages de l'équipe : qui est là aujourd'hui, la semaine, les écarts avec le planning, corrections. */
export function ClockBoard({ monday, today, team, entries, planned, tz, canManage, showTeam }: { monday: string; today: string; team: Member[]; entries: ClockEntry[]; planned: Planned[]; tz: string; canManage: boolean; showTeam: boolean }) {
  const t = useT();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<ClockEntry | null>(null);
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const nameOf = (id: string) => team.find((m) => m.id === id)?.name ?? "—";
  const plannedFor = (memberId: string, day: string) => planned.filter((p) => p.memberId === memberId && p.day === day).reduce((a, p) => a + shiftMinutes(p.start, p.end, p.breakMinutes), 0);
  const todayRows = useMemo(() => team.map((m) => {
    const mine = entries.filter((e) => e.memberId === m.id && e.day === today);
    const open = mine.find((e) => !e.clockOut) ?? null;
    const shift = planned.find((p) => p.memberId === m.id && p.day === today) ?? null;
    return { m, mine, open, shift, worked: mine.reduce((a, e) => a + workedMinutes(e, now), 0) };
  }), [team, entries, planned, today, now]);
  const totals = useMemo(() => team.map((m) => {
    const mine = entries.filter((e) => e.memberId === m.id);
    const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    return { m, worked: mine.reduce((a, e) => a + workedMinutes(e, now), 0), planned: days.reduce((a, d) => a + plannedFor(m.id, d), 0) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [team, entries, planned, monday, now]);

  const edit = (e: ClockEntry) =>
    setDraft({ id: e.id, memberId: e.memberId, day: e.day, start: timeIn(tz, e.clockIn), endDay: e.clockOut ? dayIn(tz, new Date(e.clockOut)) : e.day, end: e.clockOut ? timeIn(tz, e.clockOut) : "", breaks: e.breaks.filter((b) => b.end).map((b) => ({ start: timeIn(tz, b.start), end: timeIn(tz, b.end!) })), note: e.note ?? "" });

  return (
    <div className="min-w-0 space-y-6">
      {showTeam ? (
        <Card className="p-0">
          <div className="flex items-center justify-between gap-3 border-b border-border p-4">
            <h2 className="font-semibold">{t("Aujourd'hui")}</h2>
            {canManage ? <Button size="sm" variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDraft({ memberId: team[0]?.id ?? "", day: today, start: "", endDay: today, end: "", breaks: [], note: "" })}>{t("Ajouter un pointage")}</Button> : null}
          </div>
          <ul className="divide-y divide-border">
            {todayRows.map(({ m, mine, open, shift, worked }) => {
              const state = clockState(open ?? (mine.length ? mine[mine.length - 1] : null));
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 p-4">
                  <Avatar name={m.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{m.name}</p>
                    <p className="text-sm text-muted">
                      {shift ? `${t("Prévu")} ${shift.start}–${shift.end}` : t("Pas prévu")}
                      {mine.length ? ` · ${t("arrivée")} ${timeIn(tz, mine[0].clockIn)}` : ""}
                    </p>
                  </div>
                  <span className="text-sm tabular-nums">{worked ? fmtDuration(worked) : ""}</span>
                  {state === "working" ? <Badge tone="success">{t("En service")}</Badge> : state === "break" ? <Badge tone="warning">{t("En pause")}</Badge> : state === "done" ? <Badge>{t("Terminé")}</Badge> : shift ? <Badge tone="danger">{t("Pas arrivé")}</Badge> : <Badge>{t("Absent")}</Badge>}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
          <h2 className="font-semibold">{t("Semaine du")} {dayLabel(monday)}</h2>
          <div className="flex items-center gap-1">
            <Link href={`?semaine=${addDays(monday, -7)}`} className="inline-flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Semaine précédente")}><ChevronLeft className="size-5" aria-hidden="true" /></Link>
            <Link href="?" className="rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-muted hover:text-text">{t("Cette semaine")}</Link>
            <Link href={`?semaine=${addDays(monday, 7)}`} className="inline-flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Semaine suivante")}><ChevronRight className="size-5" aria-hidden="true" /></Link>
          </div>
        </div>

        {totals.some((x) => x.worked || x.planned) ? (
          <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 lg:grid-cols-3">
            {totals.filter((x) => x.worked || x.planned).map(({ m, worked, planned: p }) => {
              const diff = worked - p;
              return (
                <div key={m.id} className="rounded-lg bg-surface-muted p-3">
                  <p className="truncate text-sm font-medium">{m.name}</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{fmtDuration(worked)}</p>
                  <p className="text-xs text-muted">{t("Prévu")} {fmtDuration(p)}{p ? <> · <span className={diff > 15 ? "text-warning" : diff < -15 ? "text-danger" : ""}>{diff >= 0 ? "+" : "−"}{fmtDuration(Math.abs(diff))}</span></> : null}</p>
                </div>
              );
            })}
          </div>
        ) : null}

        {entries.length ? (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">{t("Jour")}</th>
                  {showTeam ? <th scope="col" className="px-4 py-2 font-medium">{t("Personne")}</th> : null}
                  <th scope="col" className="px-4 py-2 font-medium">{t("Arrivée")}</th>
                  <th scope="col" className="px-4 py-2 font-medium">{t("Départ")}</th>
                  <th scope="col" className="px-4 py-2 font-medium">{t("Pauses")}</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">{t("Travaillé")}</th>
                  {canManage ? <th scope="col" className="px-4 py-2"><span className="sr-only">{t("Actions")}</span></th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3">{dayLabel(e.day)}</td>
                    {showTeam ? <td className="px-4 py-3">{nameOf(e.memberId)}</td> : null}
                    <td className="px-4 py-3 tabular-nums">{timeIn(tz, e.clockIn)}</td>
                    <td className="px-4 py-3 tabular-nums">{e.clockOut ? <>{timeIn(tz, e.clockOut)}{dayIn(tz, new Date(e.clockOut)) !== e.day ? <span className="block text-sm text-warning">{dayLabel(dayIn(tz, new Date(e.clockOut)))}</span> : null}</> : <Badge tone="success">{t("En cours")}</Badge>}</td>
                    <td className="px-4 py-3 tabular-nums">{e.breaks.length ? fmtDuration(e.breaks.reduce((a, b) => a + (b.end ? Math.round((new Date(b.end).getTime() - new Date(b.start).getTime()) / 60000) : 0), 0)) : "—"}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {fmtDuration(workedMinutes(e, now))}
                      {e.edited ? <Badge className="ml-2" tone="accent">{t("Corrigé")}</Badge> : null}
                    </td>
                    {canManage ? (
                      <td className="px-2 py-2 text-right whitespace-nowrap">
                        <button type="button" className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" onClick={() => edit(e)} aria-label={t("Corriger")}><Pencil className="size-4" aria-hidden="true" /></button>
                        <button type="button" className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger focus-visible:outline-2 focus-visible:outline-accent" onClick={() => setToDelete(e)} aria-label={t("Supprimer")}><Trash2 className="size-4" aria-hidden="true" /></button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-6 text-center text-sm text-muted">{t("Aucun pointage cette semaine.")}</p>
        )}
      </Card>

      {draft ? <EntryDialog draft={draft} setDraft={setDraft} team={team} tz={tz} onSaved={() => router.refresh()} /> : null}
      <ConfirmDialog
        open={!!toDelete}
        title={t("Supprimer ce pointage ?")}
        confirmLabel={t("Supprimer")}
        danger
        loading={pending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => start(async () => { if (toDelete) await deleteTimeEntry(toDelete.id); setToDelete(null); router.refresh(); })}
      >
        <p className="text-sm text-muted">{toDelete ? `${nameOf(toDelete.memberId)} · ${dayLabel(toDelete.day)}` : ""}</p>
      </ConfirmDialog>
    </div>
  );
}

function EntryDialog({ draft, setDraft, team, tz, onSaved }: { draft: Draft; setDraft: (d: Draft | null) => void; team: Member[]; tz: string; onSaved: () => void }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDraft(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDraft]);
  const set = (patch: Partial<Draft>) => { setError(null); setDraft({ ...draft, ...patch }); };
  // Le jour du départ suit celui de l'arrivée quand on le change.
  const setDay = (day: string) => set({ day, endDay: day && draft.day && draft.endDay ? addDays(day, Math.round((Date.parse(draft.endDay) - Date.parse(draft.day)) / 86_400_000)) : day });
  const filled = !!draft.day && !!draft.start && !!draft.end && !!draft.endDay && draft.breaks.every((b) => b.start && b.end);
  const times = filled ? entryTimes(draft, tz) : null;
  const worked = times?.ok ? workedMinutes(times) : null;
  const save = () =>
    start(async () => {
      const r = await saveTimeEntry(draft);
      if (!r.ok) return setError(r.error);
      setDraft(null);
      onSaved();
    });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="entry-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={() => setDraft(null)} />
      <div className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl sm:rounded-2xl">
        <h2 id="entry-title" className="text-lg font-semibold">{draft.id ? t("Corriger le pointage") : t("Ajouter un pointage")}</h2>
        <p className="mt-1 text-sm text-muted">{t("Pour un oubli ou une erreur. La correction est notée dans le journal.")}</p>
        <div className="mt-5 grid gap-4">
          <Field label={t("Personne")} htmlFor="te-member">
            <select id="te-member" className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm" value={draft.memberId} disabled={!!draft.id} onChange={(e) => set({ memberId: e.target.value })}>
              {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-[3fr_2fr] gap-3">
            <Field label={t("Jour d'arrivée")} htmlFor="te-day"><Input id="te-day" type="date" value={draft.day} onChange={(e) => setDay(e.target.value)} /></Field>
            <Field label={t("Heure")} htmlFor="te-start"><Input id="te-start" type="time" value={draft.start} onChange={(e) => set({ start: e.target.value })} /></Field>
            <Field label={t("Jour de départ")} htmlFor="te-end-day"><Input id="te-end-day" type="date" min={draft.day} max={draft.day ? addDays(draft.day, 1) : undefined} value={draft.endDay} onChange={(e) => set({ endDay: e.target.value })} /></Field>
            <Field label={t("Heure")} htmlFor="te-end"><Input id="te-end" type="time" value={draft.end} onChange={(e) => set({ end: e.target.value })} /></Field>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">{t("Pauses")}</legend>
            <div className="mt-2 space-y-2">
              {draft.breaks.map((b, i) => (
                <div key={i} className="flex items-end gap-2">
                  <Field label={t("Début")} htmlFor={`te-bs-${i}`} className="flex-1"><Input id={`te-bs-${i}`} type="time" value={b.start} onChange={(e) => set({ breaks: draft.breaks.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} /></Field>
                  <Field label={t("Fin")} htmlFor={`te-be-${i}`} className="flex-1"><Input id={`te-be-${i}`} type="time" value={b.end} onChange={(e) => set({ breaks: draft.breaks.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} /></Field>
                  <button type="button" className="mb-0.5 inline-flex size-10 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Retirer la pause")} onClick={() => set({ breaks: draft.breaks.filter((_, j) => j !== i) })}><X className="size-4" aria-hidden="true" /></button>
                </div>
              ))}
              <Button size="sm" variant="ghost" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => set({ breaks: [...draft.breaks, { start: "", end: "" }] })}>{t("Ajouter une pause")}</Button>
            </div>
          </fieldset>
          <Field label={t("Remarque (facultatif)")} htmlFor="te-note"><Input id="te-note" value={draft.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} placeholder={t("Ex. oubli de pointage le matin")} /></Field>
        </div>
        {times?.ok && worked !== null ? (
          <p className={cn("mt-5 rounded-xl p-4 text-base", worked > 12 * 60 ? "bg-warning-soft" : "bg-surface-muted")} aria-live="polite">
            <span className="font-semibold">{t("Temps travaillé : {d}", { d: fmtDuration(worked) })}</span>{times.breaks.length ? ` · ${t("Pauses : {d}", { d: fmtDuration(breakMinutes(times.breaks)) })}` : ""}
            {worked > 12 * 60 ? <span className="mt-1 block">{t("C'est très long. Vérifiez le jour et l'heure du départ.")}</span> : null}
          </p>
        ) : null}
        {error || (times && !times.ok) ? <p className="mt-4 text-base text-danger" role="alert">{t(error ?? (times && !times.ok ? times.error : ""))}</p> : null}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDraft(null)}>{t("Annuler")}</Button>
          <Button loading={pending} onClick={save}>{t("Enregistrer")}</Button>
        </div>
      </div>
    </div>
  );
}
