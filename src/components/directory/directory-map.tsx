"use client";

import { useEffect, useRef, useState } from "react";
import { TILES, loadLeaflet, type LMap } from "@/components/maps/leaflet";
import { spread } from "@/lib/geo";

export type MapPoint = { id: string; name: string; type: string | null; city: string | null; rating: number | null; href: string; lat: number; lng: number };

/** Fiche qui s'ouvre au clic sur un repère. Construite en nœuds (jamais en HTML) : le nom d'un professionnel reste du texte. */
function popup(p: MapPoint) {
  const box = document.createElement("div");
  box.className = "dm-pop";
  const name = document.createElement("strong");
  name.textContent = p.name;
  const sub = document.createElement("span");
  sub.textContent = [p.type ?? "Professionnel", p.city, p.rating ? `${String(p.rating).replace(".", ",")} / 5` : ""].filter(Boolean).join(" · ");
  const a = document.createElement("a");
  a.href = p.href;
  a.textContent = "Voir et réserver";
  box.append(name, sub, a);
  return box;
}

/** Carte de l'annuaire : un repère par professionnel de la recherche en cours. La liste en dessous reste l'accès complet (clavier, lecteur d'écran). */
export function DirectoryMap({ points }: { points: MapPoint[] }) {
  const el = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let map: LMap | null = null;
    let off = false;
    loadLeaflet()
      .then((L) => {
        if (off || !el.current) return;
        map = L.map(el.current, { scrollWheelZoom: false, attributionControl: true });
        L.tileLayer(...TILES).addTo(map);
        const icon = L.divIcon({ className: "dm-pin", html: "<span></span>", iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -12] });
        const placed = spread(points);
        for (const p of placed) L.marker([p.lat, p.lng], { icon, title: p.name, alt: p.name, keyboard: true }).addTo(map).bindPopup(popup(p), { maxWidth: 240 });
        if (placed.length === 1) map.setView([placed[0]!.lat, placed[0]!.lng], 13);
        else map.fitBounds(L.latLngBounds(placed.map((p) => [p.lat, p.lng])), { padding: [36, 36], maxZoom: 14 });
        // La molette fait défiler la page tant qu'on n'a pas cliqué dans la carte.
        const m = map;
        m.on("click", () => m.scrollWheelZoom.enable());
        setState("ready");
      })
      .catch(() => { if (!off) setState("error"); });
    return () => { off = true; map?.remove(); };
  }, [points]);

  return (
    <section aria-label="Carte des professionnels" className="relative isolate overflow-hidden rounded-2xl border border-border bg-surface-muted">
      <div ref={el} className="h-[22rem] w-full sm:h-[26rem]" />
      {state !== "ready" ? (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-muted" role="status">
          {state === "loading" ? "Chargement de la carte…" : "La carte ne se charge pas pour le moment. La liste ci-dessous reste complète."}
        </p>
      ) : null}
      <style>{`
        .dm-pin span { display: block; width: 28px; height: 28px; border-radius: 9999px; background: var(--color-accent); border: 3px solid #fff; box-shadow: 0 1px 4px rgb(0 0 0 / 0.35); }
        .dm-pin:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 3px; border-radius: 9999px; }
        .dm-pop { display: flex; flex-direction: column; gap: 4px; font-family: inherit; font-size: 14px; color: #111827; }
        .dm-pop strong { font-weight: 600; }
        .dm-pop span { font-size: 13px; color: #4b5563; }
        .dm-pop a { margin-top: 6px; display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 0 12px; border-radius: 8px; background: var(--color-accent); color: var(--color-accent-foreground) !important; font-weight: 500; text-decoration: none; }
        .dm-pop a:hover { background: var(--color-accent-hover); }
      `}</style>
    </section>
  );
}
