"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";

export type PickOption = { id: string; label: string; hint?: string; lead?: React.ReactNode };

/**
 * Un bouton qui ouvre une courte liste de choix : à qui, dans quelle liste, pour quand.
 * Sur téléphone, la liste s'ouvre en bas de l'écran, sous le pouce.
 */
export function PickMenu({ label, title, value, values, options, onPick, footer, className, children, align = "left" }: {
  /** Nom lu par les lecteurs d'écran, avec la valeur actuelle. */
  label: string;
  title: string;
  value: string | null;
  /** Plusieurs choix : le menu reste ouvert, chaque ligne se coche et se décoche. */
  values?: string[];
  options: PickOption[];
  onPick: (id: string) => void;
  footer?: (close: () => void) => React.ReactNode;
  className?: string;
  children: React.ReactNode;
  align?: "left" | "right";
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const menu = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); setQ(""); };
  useEffect(() => {
    if (!open) return;
    (box.current?.querySelector<HTMLElement>("[aria-checked=true]") ?? box.current?.querySelector<HTMLElement>("[role^=menuitem]"))?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); setQ(""); button.current?.focus(); } };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [open]);
  const flat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const shown = q.trim() ? options.filter((o) => flat(o.label).includes(flat(q.trim()))) : options;
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(box.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1) + items.length) % items.length]?.focus();
  };
  return (
    <div className="relative">
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menu : undefined} aria-label={label} title={label} onClick={() => (open ? close() : setOpen(true))} className={cn("focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", className)}>{children}</button>
      {open ? (
        <>
          <div className="fixed inset-0 z-40 max-sm:bg-black/40" onClick={close} aria-hidden="true" />
          <div ref={box} onKeyDown={move} className={cn("z-50 overflow-hidden rounded-2xl border border-border-strong bg-surface p-2 text-text shadow-xl max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[max(0.75rem,var(--bottom-edge))] sm:absolute sm:top-full sm:mt-2 sm:w-72", align === "right" ? "sm:right-0" : "sm:left-0")}>
            <p className="px-3 pt-1.5 pb-2 text-sm font-semibold">{title}</p>
            {options.length > 8 ? (
              <div className="relative mx-1 mb-2">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (shown[0]) { onPick(shown[0].id); close(); } } }} placeholder={t("Chercher")} aria-label={t("Chercher")} className="h-11 w-full rounded-xl border border-border-strong bg-surface pr-3 pl-9 text-base outline-none focus:border-accent sm:text-sm" />
              </div>
            ) : null}
            <div id={menu} role="menu" aria-label={title} className="max-h-[min(20rem,50dvh)] overflow-y-auto">
              {shown.map((o) => {
                const on = values ? values.includes(o.id) : o.id === value;
                return (
                <button key={o.id} type="button" role={values ? "menuitemcheckbox" : "menuitemradio"} aria-checked={on} onClick={() => { onPick(o.id); if (values) return; close(); button.current?.focus({ preventScroll: true }); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left text-sm font-medium transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none">
                  {values ? <span aria-hidden="true" className={cn("flex size-5 shrink-0 items-center justify-center rounded-md border-2", on ? "border-transparent bg-accent text-accent-foreground" : "border-border-strong")}>{on ? <Check className="size-3.5" /> : null}</span> : null}
                  {o.lead}
                  <span className="min-w-0 flex-1 break-words">{o.label}{o.hint ? <span className="block text-xs font-normal text-muted">{o.hint}</span> : null}</span>
                  {!values && on ? <Check className="size-4 shrink-0 text-accent" aria-hidden="true" /> : null}
                </button>
                );
              })}
              {!shown.length ? <p className="px-3 py-2 text-sm text-muted">{t("Aucun résultat pour ce nom.")}</p> : null}
            </div>
            {footer ? <div className="mt-1 border-t border-border pt-1">{footer(close)}</div> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
