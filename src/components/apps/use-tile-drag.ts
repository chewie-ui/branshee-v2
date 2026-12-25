"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

type Drag = { id: string; el: HTMLElement; els: HTMLElement[]; slots: { x: number; y: number }[]; from: number; to: number; ox: number; oy: number; x: number; y: number };
const EASE = "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)";

/**
 * Déplacer une application comme sur un téléphone : elle suit le doigt ou la souris, les autres glissent pour lui faire de la
 * place, et elle se pose en douceur. Au doigt : appui un peu prolongé, sinon la page défile normalement.
 * L'ordre du DOM ne change qu'à la fin : rien ne saute pendant le geste.
 */
export function useTileDrag(grid: RefObject<HTMLUListElement | null>, enabled: boolean, ids: string, onDrop: (ids: string[]) => void) {
  const [dragId, setDragId] = useState<string | null>(null);
  const skipFlip = useRef(false);
  const drop = useRef(onDrop);
  useEffect(() => { drop.current = onDrop; });
  // Tuile retirée ou déplacée au clavier : les voisines glissent vers leur nouvelle place au lieu de sauter (FLIP).
  const rects = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const calm = skipFlip.current || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    skipFlip.current = false;
    const next = new Map<string, { x: number; y: number }>();
    for (const el of grid.current?.querySelectorAll<HTMLElement>("[data-app-id]") ?? []) {
      const id = el.dataset.appId!, now = { x: el.offsetLeft, y: el.offsetTop }, before = rects.current.get(id);
      next.set(id, now);
      if (before && !calm && (before.x !== now.x || before.y !== now.y)) el.animate([{ transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
    rects.current = next;
  }, [grid, ids, enabled]);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>, id: string) => {
    if (!enabled || e.button !== 0 || stop.current || (e.target as HTMLElement).closest("button")) return;
    const el = e.currentTarget, touch = e.pointerType !== "mouse", pid = e.pointerId, sx = e.clientX, sy = e.clientY;
    let d: Drag | null = null, raf = 0;
    if (!touch) e.preventDefault();

    const place = () => {
      if (!d) return;
      const px = d.x + window.scrollX - d.ox, py = d.y + window.scrollY - d.oy;
      d.el.style.transform = `translate(${px - d.slots[d.from]!.x}px, ${py - d.slots[d.from]!.y}px) scale(1.07)`;
      let best = d.to, dist = Infinity;
      d.slots.forEach((s, i) => { const v = (s.x - px) ** 2 + (s.y - py) ** 2; if (v < dist) { dist = v; best = i; } });
      if (best === d.to) return;
      d.to = best;
      // Chaque voisine se décale d'une place entre le départ et l'arrivée.
      d.els.forEach((n, i) => {
        if (i === d!.from) return;
        const k = i > d!.from && i <= best ? i - 1 : i < d!.from && i >= best ? i + 1 : i;
        n.style.transform = k === i ? "" : `translate(${d!.slots[k]!.x - d!.slots[i]!.x}px, ${d!.slots[k]!.y - d!.slots[i]!.y}px)`;
      });
    };
    // Près du haut ou du bas de l'écran, la page défile automatiquement.
    const loop = () => {
      if (!d) return;
      const v = d.y < 100 ? -10 : d.y > window.innerHeight - 120 ? 10 : 0;
      if (v) { window.scrollBy(0, v); place(); }
      raf = requestAnimationFrame(loop);
    };
    const begin = (x: number, y: number) => {
      const els = [...(grid.current?.querySelectorAll<HTMLElement>("[data-app-id]") ?? [])];
      const slots = els.map((n) => { const r = n.getBoundingClientRect(); return { x: r.left + window.scrollX, y: r.top + window.scrollY }; });
      const from = els.indexOf(el);
      if (from < 0) return end();
      d = { id, el, els, slots, from, to: from, ox: sx + window.scrollX - slots[from]!.x, oy: sy + window.scrollY - slots[from]!.y, x, y };
      els.forEach((n) => { n.style.transition = n === el ? "none" : EASE; });
      navigator.vibrate?.(10);
      setDragId(id);
      place();
      raf = requestAnimationFrame(loop);
    };
    const hold = touch ? window.setTimeout(() => begin(sx, sy), 180) : 0;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      if (d) { d.x = ev.clientX; d.y = ev.clientY; place(); return; }
      const far = Math.hypot(ev.clientX - sx, ev.clientY - sy);
      if (touch ? far > 10 : false) end();
      else if (!touch && far > 4) begin(ev.clientX, ev.clientY);
    };
    const block = (ev: TouchEvent) => { if (d && ev.cancelable) ev.preventDefault(); };
    const end = () => {
      clearTimeout(hold);
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("touchmove", block);
      stop.current = null;
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      const g = d;
      d = null;
      end();
      if (!g) return;
      const clear = () => g.els.forEach((n) => { n.style.transition = ""; n.style.transform = ""; });
      const s = g.slots[g.to]!, o = g.slots[g.from]!;
      g.el.style.transition = EASE;
      g.el.style.transform = `translate(${s.x - o.x}px, ${s.y - o.y}px)`;
      const ids = g.els.map((n) => n.dataset.appId!);
      ids.splice(g.to, 0, ids.splice(g.from, 1)[0]!);
      const lock = window.setTimeout(() => {
        stop.current = null;
        skipFlip.current = g.to !== g.from;
        g.els.forEach((n) => { n.style.transition = "none"; });
        flushSync(() => { setDragId(null); if (g.to !== g.from) drop.current(ids); });
        clear();
      }, 230);
      stop.current = () => { clearTimeout(lock); clear(); };
    };
    stop.current = () => { d = null; end(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("touchmove", block, { passive: false });
  };
  return { onPointerDown, dragId };
}
