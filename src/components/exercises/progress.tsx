import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { worst, zoneOf, type DayLog, type PlanContent } from "@/lib/exercises";
import { addDays, mondayOf } from "@/lib/planning";

export const ZONE = { ok: "text-success", mid: "text-warning", stop: "text-danger" } as const;
const noon = (d: string) => new Date(`${d}T12:00:00Z`);
const intl = (l: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(l === "nl" ? "nl-BE" : l === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", ...o });

/** Les jours du programme, semaine par semaine : fait, pas fait, et la douleur la plus forte du jour. */
export function DaysCalendar({ logs, startsOn, endsOn, today, locale, limits, selected, onSelect, words }: { logs: DayLog[]; startsOn: string; endsOn: string | null; today: string; locale: string; limits: Pick<PlanContent, "okMax" | "stopMin">; selected?: string; onSelect?: (day: string) => void; words: { validated: string; missed: string; today: string } }) {
  const end = endsOn ?? (today > startsOn ? today : startsOn);
  // Six semaines au plus : les dernières.
  let from = mondayOf(startsOn);
  const to = addDays(mondayOf(end), 6);
  while (addDays(from, 41) < to) from = addDays(from, 7);
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const by = new Map(logs.map((l) => [l.day, l]));
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {days.slice(0, 7).map((d) => <span key={d} className="pb-1 text-center text-sm text-muted" aria-hidden="true">{intl(locale, { weekday: "short" }).format(noon(d)).replace(".", "")}</span>)}
      {days.map((d) => {
        const inside = d >= startsOn && (!endsOn || d <= endsOn);
        if (!inside) return <span key={d} />;
        const l = by.get(d), v = worst(l), past = d < today, ok = !!l?.validated;
        const label = `${intl(locale, { day: "numeric", month: "long" }).format(noon(d))}${d === today ? `, ${words.today}` : ""}${ok ? `, ${words.validated}` : past ? `, ${words.missed}` : ""}${v !== null ? `, ${v}/10` : ""}`;
        const cls = cn("flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border text-base tabular-nums", ok ? "border-success/40 bg-success-soft font-semibold" : past ? "border-dashed border-border-strong text-muted" : "border-border text-muted", d === today && "ring-2 ring-accent ring-inset", d === selected && "outline-3 outline-offset-1 outline-accent");
        const inner = <><span>{Number(d.slice(8))}</span>{v !== null ? <span className={cn("text-sm font-semibold", ZONE[zoneOf(v, limits)])}>{v}</span> : ok ? <Check className="size-4 text-success" aria-hidden="true" /> : null}</>;
        return onSelect && d <= today
          ? <button key={d} type="button" aria-label={label} aria-pressed={d === selected} onClick={() => onSelect(d)} className={cn(cls, "transition-colors duration-150 hover:border-accent focus-visible:outline-3 focus-visible:outline-accent")}>{inner}</button>
          : <span key={d} role="img" aria-label={label} className={cls}>{inner}</span>;
      })}
    </div>
  );
}

/** Courbe de la douleur (0 à 10). La ligne pointillée est la limite fixée par le pro. */
export function PainChart({ logs, limits, locale, label }: { logs: DayLog[]; limits: Pick<PlanContent, "okMax" | "stopMin">; locale: string; label: string }) {
  const pts = logs.map((l) => ({ day: l.day, v: worst(l) })).filter((p): p is { day: string; v: number } => p.v !== null).slice(-42);
  if (pts.length < 2) return null;
  const W = 400, H = 180, L = 26, R = 10, T = 10, B = 26;
  const t0 = noon(pts[0]!.day).getTime(), span = Math.max(1, noon(pts.at(-1)!.day).getTime() - t0);
  const x = (d: string) => L + ((noon(d).getTime() - t0) / span) * (W - L - R), y = (v: number) => T + (1 - v / 10) * (H - T - B);
  const f = intl(locale, { day: "numeric", month: "short" });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} : ${pts.map((p) => `${f.format(noon(p.day))} ${p.v}/10`).join(", ")}`} className="w-full">
      {[0, 5, 10].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="stroke-border" /><text x={L - 8} y={y(v) + 5} textAnchor="end" className="fill-muted text-[13px]">{v}</text></g>)}
      <line x1={L} x2={W - R} y1={y(limits.okMax)} y2={y(limits.okMax)} strokeDasharray="5 6" strokeWidth="1.5" className="stroke-success" />
      <polyline points={pts.map((p) => `${x(p.day).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-accent" />
      {pts.map((p) => <circle key={p.day} cx={x(p.day)} cy={y(p.v)} r="3.5" className="fill-accent" />)}
      <text x={L} y={H - 6} className="fill-muted text-[13px]">{f.format(noon(pts[0]!.day))}</text><text x={W - R} y={H - 6} textAnchor="end" className="fill-muted text-[13px]">{f.format(noon(pts.at(-1)!.day))}</text>
    </svg>
  );
}
