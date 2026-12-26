"use client";

import { useState } from "react";
import Link from "next/link";
import { Ban, Check, ChevronLeft, ChevronRight, Eraser } from "lucide-react";
import { useT } from "@/components/app-locale";
import { MonthPicker, Notice, useRun } from "@/components/planning/shifts-board";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { DAY_SHORT, addDays, dayLabel, dayNum, weekDays, weekRangeLabel } from "@/lib/planning";
import type { DayAvailability } from "@/lib/shifts";
import { setAvailability } from "@/server/actions/shifts";
import type { AvailabilityView } from "@/server/shifts";

type Kind = "yes" | "no" | "clear";

/** Mes disponibilités : choisir « Disponible » ou « Non disponible », puis toucher les jours. */
export function MyAvailability({ days, today }: { days: Record<string, DayAvailability>; today: string }) {
  const t = useT();
  const { msg, run } = useRun();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [kind, setKind] = useState<Kind>("yes");
  const [all, setAll] = useState(true);
  const [from, setFrom] = useState("17:00");
  const [to, setTo] = useState("22:00");
  // Affiché tout de suite ; en cas d'échec, l'état enregistré revient avec le message d'erreur.
  const [local, setLocal] = useState<Record<string, DayAvailability | null>>({});
  const value = (d: string) => (d in local ? local[d] : days[d]) ?? null;
  const hours = kind !== "clear" && !all;
  const apply = (list: string[]) => {
    const next: DayAvailability | null = kind === "clear" ? null : { available: kind === "yes", start: hours ? from : null, end: hours ? to : null };
    setLocal((l) => ({ ...l, ...Object.fromEntries(list.map((d) => [d, next])) }));
    run(list[0]!, () => setAvailability({ days: list, kind, start: hours ? from : null, end: hours ? to : null }), (r) => { if (!r.ok) setLocal((l) => Object.fromEntries(Object.entries(l).filter(([d]) => !list.includes(d)))); });
  };
  const same = (a: DayAvailability | null) => (kind === "clear" ? !a : !!a && a.available === (kind === "yes") && a.start === (hours ? from : null) && a.end === (hours ? to : null));
  const choice = (on: boolean) => cn("inline-flex min-h-12 grow items-center justify-center gap-2 rounded-2xl border px-4 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent", on ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border hover:border-border-strong");
  return (
    <Card>
      <CardHeader title={t("Mes disponibilités")} description={t("Choisissez une réponse, puis touchez les jours. Tout est enregistré automatiquement.")} />
      <div className="grid gap-8 p-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="space-y-5">
          <div className="flex flex-col gap-2" role="radiogroup" aria-label={t("Votre réponse")}>
            {([["yes", "Disponible", Check], ["no", "Non disponible", Ban], ["clear", "Effacer", Eraser]] as const).map(([k, l, Icon]) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={choice(kind === k)}><Icon className="size-5" aria-hidden="true" />{t(l)}</button>)}
          </div>
          {kind !== "clear" ? (
            <div className="space-y-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />{t("Toute la journée")}</label>
              {!all ? <div className="grid grid-cols-2 gap-3"><Field label={t("De")} htmlFor="av-from"><Input id="av-from" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label={t("À")} htmlFor="av-to"><Input id="av-to" type="time" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div> : null}
            </div>
          ) : null}
          <p className="text-base text-muted">{t("Touchez « Lun » pour remplir tous les lundis du mois.")}</p>
        </div>
        <div className="min-w-0 space-y-3">
          <Notice msg={msg?.ok ? null : msg} />
          <MonthPicker month={month} setMonth={setMonth} min={today} onWeekday={(l) => apply(l)}>
            {(d) => {
              const a = value(d);
              return (
                <button key={d} type="button" disabled={d < today || (hours && (!from || !to))} onClick={() => { if (!same(a)) apply([d]); }} aria-label={`${dayLabel(d)} : ${a ? (a.available ? "disponible" : "non disponible") : "rien d'indiqué"}${a?.start ? ` de ${a.start} à ${a.end}` : ""}`}
                  className={cn("flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border text-base transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30", a ? (a.available ? "border-transparent bg-success-soft text-success" : "border-transparent bg-danger-soft text-danger") : "border-border enabled:hover:border-border-strong")}>
                  <span className={cn("tabular-nums", d === today && "font-bold underline underline-offset-4")}>{dayNum(d)}</span>
                  {a ? (a.start ? <span className="text-xs leading-tight tabular-nums sm:text-sm"><span className="block sm:inline">{a.start}</span><span className="hidden sm:inline">–</span><span className="block sm:inline">{a.end}</span></span> : a.available ? <Check className="size-4" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />) : null}
                </button>
              );
            }}
          </MonthPicker>
        </div>
      </div>
    </Card>
  );
}

/** Toute l'équipe sur une semaine, pour le responsable. */
export function TeamAvailability({ monday, team, rows }: { monday: string; team: { id: string; name: string }[]; rows: AvailabilityView[] }) {
  const t = useT();
  const days = weekDays(monday);
  const nav = "flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <Card>
      <CardHeader title={t("Disponibilités de l'équipe")} description={weekRangeLabel(monday)} action={<div className="flex"><Link scroll={false} className={nav} aria-label={t("Semaine précédente")} href={`/app/planning/disponibilites?semaine=${addDays(monday, -7)}`}><ChevronLeft className="size-5" aria-hidden="true" /></Link><Link scroll={false} className={nav} aria-label={t("Semaine suivante")} href={`/app/planning/disponibilites?semaine=${addDays(monday, 7)}`}><ChevronRight className="size-5" aria-hidden="true" /></Link></div>} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] table-fixed text-sm">
          <thead><tr className="border-b border-border text-muted"><th scope="col" className="w-48 px-5 py-3 text-left font-medium">{t("Personne")}</th>{days.map((d, i) => <th key={d} scope="col" className="px-1 py-3 font-medium">{t(DAY_SHORT[i]!)} {dayNum(d)}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {team.map((m) => (
              <tr key={m.id}>
                <th scope="row" className="px-5 py-3 text-left font-medium"><span className="flex items-center gap-2.5"><Avatar name={m.name} size="sm" /><span className="min-w-0 break-words">{m.name}</span></span></th>
                {days.map((d) => {
                  const a = rows.find((r) => r.memberId === m.id && r.day === d);
                  return <td key={d} className="p-1 text-center">{a ? <span className={cn("flex min-h-11 items-center justify-center rounded-xl px-1 font-medium tabular-nums", a.available ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>{a.start ? <>{a.start}<br />{a.end}</> : a.available ? <Check className="size-4" aria-label={t("Disponible")} /> : <Ban className="size-4" aria-label={t("Non disponible")} />}</span> : <span className="text-muted" aria-label={t("Rien d'indiqué")}>–</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-5 py-4 text-sm text-muted"><span className="inline-flex items-center gap-1.5"><Check className="size-4 text-success" aria-hidden="true" />{t("Disponible")}</span><span className="inline-flex items-center gap-1.5"><Ban className="size-4 text-danger" aria-hidden="true" />{t("Non disponible")}</span></p>
    </Card>
  );
}
