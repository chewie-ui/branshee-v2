"use client";

import { useEffect, useRef, useState, useTransition, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useAppLocale, useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { addDay, addMonth, dayText, monthCells } from "@/lib/calendar-grid";
import { busyDays } from "@/server/actions/agenda-days";

const PANEL_W = 360;

/**
 * Période affichée dans l'agenda : au clic, un calendrier pour aller directement à une année, un mois ou un jour.
 * Un point signale les jours (et les mois) où il y a déjà un rendez-vous.
 */
export function DateJump({ label, current, today, href, dayView, member }: { label: string; /** Jour affiché, « AAAA-MM-JJ ». */ current: string; today: string; /** Adresse de la vue actuelle : seuls la date et la vue y changent. */ href: string; /** Vue ouverte par un clic sur un jour. */ dayView: string; member?: string }) {
  const t = useT();
  const locale = useAppLocale() === "en" ? "en-GB" : "fr-BE";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [month, setMonth] = useState(current.slice(0, 7));
  const [focus, setFocus] = useState(current);
  const [busy, setBusy] = useState<Record<string, string[]>>({});
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const year = month.slice(0, 4);
  const open = !!at;
  const marks = new Set(busy[year]);
  const busyMonths = new Set((busy[year] ?? []).map((d) => d.slice(0, 7)));

  const show = () => {
    const r = button.current!.getBoundingClientRect();
    setMonth(current.slice(0, 7));
    setFocus(current);
    setBusy({});
    setAt({ x: Math.max(16, Math.min(r.left, window.innerWidth - PANEL_W - 16)), y: Math.max(8, Math.min(r.bottom + 8, window.innerHeight - 600)) });
  };
  const close = () => { setAt(null); button.current?.focus({ preventScroll: true }); };
  const go = (day: string, view?: string) => {
    const u = new URL(href, "https://x");
    u.searchParams.set("semaine", day);
    if (view) u.searchParams.set("vue", view);
    close();
    start(() => router.push(`${u.pathname}${u.search}`, { scroll: false }));
  };

  useEffect(() => {
    if (!open) return;
    let live = true;
    void busyDays(Number(year), member).then((d) => { if (live) setBusy((b) => ({ ...b, [year]: d })); }).catch(() => {});
    return () => { live = false; };
  }, [open, year, member]);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('[tabindex="0"][data-day]')?.focus({ preventScroll: true });
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { setAt(null); button.current?.focus({ preventScroll: true }); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);

  const arrows = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const from = (e.target as HTMLElement).dataset.day;
    if (!step || !from) return;
    e.preventDefault();
    const d = addDay(from, step);
    setFocus(d);
    setMonth(d.slice(0, 7));
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>(`[data-day="${d}"]`)?.focus());
  };

  const nav = "flex size-11 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent";
  const tab = focus.startsWith(month) ? focus : `${month}-01`;
  const cells = monthCells(month);
  const dot = <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" aria-hidden="true" />;

  return (
    <>
      <button ref={button} type="button" onClick={show} aria-haspopup="dialog" aria-expanded={open} title={t("Aller à une date")} className={cn("-ml-3 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-left text-base font-medium text-text transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent", open && "bg-surface-muted", pending && "animate-pulse")}>
        <CalendarDays className="size-5 shrink-0 text-accent" aria-hidden="true" />
        {label}
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
      </button>
      {at ? createPortal(
        <div className="fixed inset-0 z-50 flex items-end sm:block" role="dialog" aria-modal="true" aria-label={t("Aller à une date")}>
          <button type="button" tabIndex={-1} aria-label={t("Fermer")} onClick={close} className="absolute inset-0 bg-black/40 sm:bg-transparent" />
          <div ref={panel} onKeyDown={arrows} style={{ "--x": `${at.x}px`, "--y": `${at.y}px` } as CSSProperties} className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-border bg-surface p-4 pb-[max(1rem,var(--bottom-edge))] text-text shadow-xl sm:absolute sm:top-(--y) sm:left-(--x) sm:max-h-[calc(100dvh-var(--y)-0.5rem)] sm:w-[360px] sm:rounded-3xl sm:pb-4">
            <div className="flex items-center justify-between">
              <button type="button" className={nav} aria-label={t("Année précédente")} onClick={() => setMonth(addMonth(month, -12))}><ChevronLeft className="size-5" aria-hidden="true" /></button>
              <p className="text-lg font-semibold tabular-nums" aria-live="polite">{year}</p>
              <button type="button" className={nav} aria-label={t("Année suivante")} onClick={() => setMonth(addMonth(month, 12))}><ChevronRight className="size-5" aria-hidden="true" /></button>
            </div>
            <div className="mt-1 grid grid-cols-4 gap-1" role="group" aria-label={t("Mois")}>
              {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).map((m) => (
                <button key={m} type="button" aria-pressed={m === month} onClick={() => setMonth(m)} aria-label={dayText(`${m}-01`, locale, { month: "long", year: "numeric" })}
                  className={cn("relative h-11 rounded-xl text-base transition-colors duration-150 first-letter:uppercase focus-visible:outline-2 focus-visible:outline-accent", m === month ? "bg-accent-soft font-semibold text-accent-soft-foreground" : "hover:bg-surface-muted", m === today.slice(0, 7) && m !== month && "font-semibold text-accent")}>
                  {dayText(`${m}-01`, locale, { month: "short" }).replace(".", "")}
                  {busyMonths.has(m) ? dot : null}
                </button>
              ))}
            </div>
            <div className="mt-3 grid min-h-[18.5rem] grid-cols-7 content-start justify-items-center border-t border-border pt-3" role="group" aria-label={dayText(`${month}-01`, locale, { month: "long", year: "numeric" })}>
              {Array.from({ length: 7 }, (_, i) => <span key={i} aria-hidden="true" className="pb-1 text-sm text-muted">{dayText(addDay("2024-01-01", i), locale, { weekday: "short" }).slice(0, 2)}</span>)}
              {cells.map((d, i) => d ? (
                <button key={d} type="button" data-day={d} tabIndex={d === tab ? 0 : -1} aria-current={d === today ? "date" : undefined} aria-pressed={d === current} onClick={() => go(d, dayView)}
                  aria-label={dayText(d, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (marks.has(d) ? `, ${t("rendez-vous prévu")}` : "")}
                  className={cn("relative flex size-11 items-center justify-center rounded-full text-base tabular-nums transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent", d === current ? "bg-accent font-semibold text-accent-foreground" : d === today ? "font-semibold text-accent ring-1 ring-border-strong ring-inset hover:bg-surface-muted" : "hover:bg-surface-muted")}>
                  {Number(d.slice(8))}
                  {marks.has(d) ? dot : null}
                </button>
              ) : <span key={`v${i}`} />)}
            </div>
            <Button variant="secondary" className="mt-3 w-full" onClick={() => go(`${month}-01`, "mois")}>{t("Voir tout le mois")}</Button>
          </div>
        </div>, document.body) : null}
    </>
  );
}
