"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export type AppMenuItem = { id: string; label: string; icon: LucideIcon; href?: string; onSelect?: () => void; checked?: boolean; danger?: boolean; /** Trait au-dessus. */ separated?: boolean };

const ROW = "flex w-full items-center gap-3 rounded-lg px-3 text-left font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";

/** Les choix d'une application, dans le menu du clic droit comme dans la feuille de l'appui long. */
export function AppMenuItems({ items, large, onDone }: { items: AppMenuItem[]; large?: boolean; onDone: () => void }) {
  return items.map((i) => {
    const cls = cn(ROW, large ? "min-h-13 text-base" : "min-h-10 text-sm", i.danger ? "text-danger hover:bg-danger-soft focus:bg-danger-soft" : "hover:bg-surface-muted focus:bg-surface-muted");
    const inner = (
      <>
        <i.icon className={cn(large ? "size-5" : "size-4", "shrink-0", !i.danger && "text-muted")} aria-hidden="true" />
        <span className="min-w-0 flex-1">{i.label}</span>
        {i.checked ? <Check className="size-4 shrink-0 text-accent" aria-hidden="true" /> : null}
      </>
    );
    const role = i.checked === undefined ? { role: "menuitem" } : { role: "menuitemcheckbox", "aria-checked": i.checked };
    return (
      <Fragment key={i.id}>
        {i.separated ? <div role="separator" className="mx-2 my-1.5 h-px bg-border" /> : null}
        {i.href ? (
          <a href={i.href} target="_blank" rel="noopener" {...role} tabIndex={-1} className={cls} onClick={onDone}>{inner}</a>
        ) : (
          <button type="button" {...role} tabIndex={-1} className={cls} onClick={() => { onDone(); i.onSelect?.(); }}>{inner}</button>
        )}
      </Fragment>
    );
  });
}

/** Flèches, Début et Fin : passer d'un choix à l'autre au clavier. */
export function menuKeys(e: React.KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  const next = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : e.key === "ArrowDown" ? (at + 1) % all.length : (at <= 0 ? all.length : at) - 1;
  all[next]?.focus();
}

/** Menu du clic droit, à l'endroit de la souris et toujours entier dans l'écran. */
export function AppContextMenu({ label, x, y, items, onClose }: { label: string; x: number; y: number; items: AppMenuItem[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect(), pad = 8;
    setPos({ left: Math.max(pad, Math.min(x, window.innerWidth - r.width - pad)), top: Math.max(pad, Math.min(y, window.innerHeight - r.height - pad)) });
  }, [x, y]);
  // Une fois placé (donc visible), le menu prend le clavier.
  const placed = !!pos;
  useEffect(() => { if (placed) box.current?.focus({ preventScroll: true }); }, [placed]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) close.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); close.current(); before?.focus({ preventScroll: true }); } };
    const gone = () => close.current();
    document.addEventListener("pointerdown", out, true);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", gone, true);
    window.addEventListener("resize", gone);
    window.addEventListener("blur", gone);
    return () => {
      document.removeEventListener("pointerdown", out, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", gone, true);
      window.removeEventListener("resize", gone);
      window.removeEventListener("blur", gone);
    };
  }, []);
  return (
    <div
      ref={box}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={menuKeys}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos?.left ?? x, top: pos?.top ?? y, visibility: pos ? "visible" : "hidden" }}
      className="fixed z-50 w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-border-strong bg-surface p-1.5 text-text shadow-xl outline-none!"
    >
      <AppMenuItems items={items} onDone={onClose} />
    </div>
  );
}
