"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Ban, CalendarPlus } from "lucide-react";
import { useT } from "@/components/app-locale";

const STEP = 15;
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

type Range = { from: number; to: number; lane: number };
const shownLength = (r: Range | null) => (r ? r.to - r.from : 0);

/**
 * Couche cliquable sous les rendez-vous d'une journée.
 * - Clic sur un espace libre : « Rendez-vous » ou « Bloquer », à l'heure cliquée (arrondie au quart d'heure).
 * - Clic maintenu et glissé : sélection de la plage horaire (début → fin), reprise dans le formulaire.
 * Le membre est celui de la colonne où la sélection commence.
 */
export function DayClickLayer({ day, startHour, hours, lanes, canManage }: { day: string; startHour: number; hours: number; lanes: (string | null)[]; canManage: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ anchor: number; lane: number; y: number; moved: boolean } | null>(null);
  const [sel, setSel] = useState<Range | null>(null);
  const [menu, setMenu] = useState<(Range & { x: number }) | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Position du menu à l'écran (fixe, hors de la zone qui défile) : sous la sélection, ou au-dessus s'il n'y a pas la place.
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!menu) return;
    // pointerdown (et non mousedown) : sur mobile, le « mousedown » simulé qui suit un tap refermait aussitôt le menu.
    // Un appui dans la couche elle-même est géré par la couche (nouvelle sélection).
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) {
        setMenu(null);
        setSel(null);
      }
    };
    // Le menu est fixe à l'écran : on le ferme si l'agenda défile, plutôt que de le laisser au mauvais endroit.
    const onScroll = (e: Event) => { if (!menuRef.current?.contains(e.target as Node)) { setMenu(null); setSel(null); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [menu]);

  useLayoutEffect(() => {
    if (!menu || !ref.current) { setPos(null); return; }
    const rect = ref.current.getBoundingClientRect();
    const h = menuRef.current?.offsetHeight ?? 140;
    const w = menuRef.current?.offsetWidth ?? 192;
    const y = (min: number) => rect.top + ((min - startHour * 60) / (hours * 60)) * rect.height;
    const below = y(menu.to > menu.from ? menu.to : menu.from) + 4;
    const above = y(menu.from) - h - 4;
    const vh = window.innerHeight, vw = window.innerWidth;
    let top = below + h <= vh - 8 ? below : above >= 8 ? above : Math.max(8, vh - h - 8);
    top = Math.min(Math.max(8, top), vh - h - 8);
    const left = Math.min(Math.max(8, rect.left + menu.x - w / 2), vw - w - 8);
    setPos({ top, left });
  }, [menu, startHour, hours]);

  if (!canManage) return null;

  const minuteAt = (clientY: number, round: "floor" | "ceil" | "round") => {
    const rect = ref.current!.getBoundingClientRect();
    const raw = ((clientY - rect.top) / rect.height) * hours * 60;
    const snapped = Math[round](raw / STEP) * STEP;
    return Math.min(Math.max(0, snapped), hours * 60) + startHour * 60;
  };

  const qs = (r: Range, withEnd: boolean) => {
    const p = new URLSearchParams({ date: day, heure: hhmm(r.from) });
    if (withEnd) p.set("fin", hhmm(r.to));
    const member = lanes[r.lane];
    if (member) p.set("membre", member);
    return p.toString();
  };

  // Fin de la sélection : au relâchement, ou dès qu'on constate que le bouton n'est plus enfoncé
  // (relâché hors de la fenêtre, capture perdue) — sinon la plage suivait la souris jusqu'en bas de la journée.
  const finish = (clientX: number) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !sel || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = Math.min(Math.max(clientX - rect.left, 0), rect.width - 8);
    // Simple clic : seulement l'heure de début (le formulaire propose la durée habituelle).
    setMenu({ ...(d.moved ? sel : { from: d.anchor, to: d.anchor, lane: d.lane }), x });
    if (!d.moved) setSel(null);
  };

  /** Position dans la journée, en pour cent : juste quelle que soit la hauteur d'une heure à l'écran. */
  const top = (min: number) => ((min - startHour * 60) / (hours * 60)) * 100;
  const long = shownLength(menu ?? sel);
  const shown = menu ?? sel;
  const laneW = 100 / lanes.length;

  return (
    <div
      ref={ref}
      className="absolute inset-0 cursor-cell select-none"
      onPointerDown={(e) => {
        // Au doigt, on fait défiler : toucher la grille ne crée rien sur téléphone (voir onClick pour la tablette).
        if (e.pointerType === "touch") return;
        if (e.target !== e.currentTarget || e.button !== 0) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const lane = Math.min(lanes.length - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * lanes.length)));
        const anchor = minuteAt(e.clientY, "floor");
        drag.current = { anchor, lane, y: e.clientY, moved: false };
        setMenu(null);
        setSel({ from: anchor, to: anchor + STEP, lane });
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onClick={(e) => {
        // Tablette : un toucher simple ouvre le menu à l'heure touchée, comme avant.
        if ((e.nativeEvent as PointerEvent).pointerType !== "touch" || e.target !== e.currentTarget || window.innerWidth < 768) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const lane = Math.min(lanes.length - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * lanes.length)));
        const from = minuteAt(e.clientY, "floor");
        setMenu({ from, to: from, lane, x: e.clientX - rect.left });
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (e.pointerType === "mouse" && e.buttons === 0) return finish(e.clientX);
        if (Math.abs(e.clientY - d.y) > 6) d.moved = true;
        if (!d.moved) return;
        const at = minuteAt(e.clientY, "round");
        setSel(at > d.anchor ? { from: d.anchor, to: Math.max(at, d.anchor + STEP), lane: d.lane } : { from: at, to: d.anchor + STEP, lane: d.lane });
      }}
      onPointerUp={(e) => finish(e.clientX)}
      onLostPointerCapture={(e) => {
        if (drag.current) finish(e.clientX);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setSel(null);
      }}
    >
      {shown && shown.to > shown.from ? (
        <div
          className="pointer-events-none absolute z-20 overflow-hidden rounded-md border-2 border-accent bg-accent-soft/80 px-1.5 text-xs leading-4 font-semibold text-accent-soft-foreground"
          style={{ top: `${top(shown.from)}%`, height: `max(${top(shown.to) - top(shown.from)}%, 12px)`, left: `calc(${shown.lane * laneW}% + 2px)`, width: `calc(${laneW}% - 4px)`, paddingTop: long >= 45 ? 4 : 0 }}
          aria-hidden="true"
        >
          {long >= 30 ? `${hhmm(shown.from)} – ${hhmm(shown.to)}` : null}
        </div>
      ) : null}
      {menu && typeof document !== "undefined" ? createPortal(
        <div
          ref={menuRef}
          className="fixed z-50 w-48 overflow-hidden rounded-lg border border-border bg-surface text-sm shadow-lg"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? "visible" : "hidden" }}
          role="menu"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <p className="border-b border-border px-3 py-2 text-xs font-medium text-muted">
            {menu.to > menu.from ? `${hhmm(menu.from)} – ${hhmm(menu.to)} · ${menu.to - menu.from} min` : hhmm(menu.from)}
          </p>
          <Link href={`/app/agenda/nouveau?${qs(menu, menu.to > menu.from)}`} className="flex items-center gap-2 px-3 py-2.5 hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none" role="menuitem">
            <CalendarPlus className="size-4 text-accent" aria-hidden="true" />
            {t("Rendez-vous")}
          </Link>
          <Link href={`/app/agenda/bloquer?${qs(menu, menu.to > menu.from)}`} className="flex items-center gap-2 px-3 py-2.5 hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none" role="menuitem">
            <Ban className="size-4 text-muted" aria-hidden="true" />
            {t("Bloquer ce créneau")}
          </Link>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
