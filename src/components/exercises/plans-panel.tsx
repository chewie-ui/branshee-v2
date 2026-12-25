"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Dumbbell, Mail, MessageCircle, Pencil, Plus } from "lucide-react";
import { useT } from "@/components/app-locale";
import { PlanEditor } from "@/components/exercises/plan-editor";
import { DaysCalendar, PainChart, ZONE } from "@/components/exercises/progress";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { attention, blankPlan, planStats, worst, zoneOf, type PlanContent } from "@/lib/exercises";
import { deletePlan, updatePlan } from "@/server/actions/exercises";
import type { PlanView } from "@/server/exercises";

const BOX = "rounded-[22px] border border-border bg-surface p-5 sky:border-transparent";
type Plan = PlanView & { url: string; qr: string };

/** Fiche patient › Exercices : le programme, le lien à donner, et ce que le patient a fait. */
export function PlansPanel({ customer, plans, templates, today, canManage }: { customer: { id: string; first: string; phone: string | null; email: string | null }; plans: Plan[]; templates: { id: string; content: PlanContent }[]; today: string; canManage: boolean }) {
  const t = useT();
  const [edit, setEdit] = useState<string | null>(null);
  const active = plans.filter((p) => p.status === "active"), old = plans.filter((p) => p.status !== "active");
  if (edit) {
    const p = plans.find((x) => x.id === edit);
    return <PlanEditor key={edit} customerId={customer.id} id={p?.id} initial={p?.content ?? blankPlan()} startsOn={p?.startsOn ?? today} endsOn={p?.endsOn ?? null} templates={templates} onDone={() => setEdit(null)} />;
  }
  return (
    <div className="space-y-6">
      {!active.length ? (
        <div className={cn(BOX, "py-10 text-center")}>
          <Dumbbell className="mx-auto size-10 text-accent" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-semibold">{t("Des exercices à faire à la maison")}</h2>
          <p className="mx-auto mt-2 max-w-md text-base text-muted">{t("Écrivez le programme, donnez le lien. Votre patient coche ses exercices et note sa douleur sur son téléphone, vous suivez ici.")}</p>
          {canManage ? <Button className="mt-6 h-12 px-6 text-base" icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setEdit("new")}>{t("Créer un programme")}</Button> : null}
        </div>
      ) : null}
      {active.map((p) => <PlanCard key={p.id} p={p} customer={customer} canManage={canManage} onEdit={() => setEdit(p.id)} />)}
      {active.length && canManage ? <Button variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setEdit("new")}>{t("Créer un autre programme")}</Button> : null}
      {old.length ? (
        <details className={cn(BOX, "group")}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-lg font-semibold">{t("Programmes terminés")} ({old.length})<ChevronDown className="size-5 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180" aria-hidden="true" /></summary>
          <ul className="mt-2 divide-y divide-border">{old.map((p) => <OldPlan key={p.id} p={p} canManage={canManage} />)}</ul>
        </details>
      ) : null}
    </div>
  );
}

function useAct() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => { setError(null); const r = await fn().catch(() => ({ ok: false, error: "Pas de connexion. Réessayez." })); if (!r.ok) setError(r.error ?? "Action impossible."); router.refresh(); });
  return { act, error, pending };
}

function OldPlan({ p, canManage }: { p: Plan; canManage: boolean }) {
  const t = useT();
  const { act, error, pending } = useAct();
  const [sure, setSure] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <span className="min-w-0 flex-1 basis-48"><span className="block text-base font-semibold break-words">{p.content.title}</span><span className="block text-base text-muted">{t("{n} jours faits", { n: p.logs.filter((l) => l.validated).length })}</span>{error ? <span role="alert" className="block text-danger">{t(error)}</span> : null}</span>
      {canManage ? <><Button variant="secondary" disabled={pending} onClick={() => act(() => updatePlan(p.id, "resume"))}>{t("Reprendre")}</Button><Button variant={sure ? "danger" : "ghost"} disabled={pending} onClick={() => (sure ? act(() => deletePlan(p.id)) : setSure(true))}>{t(sure ? "Oui, tout supprimer" : "Supprimer")}</Button></> : null}
    </li>
  );
}

function PlanCard({ p, customer, canManage, onEdit }: { p: Plan; customer: { first: string; phone: string | null; email: string | null }; canManage: boolean; onEdit: () => void }) {
  const t = useT();
  const { act, error, pending } = useAct();
  const [copied, setCopied] = useState(false);
  const [sure, setSure] = useState<"link" | "finish" | null>(null);
  const c = p.content, s = planStats(p.logs, p.startsOn, p.endsOn, p.today), flag = attention(p.logs, c, p.startsOn, p.today), many = c.stages.length > 1;
  const day = (d: string) => new Intl.DateTimeFormat(t.locale === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));
  const items = new Map(c.stages.flatMap((x) => x.items.map((i) => [i.id, i.name] as const)));
  const text = t("Bonjour {nom}, voici vos exercices : {lien}", { nom: customer.first, lien: p.url });
  const share = "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border-strong px-5 text-base font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent max-sm:grow";
  const recent = [...p.logs].reverse().filter((l) => l.validated || l.done.length || l.note || worst(l) !== null).slice(0, 14);
  return (
    <article className="space-y-4">
      <div className={cn(BOX, "space-y-5")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-xl font-semibold break-words">{c.title}</h2>
            <p className="text-base text-muted">{t("Depuis le {date}", { date: day(p.startsOn) })}{p.endsOn ? `, ${t("jusqu'au {date}", { date: day(p.endsOn) })}` : ""}</p>
          </div>
          {canManage ? <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden="true" />} onClick={onEdit}>{t("Modifier")}</Button> : null}
        </div>
        {flag ? <p className={cn("rounded-2xl p-4 text-base font-medium", flag === "pain" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>{t(flag === "pain" ? "Douleur forte notée ces trois derniers jours." : "Aucun exercice validé depuis {n} jours.", { n: s.missed })}</p> : null}
        <dl className="grid grid-cols-3 gap-3">
          {([[`${s.done}/${s.elapsed}`, t("jours faits")], [s.streak, t("d'affilée")], [s.pain7 === null ? "–" : String(s.pain7).replace(".", t.locale === "en" ? "." : ","), t("douleur, 7 jours")]] as const).map(([v, l]) => <div key={l} className="flex flex-col-reverse justify-end"><dt className="text-sm text-muted">{l}</dt><dd className="text-3xl font-bold tracking-tight tabular-nums">{v}</dd></div>)}
        </dl>
        {many ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-muted p-4">
            <p className="min-w-0 flex-1 basis-48 text-base"><span className="block text-muted">{t("Étape {n} sur {total}", { n: p.stage + 1, total: c.stages.length })}</span><b className="break-words">{c.stages[p.stage]!.name || t("Étape {n}", { n: p.stage + 1 })}</b></p>
            {canManage ? <div className="flex flex-wrap gap-2 max-sm:w-full">{p.stage > 0 ? <Button variant="secondary" disabled={pending} icon={<ArrowLeft className="size-4" aria-hidden="true" />} onClick={() => act(() => updatePlan(p.id, "back"))} className="max-sm:grow">{t("Étape d'avant")}</Button> : null}{p.stage < c.stages.length - 1 ? <Button disabled={pending} icon={<ArrowRight className="size-4" aria-hidden="true" />} onClick={() => act(() => updatePlan(p.id, "next"))} className="max-sm:grow">{t("Étape suivante")}</Button> : null}</div> : null}
          </div>
        ) : null}
        {error ? <p role="alert" className="text-base text-danger">{t(error)}</p> : null}
      </div>

      <div className={cn(BOX, "flex flex-wrap items-center gap-5")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- image générée dans la page */}
        <img src={p.qr} alt={t("QR code du programme")} width={132} height={132} className="rounded-xl bg-white p-1 max-sm:hidden" />
        <div className="min-w-0 flex-1 basis-64 space-y-3">
          <div><h3 className="text-lg font-semibold">{t("Donner le programme à {nom}", { nom: customer.first })}</h3><p className="text-base text-muted">{t("Un lien personnel, sans compte à créer. Ne le donnez qu'à cette personne.")}</p></div>
          <div className="flex flex-wrap gap-2">
            {customer.phone ? <a className={share} target="_blank" rel="noopener noreferrer" href={`https://wa.me/${customer.phone}?text=${encodeURIComponent(text)}`}><MessageCircle className="size-5" aria-hidden="true" />WhatsApp</a> : null}
            {customer.email ? <a className={share} href={`mailto:${customer.email}?subject=${encodeURIComponent(t("Vos exercices"))}&body=${encodeURIComponent(text)}`}><Mail className="size-5" aria-hidden="true" />{t("E-mail")}</a> : null}
            <button type="button" className={share} onClick={async () => { try { await navigator.clipboard.writeText(p.url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt(t("Copiez ce lien"), p.url); } }}>{copied ? <Check className="size-5 text-success" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}<span aria-live="polite">{t(copied ? "Lien copié" : "Copier le lien")}</span></button>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className={cn(BOX, "space-y-4")}><h3 className="text-lg font-semibold">{t("Ses jours")}</h3><DaysCalendar logs={p.logs} startsOn={p.startsOn} endsOn={p.endsOn} today={p.today} locale={t.locale} limits={c} words={{ validated: t("fait"), missed: t("pas fait"), today: t("aujourd'hui") }} /><p className="text-sm text-muted">{t("Le chiffre est sa douleur la plus forte du jour, sur 10.")}</p></div>
        <div className="space-y-4">
          {p.logs.filter((l) => worst(l) !== null).length > 1 ? <div className={cn(BOX, "space-y-4")}><h3 className="text-lg font-semibold">{t("Sa douleur")}</h3><PainChart logs={p.logs} limits={c} locale={t.locale} label={t("Sa douleur")} /></div> : null}
          <div className={BOX}>
            <h3 className="text-lg font-semibold">{t("Jour par jour")}</h3>
            {recent.length ? (
              <ul className="mt-2 divide-y divide-border">
                {recent.map((l) => {
                  const v = worst(l), total = c.stages[Math.min(l.stage, c.stages.length - 1)]!.items;
                  const missing = total.filter((i) => !l.done.includes(i.id)).map((i) => items.get(i.id)!);
                  return (
                    <li key={l.day} className="py-3 text-base">
                      <p className="flex items-baseline justify-between gap-3"><span className="font-semibold first-letter:uppercase">{day(l.day)}</span>{v !== null ? <span className={cn("font-semibold tabular-nums", ZONE[zoneOf(v, c)])}>{v}/10</span> : null}</p>
                      <p className="text-muted">{missing.length ? `${t("{n} sur {total} exercices", { n: total.length - missing.length, total: total.length })}. ${t("Pas fait :")} ${missing.join(", ")}` : t("Tous les exercices faits")}{l.validated ? "" : `. ${t("Journée pas validée")}`}</p>
                      {l.note ? <p className="mt-1 break-words whitespace-pre-line">« {l.note} »</p> : null}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mt-2 text-base text-muted">{t("Aucune activité pour l'instant. Les exercices cochés par votre patient apparaîtront ici.")}</p>}
          </div>
        </div>
      </div>
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Button variant={sure === "finish" ? "primary" : "ghost"} disabled={pending} onClick={() => (sure === "finish" ? act(() => updatePlan(p.id, "finish")) : setSure("finish"))}>{t(sure === "finish" ? "Oui, terminer ce programme" : "Terminer le programme")}</Button>
          <Button variant={sure === "link" ? "danger" : "ghost"} disabled={pending} onClick={() => { if (sure === "link") { act(() => updatePlan(p.id, "link")); setSure(null); } else setSure("link"); }}>{t(sure === "link" ? "Oui, l'ancien lien ne fonctionnera plus" : "Changer le lien")}</Button>
        </div>
      ) : null}
    </article>
  );
}
