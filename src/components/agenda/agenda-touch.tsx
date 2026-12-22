"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";

/** À poser dans un lien (`relative`) : il s'allume dès qu'on le touche, le temps que la page arrive. */
export function LinkGlow() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={cn("pointer-events-none absolute inset-0 rounded-[inherit] bg-accent transition-opacity duration-150", pending ? "animate-pulse opacity-30" : "opacity-0")} />;
}

/** Vue choisie sur téléphone (jour, semaine, mois) : retenue sur l'appareil pour la prochaine ouverture de l'agenda. */
export function RememberView({ view }: { view: string }) {
  useEffect(() => { document.cookie = `agenda-vue=${view}; path=/; max-age=31536000; samesite=lax`; }, [view]);
  return null;
}

/**
 * Glisser du doigt vers la gauche ou la droite : jour (ou mois) suivant ou précédent. Le contenu suit le doigt.
 * Le défilement vertical reste celui du téléphone. À remonter avec une `key` par période : elle remet tout en place.
 */
export function SwipePages({ prev, next, children }: { prev: string; next: string; children: ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const g = useRef<{ x: number; y: number; t: number; dx: number; on: boolean } | null>(null);
  const swiped = useRef(false);
  const back = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Pages voisines préparées : le changement de jour est immédiat.
  useEffect(() => { router.prefetch(prev); router.prefetch(next); }, [router, prev, next]);
  useEffect(() => () => { if (back.current) clearTimeout(back.current); }, []);
  const place = (x: number, opacity: number, animate: boolean) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = animate ? "transform .18s ease-out, opacity .18s ease-out" : "none";
    el.style.transform = x ? `translateX(${x}px)` : "";
    el.style.opacity = opacity === 1 ? "" : String(opacity);
  };
  const end = (cancel: boolean) => {
    const s = g.current;
    g.current = null;
    if (!s?.on) return;
    const far = Math.abs(s.dx) > 70 || (Math.abs(s.dx) > 30 && Math.abs(s.dx) / (Date.now() - s.t) > 0.4);
    if (cancel || !far) return place(0, 1, true);
    place(Math.sign(s.dx) * 90, 0.35, true);
    router.push(s.dx < 0 ? next : prev, { scroll: false });
    // Pas de réseau : la page revient en place plutôt que de rester effacée.
    back.current = setTimeout(() => place(0, 1, true), 5000);
  };
  return (
    <div className="overflow-x-clip">
      <div
        ref={ref}
        className="touch-pan-y"
        onTouchStart={(e) => {
          swiped.current = false;
          const p = e.touches[0]!;
          // Bord de l'écran : laissé au geste « retour » du téléphone. Deux doigts : au zoom.
          g.current = e.touches.length === 1 && p.clientX > 20 && p.clientX < window.innerWidth - 20 ? { x: p.clientX, y: p.clientY, t: Date.now(), dx: 0, on: false } : null;
        }}
        onTouchMove={(e) => {
          const s = g.current, p = e.touches[0]!;
          if (!s) return;
          const dx = p.clientX - s.x, dy = p.clientY - s.y;
          if (!s.on) {
            if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { g.current = null; return; }
            if (Math.abs(dx) < 10) return;
            s.on = true;
            swiped.current = true;
          }
          s.dx = dx;
          place(dx, 1, false);
        }}
        onTouchEnd={() => end(false)}
        onTouchCancel={() => end(true)}
        // Un glissement qui part d'un rendez-vous ne l'ouvre pas.
        onClickCapture={(e) => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false; } }}
      >
        {children}
      </div>
    </div>
  );
}

/** Semaine sur petit écran : défilement normal du téléphone, placé d'office sur le jour voulu. */
export function WeekScroll({ index, children }: { index: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = index * ((el.scrollWidth - 56) / 7);
  }, [index]);
  return <div ref={ref} className="snap-x snap-proximity scroll-pl-14 overflow-x-auto overscroll-x-contain lg:snap-none">{children}</div>;
}
