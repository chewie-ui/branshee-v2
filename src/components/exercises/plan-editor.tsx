"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { FREQ, newItem, newItemId, type Exercise, type Freq, type PlanContent } from "@/lib/exercises";
import { deleteTemplate, savePlan, saveTemplate } from "@/server/actions/exercises";

const ICON = "flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-30";
const BLOCK = "space-y-5 rounded-[22px] border border-border bg-surface p-5 sky:border-transparent";

/** Écrire un programme : un nom, des exercices, une ou plusieurs étapes. Le reste a déjà une valeur raisonnable. */
export function PlanEditor({ customerId, id, initial, startsOn, endsOn, templates, onDone }: { customerId: string; id?: string; initial: PlanContent; startsOn: string; endsOn: string | null; templates: { id: string; content: PlanContent }[]; onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const [c, setC] = useState(initial);
  const [from, setFrom] = useState(startsOn);
  const [to, setTo] = useState(endsOn ?? "");
  const [asTemplate, setAsTemplate] = useState(false);
  const [tpl, setTpl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (p: Partial<PlanContent>) => setC((v) => ({ ...v, ...p }));
  const setStage = (i: number, p: Partial<PlanContent["stages"][number]>) => set({ stages: c.stages.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  const setItem = (i: number, j: number, p: Partial<Exercise>) => setStage(i, { items: c.stages[i]!.items.map((x, k) => (k === j ? { ...x, ...p } : x)) });
  const move = (i: number, j: number, by: number) => { const items = [...c.stages[i]!.items]; const [x] = items.splice(j, 1); items.splice(j + by, 0, x!); setStage(i, { items }); };
  // Nouveaux identifiants : ce que le patient a coché avant ne se mélange pas avec le modèle.
  const fresh = (p: PlanContent): PlanContent => ({ ...p, stages: p.stages.map((s) => ({ ...s, items: s.items.map((x) => ({ ...x, id: newItemId() })) })) });
  const save = () => start(async () => {
    setError(null);
    const r = await savePlan({ id, customerId, startsOn: from, endsOn: to, content: c }).catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." }));
    if (!r.ok) return setError(r.error);
    if (asTemplate) await saveTemplate(c).catch(() => {});
    onDone(); router.refresh();
  });

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {!id && templates.length ? (
        <div className={BLOCK}>
          <Field label={t("Partir d'un de vos modèles")} htmlFor="ex-tpl">
            <div className="flex gap-2">
              <Select id="ex-tpl" value={tpl} onChange={(e) => { setTpl(e.target.value); const m = templates.find((x) => x.id === e.target.value); if (m) setC(fresh(m.content)); }} className="min-w-0 flex-1">
                <option value="">{t("Programme vide")}</option>
                {templates.map((m) => <option key={m.id} value={m.id}>{m.content.title}</option>)}
              </Select>
              {tpl ? <button type="button" className={ICON} aria-label={t("Supprimer ce modèle")} title={t("Supprimer ce modèle")} disabled={pending} onClick={() => start(async () => { await deleteTemplate(tpl).catch(() => {}); setTpl(""); router.refresh(); })}><Trash2 className="size-5" aria-hidden="true" /></button> : null}
            </div>
          </Field>
        </div>
      ) : null}
      <div className={BLOCK}>
        <Field label={t("Nom du programme")} htmlFor="ex-title"><Input id="ex-title" required maxLength={80} value={c.title} onChange={(e) => set({ title: e.target.value })} placeholder={t("Ex. : Renforcer le mollet")} /></Field>
        <Field label={t("But (facultatif)")} htmlFor="ex-goal"><Input id="ex-goal" maxLength={200} value={c.goal} onChange={(e) => set({ goal: e.target.value })} placeholder={t("Ex. : reprendre le foot en janvier")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Début")} htmlFor="ex-from"><Input id="ex-from" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label={t("Fin (facultatif)")} htmlFor="ex-to"><Input id="ex-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </div>

      {c.stages.map((s, i) => (
        <section key={i} className={BLOCK} aria-label={t("Étape {n}", { n: i + 1 })}>
          {c.stages.length > 1 ? (
            <div className="flex items-end gap-2">
              <Field className="min-w-0 flex-1" label={t("Étape {n}", { n: i + 1 })} htmlFor={`ex-s${i}`}><Input id={`ex-s${i}`} maxLength={60} value={s.name} onChange={(e) => setStage(i, { name: e.target.value })} placeholder={t("Ex. : Remettre de la charge")} /></Field>
              <button type="button" className={ICON} aria-label={t("Supprimer l'étape {n}", { n: i + 1 })} onClick={() => set({ stages: c.stages.filter((_, k) => k !== i) })}><Trash2 className="size-5" aria-hidden="true" /></button>
            </div>
          ) : <h2 className="text-lg font-semibold">{t("Exercices")}</h2>}
          <ol className="space-y-5">
            {s.items.map((x, j) => (
              <li key={x.id} className="space-y-3 rounded-2xl bg-surface-muted p-4">
                <div className="flex items-center gap-1">
                  <p className="flex-1 text-base font-semibold">{t("Exercice {n}", { n: j + 1 })}</p>
                  <button type="button" className={ICON} disabled={!j} aria-label={t("Monter")} onClick={() => move(i, j, -1)}><ArrowUp className="size-5" aria-hidden="true" /></button>
                  <button type="button" className={ICON} disabled={j === s.items.length - 1} aria-label={t("Descendre")} onClick={() => move(i, j, 1)}><ArrowDown className="size-5" aria-hidden="true" /></button>
                  <button type="button" className={ICON} disabled={s.items.length === 1} aria-label={t("Supprimer cet exercice")} onClick={() => setStage(i, { items: s.items.filter((_, k) => k !== j) })}><Trash2 className="size-5" aria-hidden="true" /></button>
                </div>
                <Field label={t("Nom")} htmlFor={`ex-n-${x.id}`}><Input id={`ex-n-${x.id}`} required maxLength={100} value={x.name} onChange={(e) => setItem(i, j, { name: e.target.value })} placeholder={t("Ex. : Montées sur pointes, deux jambes")} /></Field>
                <Field label={t("Comment faire")} htmlFor={`ex-d-${x.id}`}><Textarea id={`ex-d-${x.id}`} rows={2} maxLength={500} value={x.detail} onChange={(e) => setItem(i, j, { detail: e.target.value })} placeholder={t("Ex. : 3 séries de 15, redescendez en 3 secondes.")} /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t("Quand")} htmlFor={`ex-f-${x.id}`}><Select id={`ex-f-${x.id}`} value={x.freq} onChange={(e) => setItem(i, j, { freq: e.target.value as Freq })}>{(Object.keys(FREQ) as Freq[]).map((k) => <option key={k} value={k}>{t(FREQ[k])}</option>)}</Select></Field>
                  <Field label={t("Lien d'une vidéo (facultatif)")} htmlFor={`ex-v-${x.id}`}><Input id={`ex-v-${x.id}`} type="url" inputMode="url" maxLength={500} value={x.video} onChange={(e) => setItem(i, j, { video: e.target.value.trim() })} placeholder="https://" /></Field>
                </div>
              </li>
            ))}
          </ol>
          {s.items.length < 15 ? <Button type="button" variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setStage(i, { items: [...s.items, newItem()] })}>{t("Ajouter un exercice")}</Button> : null}
          <Field label={t("À éviter (facultatif)")} htmlFor={`ex-a${i}`}><Input id={`ex-a${i}`} maxLength={300} value={s.avoid} onChange={(e) => setStage(i, { avoid: e.target.value })} placeholder={t("Ex. : course, sauts et sprints")} /></Field>
        </section>
      ))}
      {c.stages.length < 6 ? (
        <div>
          <Button type="button" variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => set({ stages: [...c.stages, { name: "", avoid: "", items: [newItem()] }] })}>{t("Ajouter une étape")}</Button>
          <p className="mt-2 text-sm text-muted">{t("Pour un programme dont la difficulté augmente progressivement. Vous décidez du passage à l'étape suivante.")}</p>
        </div>
      ) : null}

      <details className="group rounded-[22px] border border-border bg-surface p-5 sky:border-transparent">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-lg font-semibold">{t("Douleur : questions et consignes")}<ChevronDown className="size-5 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180" aria-hidden="true" /></summary>
        <div className="mt-4 space-y-5">
          {([["askMorning", "Demander la douleur du matin"], ["askDuring", "Demander la douleur pendant les exercices"]] as const).map(([k, l]) => (
            <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 text-base"><input type="checkbox" checked={c[k]} onChange={(e) => set({ [k]: e.target.checked })} className="size-5 accent-accent" />{t(l)}</label>
          ))}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Tout va bien jusqu'à")} htmlFor="ex-ok"><Select id="ex-ok" value={c.okMax} onChange={(e) => { const okMax = Number(e.target.value); set({ okMax, stopMin: Math.max(c.stopMin, okMax + 1) }); }}>{Array.from({ length: 9 }, (_, v) => <option key={v} value={v}>{v}/10</option>)}</Select></Field>
            <Field label={t("Stop à partir de")} htmlFor="ex-stop"><Select id="ex-stop" value={c.stopMin} onChange={(e) => set({ stopMin: Number(e.target.value) })}>{Array.from({ length: 10 - c.okMax }, (_, k) => c.okMax + 1 + k).map((v) => <option key={v} value={v}>{v}/10</option>)}</Select></Field>
          </div>
          {([["tipOk", "Message affiché lorsque tout va bien"], ["tipMid", "Ce qu'il lit entre les deux"], ["tipStop", "Ce qu'il lit à « stop »"]] as const).map(([k, l]) => <Field key={k} label={t(l)} htmlFor={`ex-${k}`}><Textarea id={`ex-${k}`} rows={2} maxLength={300} value={c[k]} onChange={(e) => set({ [k]: e.target.value })} /></Field>)}
          <p className="text-sm text-muted">{t("Vous recevez une notification quand un patient note une douleur « stop ».")}</p>
        </div>
      </details>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base"><input type="checkbox" checked={asTemplate} onChange={(e) => setAsTemplate(e.target.checked)} className="size-5 accent-accent" />{t("Garder aussi comme modèle pour d'autres patients")}</label>
      {error ? <p role="alert" className="text-base text-danger">{t(error)}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={pending} className="h-12 px-6 text-base max-sm:grow">{t(id ? "Enregistrer" : "Créer le programme")}</Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={onDone} className="h-12 px-6 text-base max-sm:grow">{t("Annuler")}</Button>
      </div>
    </form>
  );
}
