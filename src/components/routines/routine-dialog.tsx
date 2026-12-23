"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Sheet } from "@/components/routines/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { MOMENTS, WEEKDAY_LABELS, type Moment, type Repeat } from "@/lib/routines";
import { deleteRoutine, saveRoutine } from "@/server/actions/routines";

export type RoutineDraft = { id: string | null; title: string; note: string; moment: Moment; repeat: Repeat; weekdays: number[]; everyDays: number | null; startsOn: string; guideId: string | null };
const REPEATS: { id: Repeat; label: string }[] = [{ id: "once", label: "Une seule fois" }, { id: "daily", label: "Tous les jours" }, { id: "days", label: "Certains jours" }, { id: "every", label: "Tous les X jours" }];
const chip = (on: boolean) => cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-accent bg-accent text-accent-foreground" : "border-border-strong bg-surface text-text hover:bg-surface-muted");

/** Ajouter ou changer une chose à faire : quoi, tous les combien, à quel moment. */
export function RoutineDialog({ draft, today, guides, token, onClose }: { draft: RoutineDraft; today: string; guides: { id: string; title: string }[]; token?: string; onClose: () => void }) {
  const t = useT();
  const [v, setV] = useState({ ...draft, every: String(draft.everyDays ?? 3) });
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();
  const set = (p: Partial<typeof v>) => { setError(null); setV((o) => ({ ...o, ...p })); };
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => start(async () => { const r = await fn().catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." })); if (r.ok) onClose(); else setError(t(r.error)); });
  const save = () => run(() => saveRoutine({ token, id: v.id, title: v.title, note: v.note, moment: v.moment, repeat: v.repeat, weekdays: v.weekdays, everyDays: /^\d{1,3}$/.test(v.every.trim()) ? Number(v.every) : null, startsOn: v.startsOn || today, guideId: v.guideId }));
  return (
    <Sheet title={v.id ? t("Modifier") : t("Que faut-il faire ?")} onClose={onClose} footer={<>
      {v.id ? <Button type="button" variant={sure ? "danger" : "ghost"} className={cn("h-12", !sure && "text-danger")} disabled={pending} icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => (sure ? run(() => deleteRoutine(v.id!)) : setSure(true))}>{sure ? t("Oui, retirer") : t("Retirer")}</Button> : null}
      <Button type="submit" form="routine" className="h-12 flex-1 text-base" loading={pending}>{v.id ? t("Enregistrer") : t("Ajouter")}</Button>
    </>}>
      <form id="routine" className="space-y-6" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Input value={v.title} maxLength={160} autoFocus={!v.id} onChange={(e) => set({ title: e.target.value })} placeholder={t("Ex. Sortir les poubelles")} aria-label={t("Que faut-il faire ?")} className="h-13 text-lg" />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t("Quand ?")}</legend>
          <div className="flex flex-wrap gap-2">{REPEATS.map((r) => <button key={r.id} type="button" aria-pressed={v.repeat === r.id} className={chip(v.repeat === r.id)} onClick={() => set({ repeat: r.id })}>{t(r.label)}</button>)}</div>
          {v.repeat === "days" ? <div className="mt-3 grid grid-cols-7 gap-1.5">{WEEKDAY_LABELS.map((d, i) => { const on = v.weekdays.includes(i + 1); return <button key={d} type="button" aria-pressed={on} aria-label={t(d)} onClick={() => set({ weekdays: on ? v.weekdays.filter((x) => x !== i + 1) : [...v.weekdays, i + 1] })} className={cn(chip(on), "h-12 px-0 text-base")}>{t(d).slice(0, 2).replace(/^./, (c) => c.toUpperCase())}</button>; })}</div> : null}
          {v.repeat === "every" ? <label className="mt-3 flex items-center gap-3 text-base">{t("Tous les")}<Input value={v.every} inputMode="numeric" onChange={(e) => set({ every: e.target.value })} className="h-12 w-20 text-center text-base tabular-nums" />{t("jours")}</label> : null}
          {v.repeat === "once" ? <label className="mt-3 flex items-center gap-3 text-base">{t("Le")}<Input type="date" value={v.startsOn} min={v.id ? undefined : today} onChange={(e) => set({ startsOn: e.target.value })} className="h-12 w-auto text-base" /></label> : null}
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t("À quel moment ?")}</legend>
          <div className="flex flex-wrap gap-2">{MOMENTS.map((m) => <button key={m.id} type="button" aria-pressed={v.moment === m.id} className={chip(v.moment === m.id)} onClick={() => set({ moment: m.id })}>{t(m.label)}</button>)}</div>
        </fieldset>
        <Field label={t("Précision (facultatif)")} htmlFor="r-note"><Textarea id="r-note" value={v.note} maxLength={500} rows={2} onChange={(e) => set({ note: e.target.value })} placeholder={t("Ex. Le verre va dans le conteneur vert, derrière.")} className="min-h-18 text-base" /></Field>
        {guides.length ? <Field label={t("Comment faire (facultatif)")} htmlFor="r-guide"><Select id="r-guide" value={v.guideId ?? ""} onChange={(e) => set({ guideId: e.target.value || null })} className="h-12 text-base"><option value="">{t("Aucune fiche")}</option>{guides.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select></Field> : null}
        {error ? <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">{error}</p> : null}
      </form>
    </Sheet>
  );
}
