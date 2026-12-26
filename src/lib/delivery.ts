/** App Livraison : zones, distances, horaires et tournée (pur, testé). */

export type Point = { lat: number; lng: number };
/** Une zone va jusqu'à `km` autour de l'établissement, à vol d'oiseau. */
export type DeliveryZone = { km: number; feeCents: number; minCents: number };
export type HourRange = { start: string; end: string };
/** Horaires par jour (0 = dimanche). Une plage peut passer minuit (18:00 → 01:00). */
export type DeliveryHours = Partial<Record<number, HourRange[]>>;

export const MAX_ZONES = 5;
export const MAX_KM = 50;
export const DEFAULT_ZONES: DeliveryZone[] = [{ km: 5, feeCents: 250, minCents: 1500 }];

/** Distance à vol d'oiseau, en mètres. */
export function distanceM(a: Point, b: Point) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h))));
}

export const sortZones = (zones: DeliveryZone[]) => [...zones].sort((a, b) => a.km - b.km);
/** Périmètre maximum : la zone la plus large. */
export const maxKm = (zones: DeliveryZone[]) => zones.reduce((a, z) => Math.max(a, z.km), 0);
/** Première zone qui contient cette distance ; null : trop loin. */
export const zoneFor = (zones: DeliveryZone[], meters: number) => sortZones(zones).find((z) => meters <= z.km * 1000) ?? null;
/** Frais dus pour ce panier (offerts à partir d'un montant, si choisi). */
export const feeFor = (zone: DeliveryZone, itemsCents: number, freeFromCents: number | null) => (freeFromCents != null && itemsCents >= freeFromCents ? 0 : zone.feeCents);

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Jour (0-6) et minutes écoulées depuis minuit, à l'heure de l'établissement. */
export function localNow(now: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday!), min: Number(p.hour) * 60 + Number(p.minute) };
}

/** Plages encore utiles maintenant, en minutes depuis minuit d'aujourd'hui (celle d'hier qui passe minuit comprise). */
function ranges(hours: DeliveryHours, day: number) {
  const today = (hours[day] ?? []).map((r) => { const s = toMin(r.start), e = toMin(r.end); return { s, e: e <= s ? e + 1440 : e }; });
  const late = (hours[(day + 6) % 7] ?? []).map((r) => ({ s: toMin(r.start) - 1440, e: toMin(r.end) })).filter((r) => r.e <= r.s + 1440 && r.e > 0);
  return [...late, ...today].sort((a, b) => a.s - b.s);
}

/**
 * Ce que le client peut choisir maintenant : « dès que possible » si le service est ouvert, et les heures d'arrivée
 * encore possibles aujourd'hui (toutes les 15 minutes, délai de préparation compris). `opensAt` : prochaine ouverture du jour.
 */
export function openState(hours: DeliveryHours, now: Date, tz: string, leadMin: number) {
  const { day, min } = localNow(now, tz);
  const rs = ranges(hours, day);
  const open = rs.some((r) => min >= r.s && min < r.e);
  const next = rs.find((r) => r.s > min);
  const slots: string[] = [];
  for (const r of rs) {
    const from = Math.max(r.s, min) + leadMin;
    for (let m = Math.ceil(from / 15) * 15; m <= r.e; m += 15) if (m > min + leadMin && !slots.includes(toTime(m))) slots.push(toTime(m));
  }
  return { open, opensAt: open || !next ? null : toTime(next.s), slots };
}

/** Heure « 19:15 » choisie par le client → instant réel, aujourd'hui ou juste après minuit. */
export function slotToDate(slot: string, now: Date, tz: string) {
  const { min } = localNow(now, tz);
  let d = toMin(slot) - min;
  if (d < -60) d += 1440;
  return new Date(Math.floor(now.getTime() / 60_000) * 60_000 + d * 60_000);
}

/** Horaires bien formés : au plus trois plages par jour, sans plage vide. */
export function cleanHours(input: unknown): DeliveryHours | null {
  if (!input || typeof input !== "object") return null;
  const out: DeliveryHours = {};
  for (let d = 0; d < 7; d++) {
    const list = (input as Record<string, unknown>)[d];
    if (list == null) continue;
    if (!Array.isArray(list) || list.length > 3) return null;
    const rs: HourRange[] = [];
    for (const r of list as { start?: unknown; end?: unknown }[]) {
      const ok = (t: unknown): t is string => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
      if (!ok(r?.start) || !ok(r?.end) || r.start === r.end) return null;
      rs.push({ start: r.start, end: r.end });
    }
    if (rs.length) out[d] = rs.sort((a, b) => a.start.localeCompare(b.start));
  }
  return out;
}

/** Ordre de tournée : à chaque arrêt, le plus proche. Suffisant pour quelques livraisons, sans service extérieur. */
export function routeOrder<T extends Point>(from: Point, stops: T[]): T[] {
  const left = [...stops], out: T[] = [];
  let at = from;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (distanceM(at, left[i]!) < distanceM(at, left[best]!)) best = i;
    at = left[best]!;
    out.push(left.splice(best, 1)[0]!);
  }
  return out;
}

/** Itinéraire dans l'application de cartes du téléphone, avec les arrêts dans l'ordre (dix au plus). */
export function directionsUrl(stops: string[]) {
  const s = stops.slice(0, 10);
  const q = new URLSearchParams({ api: "1", destination: s.at(-1) ?? "", travelmode: "driving" });
  if (s.length > 1) q.set("waypoints", s.slice(0, -1).join("|"));
  return `https://www.google.com/maps/dir/?${q}`;
}

/** Étape d'une commande, telle que l'équipe et le client la voient. */
export type DeliveryStage = "new" | "preparing" | "ready" | "out" | "served" | "cancelled";
export const stageOf = (status: string, outAt: Date | string | null): DeliveryStage => (status === "ready" && outAt ? "out" : (["new", "preparing", "ready", "served", "cancelled"].includes(status) ? (status as DeliveryStage) : "new"));

export const fullAddress = (a: { street: string; postalCode: string; city: string }) => `${a.street}, ${a.postalCode} ${a.city}`;
