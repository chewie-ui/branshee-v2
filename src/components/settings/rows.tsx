"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Download, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";

/**
 * Réglages du nouveau style : une ligne par réglage (icône, nom, valeur actuelle).
 * On touche la ligne, la fenêtre s'ouvre, on enregistre, elle se referme et la valeur est à jour.
 */
const SheetDone = createContext<(() => void) | null>(null);
const noop = () => {};
/** Dans un formulaire : à appeler quand c'est enregistré. Ferme la fenêtre ; ne fait rien si le formulaire est posé dans une page. */
export const useSheetDone = () => useContext(SheetDone) ?? noop;

type Tone = "danger" | "warning";
const ROW = "flex min-h-20 w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-6";

/** Un groupe de réglages, dans une carte. */
export function Rows({ title, children, id }: { title?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="overflow-hidden rounded-xl border border-border bg-surface">
      {title ? <h2 className="px-5 pt-5 pb-1 text-lg font-semibold sm:px-6">{title}</h2> : null}
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

export function RowIcon({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return <span aria-hidden="true" className={cn("flex size-12 shrink-0 items-center justify-center rounded-[14px] [&_svg]:size-6", tone === "danger" ? "bg-danger-soft text-danger" : tone === "warning" ? "bg-warning-soft text-warning" : "bg-accent-soft text-accent-soft-foreground")}>{children}</span>;
}

function RowBody({ icon, lead, title, value, tone }: { icon?: ReactNode; lead?: ReactNode; title: string; value?: ReactNode; tone?: Tone }) {
  return (
    <>
      {lead ?? (icon ? <RowIcon tone={tone}>{icon}</RowIcon> : null)}
      <span className="min-w-0 flex-1">
        <span className={cn("block text-base font-semibold break-words", tone === "danger" && "text-danger")}>{title}</span>
        {value ? <span className={cn("block text-base break-words", tone === "warning" ? "text-warning" : "text-muted")}>{value}</span> : null}
      </span>
    </>
  );
}

/** Une ligne qui n'ouvre rien : le réglage est à droite (interrupteur, liste). */
export function PlainRow({ icon, title, value, children }: { icon?: ReactNode; title: string; value?: ReactNode; children?: ReactNode }) {
  return <li className="flex min-h-20 flex-wrap items-center gap-4 px-5 py-4 sm:flex-nowrap sm:px-6"><RowBody icon={icon} title={title} value={value} />{children ? <div className="shrink-0 max-sm:w-full">{children}</div> : null}</li>;
}

/** Une ligne qui mène ailleurs (autre page, téléchargement, e-mail). */
export function LinkRow({ href, icon, title, value, download, external }: { href: string; icon?: ReactNode; title: string; value?: ReactNode; download?: boolean; external?: boolean }) {
  const body = <><RowBody icon={icon} title={title} value={value} />{download ? <Download className="size-5 shrink-0 text-muted" aria-hidden="true" /> : <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />}</>;
  return <li>{download || external || /^(mailto|https?):/.test(href) ? <a href={href} download={download || undefined} {...(external ? { target: "_blank", rel: "noopener" } : {})} className={ROW}>{body}</a> : <Link href={href} className={ROW}>{body}</Link>}</li>;
}

/** Une ligne qui ouvre une fenêtre. `id` : l'adresse « …#id » ouvre directement la fenêtre. */
export function EditRow({ id, icon, lead, title, heading, value, tone, wide, children }: { id: string; icon?: ReactNode; lead?: ReactNode; title: string; heading?: string; value?: ReactNode; tone?: Tone; wide?: boolean; children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const row = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);

  const hide = useCallback(() => {
    dirty.current = false;
    setOpen(false);
    if (location.hash === `#${id}`) history.replaceState(history.state, "", location.pathname + location.search);
    row.current?.focus({ preventScroll: true });
  }, [id]);
  const close = useCallback(() => {
    if (dirty.current && !window.confirm(t("Vos modifications ne sont pas enregistrées. Fermer quand même ?"))) return;
    hide();
  }, [hide, t]);
  const done = useCallback(() => { hide(); setSaved(true); router.refresh(); }, [hide, router]);

  // Lien direct vers un réglage ; ouvrir un autre réglage ferme celui-ci.
  useEffect(() => {
    const sync = () => { if (location.hash.length > 1) { dirty.current = false; setOpen(location.hash === `#${id}`); } };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [id]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(timer);
  }, [saved]);
  useEffect(() => {
    if (!open) return;
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      const el = box.current;
      // Une confirmation est ouverte par-dessus : elle garde le clavier.
      if (!el || [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].at(-1) !== el.parentElement) return;
      if (e.key === "Escape") return close();
      if (e.key !== "Tab") return;
      const f = [...el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled], [type="hidden"]), select:not([disabled]), textarea:not([disabled])')].filter((x) => x.offsetParent);
      const first = f[0], last = f.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, close]);

  return (
    <li id={id} className="scroll-mt-24">
      <button ref={row} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={ROW}>
        <RowBody icon={icon} lead={lead} title={title} value={value} tone={tone} />
        {saved ? <span role="status" className="flex shrink-0 items-center gap-1.5 text-base font-medium text-success"><Check className="size-5" aria-hidden="true" />{t("Enregistré")}</span> : <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden="true" />}
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
          <button type="button" className="absolute inset-0 bg-black/40" aria-label={t("Fermer")} tabIndex={-1} onClick={close} />
          <div ref={box} tabIndex={-1} className={cn("relative flex max-h-[92dvh] w-full flex-col rounded-t-[28px] bg-surface shadow-xl outline-none sm:max-h-[88dvh] sm:rounded-[28px]", wide ? "max-w-3xl" : "max-w-xl")}>
            <header className="flex items-center gap-3 px-5 pt-5 pb-3 sm:px-7 sm:pt-7">
              <h2 id={titleId} className="min-w-0 flex-1 text-2xl font-bold tracking-tight">{heading ?? title}</h2>
              <button type="button" onClick={close} aria-label={t("Fermer")} className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-muted text-muted transition-colors duration-150 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><X className="size-5" aria-hidden="true" /></button>
            </header>
            <div data-sheet-body className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-7 sm:pb-7" onInput={() => { dirty.current = true; }}>
              <SheetDone.Provider value={done}>{children}</SheetDone.Provider>
            </div>
          </div>
        </div>
      ) : null}
    </li>
  );
}
