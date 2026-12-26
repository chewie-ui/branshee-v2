"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/app-locale";
import { TILES, loadLeaflet, type LGroup, type LMap, type Leaflet } from "@/components/maps/leaflet";
import { cn } from "@/lib/cn";
import type { DeliveryStage, DeliveryZone, Point } from "@/lib/delivery";
import { spread } from "@/lib/geo";

export type MapStop = Point & { id: string; number: number; stage: DeliveryStage; label: string };
/** Une couleur par étape, la même que dans la liste. */
export const STAGE_COLOR: Record<DeliveryStage, string> = { new: "#b45309", preparing: "#4f46e5", ready: "#15803d", out: "#7c3aed", served: "#52525b", cancelled: "#52525b" };

/** Carte des livraisons : l'établissement, ses zones (en cercles) et un repère numéroté par commande. */
export function DeliveryMap({ origin, zones, stops = [], selected, onSelect, onMove, className }: { origin: Point | null; zones: DeliveryZone[]; stops?: MapStop[]; selected?: string | null; onSelect?: (id: string) => void; /** Réglages : le repère de l'établissement se déplace. */ onMove?: (p: Point) => void; className?: string }) {
  const t = useT();
  const el = useRef<HTMLDivElement>(null);
  const live = useRef<{ L: Leaflet; map: LMap; group: LGroup; fitted: string } | null>(null);
  const cb = useRef({ onSelect, onMove });
  useEffect(() => { cb.current = { onSelect, onMove }; });
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const has = !!origin;

  useEffect(() => {
    if (!has) return;
    let off = false;
    loadLeaflet().then((L) => {
      if (off || !el.current) return;
      const map = L.map(el.current, { scrollWheelZoom: false });
      map.setView([50.7, 4.6], 11);
      L.tileLayer(...TILES).addTo(map);
      map.on("click", () => map.scrollWheelZoom.enable());
      live.current = { L, map, group: L.layerGroup().addTo(map), fitted: "" };
      setState("ready");
    }).catch(() => { if (!off) setState("error"); });
    return () => { off = true; live.current?.map.remove(); live.current = null; };
  }, [has]);

  const key = JSON.stringify([origin, zones, stops, selected]);
  useEffect(() => {
    const x = live.current;
    if (state !== "ready" || !x || !origin) return;
    const { L, map, group } = x;
    group.clearLayers();
    const wide = [...zones].sort((a, b) => b.km - a.km);
    let bounds: unknown = null;
    for (const [i, z] of wide.entries()) {
      const c = L.circle([origin.lat, origin.lng], { radius: z.km * 1000, color: "#4f46e5", weight: i ? 1.5 : 2.5, opacity: i ? 0.5 : 0.9, fillOpacity: 0.05, interactive: false });
      c.addTo(group);
      bounds ??= c.getBounds();
    }
    const shop = L.marker([origin.lat, origin.lng], { draggable: !!cb.current.onMove, icon: L.divIcon({ className: "lv-shop", html: "<span></span>", iconSize: [36, 36], iconAnchor: [18, 18] }), title: t("Votre établissement"), alt: t("Votre établissement"), zIndexOffset: -100 });
    if (cb.current.onMove) shop.on("dragend", (e) => { const p = e.target.getLatLng(); cb.current.onMove?.({ lat: Math.round(p.lat * 1e5) / 1e5, lng: Math.round(p.lng * 1e5) / 1e5 }); });
    shop.addTo(group);
    for (const s of spread(stops)) {
      // Numéro seulement (un nombre) : aucun texte du client n'entre dans le code de la page.
      const icon = L.divIcon({ className: cn("lv-pin", s.id === selected && "lv-on"), html: `<span style="background:${STAGE_COLOR[s.stage]}">${Number(s.number)}</span>`, iconSize: [40, 40], iconAnchor: [20, 20] });
      L.marker([s.lat, s.lng], { icon, title: s.label, alt: s.label, keyboard: true, zIndexOffset: s.id === selected ? 500 : 0 }).on("click", () => cb.current.onSelect?.(s.id)).addTo(group);
    }
    // On ne recadre que si les lieux changent : jamais pendant que quelqu'un déplace la carte.
    const fit = JSON.stringify([wide[0]?.km, onMove ? 0 : origin, stops.map((s) => s.id).sort()]);
    if (x.fitted !== fit) {
      x.fitted = fit;
      map.invalidateSize();
      if (stops.length) map.fitBounds(L.latLngBounds([[origin.lat, origin.lng], ...stops.map((s): [number, number] => [s.lat, s.lng])]), { padding: [48, 48], maxZoom: 15 });
      else if (bounds) map.fitBounds(bounds, { padding: [12, 12] });
    }
  }, [key, state]); // eslint-disable-line react-hooks/exhaustive-deps -- « key » résume tout ce qui est dessiné

  return (
    <section aria-label={t("Carte des livraisons")} className={cn("relative isolate overflow-hidden rounded-[22px] bg-surface-muted", className)}>
      <div ref={el} className="absolute inset-0" />
      {!has || state !== "ready" ? (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-base text-muted" role="status">
          {!has ? t("Votre établissement n'est pas encore placé sur la carte.") : state === "loading" ? t("Chargement de la carte") : t("La carte ne se charge pas pour le moment. La liste reste complète.")}
        </p>
      ) : null}
      <style>{`
        .lv-shop span { display: block; width: 36px; height: 36px; border-radius: 9999px; background: #18181b; border: 4px solid #fff; box-shadow: 0 2px 8px rgb(0 0 0 / 0.35); }
        .lv-pin span { display: flex; width: 40px; height: 40px; align-items: center; justify-content: center; border-radius: 9999px; border: 3px solid #fff; box-shadow: 0 2px 8px rgb(0 0 0 / 0.35); color: #fff; font-size: 16px; font-weight: 700; line-height: 1; transition: transform 150ms; }
        .lv-pin:hover span, .lv-on span { transform: scale(1.2); }
        .lv-pin:focus-visible, .lv-shop:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 3px; border-radius: 9999px; }
        @media (prefers-reduced-motion: reduce) { .lv-pin span { transition: none; } }
      `}</style>
    </section>
  );
}
