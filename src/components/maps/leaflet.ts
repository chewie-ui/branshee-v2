"use client";

// Leaflet est servi par le site lui-même (public/vendor/leaflet) : aucun script tiers, seules les tuiles viennent d'OpenStreetMap.
export type LLayer = { addTo(m: LMap | LGroup): LLayer; bindPopup(n: HTMLElement, o?: object): LLayer; on(e: string, f: (e: { target: { getLatLng(): { lat: number; lng: number } } }) => void): LLayer };
export type LGroup = { addTo(m: LMap): LGroup; clearLayers(): void };
export type LMap = { remove(): void; fitBounds(b: unknown, o?: unknown): void; setView(c: [number, number], z?: number): void; invalidateSize(): void; scrollWheelZoom: { enable(): void }; on(e: string, f: () => void): void };
export type Leaflet = {
  map(el: HTMLElement, o: object): LMap;
  tileLayer(url: string, o: object): { addTo(m: LMap): void };
  marker(c: [number, number], o: object): LLayer;
  circle(c: [number, number], o: object): LLayer & { getBounds(): unknown };
  layerGroup(): LGroup;
  divIcon(o: object): unknown;
  latLngBounds(c: [number, number][]): unknown;
};
export const TILES: [string, object] = ["https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>' }];

let loading: Promise<Leaflet> | null = null;
export function loadLeaflet(): Promise<Leaflet> {
  const w = window as unknown as { L?: Leaflet };
  if (w.L) return Promise.resolve(w.L);
  loading ??= new Promise<Leaflet>((ok, ko) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/vendor/leaflet/leaflet.css";
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = "/vendor/leaflet/leaflet.js";
    js.async = true;
    js.onload = () => (w.L ? ok(w.L) : ko(new Error("leaflet")));
    js.onerror = () => { loading = null; ko(new Error("leaflet")); };
    document.head.appendChild(js);
  });
  return loading;
}

