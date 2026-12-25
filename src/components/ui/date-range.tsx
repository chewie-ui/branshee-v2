"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useAppLocale, useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { addDay, addMonth, dayCount, dayText, monthCells, pickDay, type DateRange } from "@/lib/calendar-grid";

/**
 * Choix d'une période sur un calendrier qui s'ouvre sous le champ : premier jour, puis dernier jour.
 * Il pousse la suite du formulaire au lieu de flotter : rien n'est jamais coupé par une carte ou une fenêtre.
 */
export function DateRangePicker({ id, value, onChange, today, min, marked }: { id: string; value: DateRange; onChange: (r: DateRange) => void; today: string; /** Premier jour possible. */ min?: string; /** Jours qui ont déjà un congé (point sous le chiffre). */ marked?: string[] }) {
  const t = useT();
  const locale = useAppLocale() === "en" ? "en-GB" : "fr-BE";
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [hover, setHover] = useState("");
  const [month, setMonth] = useState((value.from || today).slice(0, 7));
  const [focus, setFocus] = useState(value.from || today);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const marks = new Set(marked);
  const end = picking && hover > value.from ? hover : value.to;
  const n = value.from ? dayCount(value.from, value.to) : 0;
  const text = !value.from ? t("Choisissez les dates")
    : n === 1 ? dayText(value.from, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : t("Du {a} au {b}", { a: dayText(value.from, locale, { day: "numeric", month: "long", ...(value.from.slice(0, 4) !== value.to.slice(0, 4) ? { year: "numeric" } : {}) }), b: dayText(value.to, locale, { day: "numeric", month: "long", year: "numeric" }) });

  const toggle = (o: boolean) => {
    setOpen(o);
    setPicking(false);
    setHover("");
    if (o) { setMonth((value.from || today).slice(0, 7)); setFocus(value.from || today); }
  };
  const pick = (d: string) => {
    const r = pickDay(value, picking, d);
    onChange(r.range);
    setPicking(r.picking);
    setHover("");
    setFocus(d);
    if (!r.picking) { setOpen(false); trigger.current?.focus({ preventScroll: true }); }
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); toggle(false); trigger.current?.focus(); return; }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const from = (e.target as HTMLElement).dataset.day;
    if (!step || !from) return;
    e.preventDefault();
    const d = addDay(from, step);
    if (min && d < min) return;
    setFocus(d);
    if (picking) setHover(d);
    if (!box.current?.querySelector<HTMLElement>(`[data-day="${d}"]`)?.offsetParent) setMonth(d.slice(0, 7));
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-day="${d}"]`)?.focus());
  };

  const grid = (m: string) => {
    const cells = monthCells(m);
    const tab = focus.startsWith(m) ? focus : m === month && !focus.startsWith(addMonth(month, 1)) ? cells.find((d) => d && (!min || d >= min)) : null;
    return (
      <div className="grid grid-cols-7 gap-y-1" role="group" aria-label={dayText(`${m}-01`, locale, { month: "long", year: "numeric" })}>
        {Array.from({ length: 7 }, (_, i) => <span key={i} aria-hidden="true" className="pb-1 text-center text-sm text-muted">{dayText(addDay("2024-01-01", i), locale, { weekday: "short" }).replace(".", "").slice(0, 2)}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`v${i}`} />;
          const a = d === value.from, b = !!value.from && d === end;
          const inside = !!value.from && d > value.from && d < end;
          return (
            <span key={d} className={cn("flex justify-center", (inside || ((a || b) && value.from !== end)) && "bg-accent-soft", a && "rounded-l-full", b && "rounded-r-full", inside && i % 7 === 0 && "rounded-l-full", inside && i % 7 === 6 && "rounded-r-full")}>
              <button type="button" data-day={d} disabled={!!min && d < min} tabIndex={d === tab ? 0 : -1} aria-pressed={a || b || inside} aria-current={d === today ? "date" : undefined}
                aria-label={dayText(d, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (marks.has(d) ? `, ${t("congé déjà prévu")}` : "")}
                onClick={() => pick(d)} onPointerEnter={(e) => { if (picking && e.pointerType === "mouse") setHover(d); }}
                className={cn("relative flex size-11 items-center justify-center rounded-full text-base tabular-nums transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-35",
                  a || b ? "bg-accent font-semibold text-accent-foreground" : inside ? "text-accent-soft-foreground" : "text-text enabled:hover:bg-surface-muted", d === today && !a && !b && "font-semibold ring-1 ring-border-strong ring-inset")}>
                {Number(d.slice(8))}
                {marks.has(d) ? <span className="absolute bottom-1.5 size-1 rounded-full bg-current" aria-hidden="true" /> : null}
              </button>
            </span>
          );
        })}
      </div>
    );
  };
  const nav = "flex size-11 items-center justify-center rounded-full text-text transition-colors enabled:hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-35";
  const title = (m: string) => dayText(`${m}-01`, locale, { month: "long", year: "numeric" });

  return (
    <div ref={box} className="@container" onKeyDown={keys}>
      <button ref={trigger} id={id} type="button" aria-expanded={open} aria-controls={`${id}-cal`} onClick={() => toggle(!open)} className={cn("flex min-h-12 w-full items-center gap-3 rounded-lg border bg-surface px-3 py-2 text-left text-base transition-colors hover:border-muted focus-visible:outline-2 focus-visible:outline-accent/30", open ? "border-accent" : "border-border-strong")}>
        <CalendarDays className="size-5 shrink-0 text-muted" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className={cn("inline-block first-letter:uppercase", value.from ? "font-medium" : "text-muted")}>{text}</span>
          {n > 1 ? <span className="block text-sm text-muted @md:ml-2 @md:inline @md:text-base">{t("{n} jours", { n })}</span> : null}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
      </button>
      <div id={`${id}-cal`} inert={!open} className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="min-h-0 overflow-hidden">
          <div className="mt-2 rounded-2xl border border-border p-3 @md:p-5" onPointerLeave={() => setHover("")}>
            <div className="mb-3 flex items-center gap-2">
              <button type="button" className={nav} aria-label={t("Mois précédent")} disabled={!!min && month <= min.slice(0, 7)} onClick={() => setMonth(addMonth(month, -1))}><ChevronLeft className="size-5" aria-hidden="true" /></button>
              <div className="grid flex-1 grid-cols-1 gap-8 text-center text-base font-semibold @2xl:grid-cols-2" aria-live="polite">
                <span className="inline-block first-letter:uppercase">{title(month)}</span>
                <span className="hidden first-letter:uppercase @2xl:inline-block">{title(addMonth(month, 1))}</span>
              </div>
              <button type="button" className={nav} aria-label={t("Mois suivant")} onClick={() => setMonth(addMonth(month, 1))}><ChevronRight className="size-5" aria-hidden="true" /></button>
            </div>
            <div key={month} className="grid animate-[win-fade_200ms_ease-out] grid-cols-1 gap-8 motion-reduce:animate-none @2xl:grid-cols-2">
              {grid(month)}
              <div className="hidden @2xl:block">{grid(addMonth(month, 1))}</div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 flex-1 basis-56 text-sm text-muted">{picking ? t("Sélectionnez le dernier jour, ou à nouveau le même jour pour une seule journée.") : t("Sélectionnez le premier jour.")}</p>
              {picking ? <Button variant="secondary" size="sm" onClick={() => { toggle(false); trigger.current?.focus({ preventScroll: true }); }}>{t("Un seul jour")}</Button> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
