"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Feuille A4 (794 de large) réduite à la largeur disponible : aperçu dans l'éditeur et la fiche. Sa hauteur suit le contenu (document de plusieurs pages). */
export function A4Frame({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const [h, setH] = useState(1123);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => { setScale(Math.min(1, el.clientWidth / 794)); if (inner.current) setH(Math.max(1123, inner.current.offsetHeight)); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="min-w-0 rounded-xl border border-border bg-surface-muted p-3 sm:p-4 print:rounded-none print:border-0 print:bg-white print:!p-0">
      <div ref={ref} className="w-full overflow-hidden print:!h-auto print:overflow-visible" style={{ height: h * scale }}>
        <div ref={inner} className="origin-top-left shadow-md print:!transform-none print:shadow-none" style={{ width: 794, transform: `scale(${scale})` }}>
          {children}
        </div>
      </div>
    </div>
  );
}
