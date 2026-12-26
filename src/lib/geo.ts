/** Carte de l'annuaire : ce qui se décide sans réseau (testé). */

export type GeoAddress = { address: string | null; postalCode: string | null; city: string | null; countryCode: string | null; locationMode: string };

/** À partir de combien de pros placés la carte s'affiche d'elle-même (en dessous, elle ferait vide). */
export const MAP_MIN_PROS = 10;

/**
 * L'adresse à chercher, sous une forme stable : sert de requête au géocodeur et de mémoire (« déjà cherché pour cette adresse »).
 * null : rien à placer (pas de ville, ou le pro ne reçoit qu'en ligne).
 */
export function geoKey(b: GeoAddress): string | null {
  if (b.locationMode === "online") return null;
  const city = b.city?.trim();
  if (!city) return null;
  const clean = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
  return [clean(b.address), [clean(b.postalCode), city].filter(Boolean).join(" "), (b.countryCode || "BE").toUpperCase()].filter(Boolean).join(", ");
}

/** Réponse du géocodeur (format Nominatim) → point, seulement s'il est plausible. */
export function parseGeocode(json: unknown): { lat: number; lng: number } | null {
  const first = Array.isArray(json) ? (json[0] as { lat?: unknown; lon?: unknown } | undefined) : undefined;
  const lat = Number(first?.lat), lng = Number(first?.lon);
  if (!first || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 };
}

/** Deux pros à la même adresse (cabinet partagé) : on écarte légèrement les repères pour qu'ils restent cliquables. */
export function spread<T extends { lat: number; lng: number }>(points: T[]): T[] {
  const seen = new Map<string, number>();
  return points.map((p) => {
    const k = `${p.lat},${p.lng}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    if (!n) return p;
    const a = n * 2.4; // angle d'or : les suivants tournent autour du premier
    return { ...p, lat: p.lat + 0.00012 * Math.sqrt(n) * Math.cos(a), lng: p.lng + 0.00018 * Math.sqrt(n) * Math.sin(a) };
  });
}

/**
 * Adresse de livraison (réponse détaillée) : seulement une rue ou un bâtiment, dans le bon code postal. Une commune seule ne suffit pas.
 * `exact` : le numéro a été trouvé, pas seulement la rue.
 */
export function parseAddress(json: unknown, postalCode: string): { lat: number; lng: number; exact: boolean } | null {
  const p = parseGeocode(json);
  if (!p) return null;
  const a = (json as { address?: { road?: string; pedestrian?: string; house_number?: string; postcode?: string } }[])[0]!.address ?? {};
  if (!a.road && !a.pedestrian && !a.house_number) return null;
  const digits = (s: string) => s.replace(/\W/g, "").toUpperCase();
  if (a.postcode && digits(a.postcode) !== digits(postalCode)) return null;
  return { ...p, exact: !!a.house_number };
}
