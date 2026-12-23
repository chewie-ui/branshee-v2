"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useT } from "@/components/app-locale";

/** Fenêtre courte : en bas de l'écran sur téléphone, au centre ailleurs. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const t = useT(), label = useId();
  const head = useRef<HTMLHeadingElement>(null), close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    head.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); before?.focus({ preventScroll: true }); };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby={label}>
      <button type="button" className="absolute inset-0 bg-black/40" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface text-text shadow-xl sm:max-w-lg sm:rounded-[28px]">
        <header className="flex items-center justify-between gap-3 px-5 pt-4 sm:px-7 sm:pt-6">
          <h2 id={label} ref={head} tabIndex={-1} className="min-w-0 text-2xl font-bold tracking-tight break-words outline-none!">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Fermer")} className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><X className="size-6" aria-hidden="true" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">{children}</div>
        {footer ? <footer className="flex gap-3 border-t border-border px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7">{footer}</footer> : null}
      </div>
    </div>
  );
}
