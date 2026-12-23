"use client";

import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { useAppLocale, useT } from "@/components/app-locale";
import { emptyRoutine } from "@/components/routines/board";
import { RoutineDialog, type RoutineDraft } from "@/components/routines/routine-dialog";
import { Button } from "@/components/ui/button";
import { MOMENTS, repeatText } from "@/lib/routines";
import type { RoutineRow } from "@/server/routines";

/** Toutes les routines, pour les changer. On voit qui a fait chacune en dernier. */
export function RoutineList({ rows, today, guides, manager }: { rows: RoutineRow[]; today: string; guides: { id: string; title: string }[]; manager: boolean }) {
  const t = useT(), locale = useAppLocale();
  const [draft, setDraft] = useState<RoutineDraft | null>(null);
  const day = (d: string) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00Z`));
  return (
    <div className="space-y-8">
      <Button className="h-12" icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setDraft(emptyRoutine(today))}>{t("Ajouter")}</Button>
      {!rows.length ? <p className="rounded-2xl bg-surface px-6 py-14 text-center text-muted">{t("Aucune routine pour l'instant.")}</p> : null}
      {MOMENTS.map((m) => {
        const mine = rows.filter((r) => r.moment === m.id);
        return mine.length ? (
          <section key={m.id}>
            <h2 className="mb-3 text-lg font-semibold">{t(m.label)}</h2>
            <ul className="overflow-hidden rounded-2xl border border-border bg-surface divide-y divide-border">
              {mine.map((r) => {
                const edit = manager || r.mine;
                const body = (
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg leading-snug font-medium break-words">{r.title}</span>
                    <span className="block text-sm text-muted">{r.repeat === "once" ? t("Le {d}", { d: day(r.startsOn) }) : repeatText(r, t)}{r.last ? ` · ${t("fait {d}", { d: r.last.day === today ? t("aujourd'hui") : day(r.last.day) })}${r.last.by ? ` ${t("par")} ${r.last.by}` : ""}` : ""}</span>
                  </span>
                );
                return <li key={r.id}>{edit ? <button type="button" onClick={() => setDraft({ id: r.id, title: r.title, note: r.note ?? "", moment: r.moment, repeat: r.repeat, weekdays: r.weekdays, everyDays: r.everyDays, startsOn: r.startsOn, guideId: r.guideId })} className="flex min-h-18 w-full cursor-pointer items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">{body}<ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" /></button> : <div className="flex min-h-18 items-center px-5 py-3">{body}</div>}</li>;
              })}
            </ul>
          </section>
        ) : null;
      })}
      {draft ? <RoutineDialog key={draft.id ?? "new"} draft={draft} today={today} guides={guides} onClose={() => setDraft(null)} /> : null}
    </div>
  );
}
