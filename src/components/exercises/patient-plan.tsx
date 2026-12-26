"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Phone, Play } from "lucide-react";
import { DaysCalendar, PainChart } from "@/components/exercises/progress";
import { cn } from "@/lib/cn";
import { editableDay, emptyDay, planStats, worst, zoneOf, type DayLog, type PlanContent } from "@/lib/exercises";
import { fill, patientText, type PatientLocale } from "@/lib/exercises-text";
import { addDays } from "@/lib/planning";
import { saveMyDay } from "@/server/actions/exercises";

type P = { token: string; locale: PatientLocale; pro: string; phone: string | null; startsOn: string; endsOn: string | null; stage: number; today: string; content: PlanContent; logs: DayLog[] };
type Save = { state: "idle" | "saving" | "saved" } | { state: "error"; code: string; day: string };
const CARD = "rounded-3xl bg-surface p-5 sm:p-6";

function Scale({ label, value, onChange, disabled, limits, low, high }: { label: string; value: number | null; onChange: (v: number | null) => void; disabled: boolean; limits: PlanContent; low: string; high: string }) {
  const color = { ok: "border-success bg-success text-surface", mid: "border-warning bg-warning text-surface", stop: "border-danger bg-danger text-surface" };
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 flex w-full items-baseline justify-between gap-3 text-lg font-semibold"><span>{label}</span><span className="tabular-nums">{value ?? "–"}/10</span></legend>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
        {Array.from({ length: 11 }, (_, v) => (
          <button key={v} type="button" aria-pressed={value === v} aria-label={`${v}/10`} onClick={() => onChange(value === v ? null : v)}
            className={cn("min-h-12 rounded-xl border text-lg font-semibold tabular-nums transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50", value === v ? color[zoneOf(v, limits)] : "border-border-strong bg-surface hover:bg-surface-muted")}>{v}</button>
        ))}
      </div>
      <p className="mt-1.5 flex justify-between text-sm text-muted"><span>{low}</span><span>{high}</span></p>
    </fieldset>
  );
}

/** Le programme du patient, un jour à la fois : cocher, noter sa douleur, valider. Tout s'enregistre automatiquement. */
export function PatientPlan({ children, ...p }: P & { children?: React.ReactNode }) {
  const x = patientText(p.locale);
  const [logs, setLogs] = useState(p.logs);
  const lastDay = p.endsOn && p.endsOn < p.today ? p.endsOn : p.today;
  const [day, setDay] = useState(lastDay);
  const [save, setSave] = useState<Save>({ state: "idle" });
  const all = useRef(new Map(p.logs.map((l) => [l.day, l])));
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const queue = useRef(Promise.resolve());

  const log = logs.find((l) => l.day === day) ?? emptyDay(day, p.stage);
  const stage = p.content.stages[Math.min(log.stage, p.content.stages.length - 1)]!;
  const can = editableDay(day, p.today, p.startsOn, p.endsOn);
  const stats = planStats(logs, p.startsOn, p.endsOn, p.today);
  const w = worst(log), zone = w === null ? null : zoneOf(w, p.content);
  const tip = zone === "ok" ? p.content.tipOk : zone === "mid" ? p.content.tipMid : zone === "stop" ? p.content.tipStop : "";
  const asks = p.content.askMorning || p.content.askDuring;

  const send = (d: string) => {
    clearTimeout(timers.current.get(d)); timers.current.delete(d);
    setSave({ state: "saving" });
    // Une à la fois, et toujours la dernière version de la journée.
    queue.current = queue.current.then(async () => {
      const l = all.current.get(d);
      if (!l) return;
      const r = await saveMyDay({ token: p.token, day: d, validated: l.validated, content: { stage: l.stage, done: l.done, morning: l.morning, during: l.during, note: l.note } }).catch(() => ({ ok: false as const, error: "OFFLINE" }));
      if (!r.ok) setSave({ state: "error", code: r.error, day: d });
      else if (!timers.current.size) setSave({ state: "saved" });
    });
  };
  const change = (patch: Partial<DayLog>, wait = 0) => {
    if (!can) return;
    const next = { ...(all.current.get(day) ?? emptyDay(day, p.stage)), ...patch };
    all.current.set(day, next);
    setLogs([...all.current.values()].sort((a, b) => a.day.localeCompare(b.day)));
    clearTimeout(timers.current.get(day));
    const d = day;
    timers.current.set(d, setTimeout(() => send(d), wait));
  };
  // Quitter la page pendant qu'on écrit une remarque : on envoie tout de suite ce qui attend.
  useEffect(() => {
    const flush = () => { if (document.visibilityState === "hidden") for (const d of [...timers.current.keys()]) send(d); };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  });

  const date = new Intl.DateTimeFormat(p.locale === "nl" ? "nl-BE" : p.locale === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`)).replace(/^./, (c) => c.toUpperCase());
  const arrow = "flex size-12 items-center justify-center rounded-full border border-border-strong transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-3 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35";

  return (
    <>
      <header>
        <p className="text-base text-muted">{fill(x.by, { pro: p.pro })}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-balance">{p.content.title}</h1>
        {p.content.goal ? <p className="mt-2 text-lg text-muted">{p.content.goal}</p> : null}
      </header>
      <dl className={cn("grid gap-3", stats.pain7 === null ? "grid-cols-2" : "grid-cols-3")}>
        {[[`${stats.done}/${stats.elapsed}`, x.daysDone], [stats.streak, x.streak], ...(stats.pain7 === null ? [] : [[String(stats.pain7).replace(".", p.locale === "en" ? "." : ","), x.pain7]])].map(([v, l]) => (
          <div key={l} className="flex flex-col-reverse justify-end rounded-3xl bg-surface p-4"><dt className="text-sm text-muted">{l}</dt><dd className="text-3xl font-bold tracking-tight tabular-nums">{v}</dd></div>
        ))}
      </dl>

      <section className={cn(CARD, "space-y-6")} aria-labelledby="jour">
        <div className="flex items-center justify-between gap-3">
          <button type="button" aria-label={x.prev} disabled={day <= p.startsOn} onClick={() => setDay(addDays(day, -1))} className={arrow}><ChevronLeft className="size-6" aria-hidden="true" /></button>
          <div className="min-w-0 text-center">
            <h2 id="jour" className="text-xl font-bold tracking-tight" aria-live="polite">{day === p.today ? x.today : date}</h2>
            <p className="text-base text-muted">{day === p.today ? date : null}{p.content.stages.length > 1 ? <span className="block">{stage.name || fill(x.stage, { n: log.stage + 1, total: p.content.stages.length })}</span> : null}</p>
          </div>
          <button type="button" aria-label={x.next} disabled={day >= lastDay} onClick={() => setDay(addDays(day, 1))} className={arrow}><ChevronRight className="size-6" aria-hidden="true" /></button>
        </div>

        <ul className="space-y-3">
          {stage.items.map((i) => {
            const on = log.done.includes(i.id);
            return (
              <li key={i.id} className={cn("rounded-2xl border transition-colors duration-150", on ? "border-success/50 bg-success-soft" : "border-border-strong")}>
                <label className={cn("flex items-start gap-4 p-4", can ? "cursor-pointer" : "cursor-not-allowed")}>
                  <input type="checkbox" checked={on} disabled={!can} onChange={() => change({ done: on ? log.done.filter((d) => d !== i.id) : [...log.done, i.id] })} className="peer sr-only" />
                  <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border-2 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent", on ? "border-success bg-success text-surface" : "border-border-strong bg-surface")} aria-hidden="true">{on ? <Check className="size-5" /> : null}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg leading-snug font-semibold break-words">{i.name}</span>
                    {i.freq !== "daily" ? <span className="mt-1 inline-block rounded-full bg-accent-soft px-2.5 py-0.5 text-sm font-medium text-accent-soft-foreground">{x.freq[i.freq]}</span> : null}
                    {i.detail ? <span className="mt-1 block text-base break-words whitespace-pre-line text-muted">{i.detail}</span> : null}
                  </span>
                </label>
                {i.video ? <a href={i.video} target="_blank" rel="noopener noreferrer nofollow" className="ml-16 inline-flex min-h-11 items-center gap-2 pb-3 text-base font-semibold text-accent hover:text-accent-hover"><Play className="size-5" aria-hidden="true" />{x.video}</a> : null}
              </li>
            );
          })}
        </ul>
        {stage.avoid ? <p className="flex gap-3 rounded-2xl bg-danger-soft p-4 text-base"><CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" /><span className="min-w-0 break-words"><b>{x.avoid} : </b>{stage.avoid}</span></p> : null}

        {asks ? (
          <div className="space-y-6">
            {p.content.askMorning ? <Scale label={x.morning} value={log.morning} onChange={(v) => change({ morning: v })} disabled={!can} limits={p.content} low={x.scaleLow} high={x.scaleHigh} /> : null}
            {p.content.askDuring ? <Scale label={x.during} value={log.during} onChange={(v) => change({ during: v })} disabled={!can} limits={p.content} low={x.scaleLow} high={x.scaleHigh} /> : null}
            {zone ? <p role="status" className={cn("rounded-2xl p-4 text-base break-words", { ok: "bg-success-soft", mid: "bg-warning-soft", stop: "bg-danger-soft" }[zone])}><b className="block text-lg">{x[zone]}</b>{tip}</p> : null}
          </div>
        ) : null}

        <div>
          <label htmlFor="note" className="mb-2 block text-lg font-semibold">{x.note}</label>
          <textarea id="note" rows={3} maxLength={600} disabled={!can} value={log.note} placeholder={x.notePh} onChange={(e) => change({ note: e.target.value }, 800)} className="w-full rounded-2xl border border-border-strong bg-surface p-4 text-base placeholder:text-muted focus-visible:outline-3 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60" />
        </div>

        {can ? (
          <button type="button" aria-pressed={log.validated} onClick={() => change({ validated: !log.validated })} className={cn("flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-5 text-lg font-bold transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent", log.validated ? "border border-success bg-success-soft text-success" : "bg-accent text-accent-foreground hover:bg-accent-hover")}>
            {log.validated ? <><Check className="size-6" aria-hidden="true" />{x.undone}</> : x.done}
          </button>
        ) : <p className="text-center text-base text-muted">{day > p.today ? x.future : x.closed}</p>}
        {save.state === "error" ? (
          <p role="alert" className="text-center text-base text-danger">{(x as unknown as Record<string, string>)[save.code] ?? x.OFFLINE} <button type="button" onClick={() => send(save.day)} className="inline-flex min-h-11 items-center font-semibold underline">{x.retry}</button></p>
        ) : <p role="status" className="min-h-6 text-center text-base text-muted">{save.state === "saving" ? x.saving : save.state === "saved" ? x.saved : ""}</p>}
      </section>

      {children}
      <section className={cn(CARD, "space-y-4")}>
        <h2 className="text-xl font-bold tracking-tight">{x.calendar}</h2>
        <DaysCalendar logs={logs} startsOn={p.startsOn} endsOn={p.endsOn} today={p.today} locale={p.locale} limits={p.content} selected={day} onSelect={(d) => { setDay(d); document.getElementById("jour")?.scrollIntoView({ block: "center", behavior: "smooth" }); }} words={{ validated: x.validated, missed: x.missed, today: x.today }} />
      </section>
      {logs.filter((l) => worst(l) !== null).length > 1 ? <section className={cn(CARD, "space-y-4")}><h2 className="text-xl font-bold tracking-tight">{x.chart}</h2><PainChart logs={logs} limits={p.content} locale={p.locale} label={x.chart} /></section> : null}
      {p.content.stages.length > 1 ? (
        <details className={cn(CARD, "group")}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-xl font-bold tracking-tight">{x.steps}<ChevronDown className="size-6 transition-transform duration-150 group-open:rotate-180" aria-hidden="true" /></summary>
          <ol className="mt-4 space-y-3">
            {p.content.stages.map((s, i) => <li key={i} className={cn("rounded-2xl border p-4 text-base", i === p.stage ? "border-accent" : "border-border")}><p className="font-semibold">{s.name || fill(x.stage, { n: i + 1, total: p.content.stages.length })}{i === p.stage ? ` (${x.current})` : ""}</p><p className="mt-1 text-muted">{s.items.map((e) => e.name).join(", ")}</p></li>)}
          </ol>
        </details>
      ) : null}
      <footer className="space-y-3 text-center text-base text-muted">
        {p.phone ? <a href={`tel:${p.phone.replace(/[^+0-9]/g, "")}`} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-border-strong bg-surface px-5 font-semibold text-text transition-colors duration-150 hover:bg-surface-muted"><Phone className="size-5" aria-hidden="true" />{fill(x.call, { pro: p.pro })}</a> : null}
        <p>{fill(x.privacy, { pro: p.pro })}</p>
      </footer>
    </>
  );
}
