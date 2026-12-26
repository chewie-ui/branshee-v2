import "server-only";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { businesses, users } from "@/db/schema";
import { geoKey, parseAddress, parseGeocode } from "@/lib/geo";
import { visible } from "@/server/site";

/**
 * Coordonnées des professionnels pour la carte de l'annuaire, via Nominatim (OpenStreetMap) : gratuit, une requête par seconde
 * au plus, et seulement quand une adresse est nouvelle ou a changé. Seule l'adresse publique du professionnel est envoyée.
 */
const URL_ = () => (process.env.GEOCODER_URL || "https://nominatim.openstreetmap.org/search").replace(/\/$/, "");
let chain: Promise<unknown> = Promise.resolve();
let pausedUntil = 0;

/** Une requête par seconde au plus, toutes demandes confondues (règle d'usage du service). `maxWait` : au-delà, on renonce. */
let free = 0;
async function turn(maxWait = Infinity) {
  const wait = Math.max(0, free - Date.now());
  if (wait > maxWait) return false;
  free = Math.max(free, Date.now()) + 1100;
  if (wait) await new Promise((ok) => setTimeout(ok, wait));
  return true;
}

export type FoundAddress = { lat: number; lng: number; exact: boolean };
const cache = new Map<string, { at: number; v: FoundAddress | null }>();

/**
 * Adresse d'une livraison → point précis. null : rue introuvable à cet endroit ; "retry" : service indisponible.
 * Seule l'adresse est envoyée (ni nom, ni téléphone). Le code postal trouvé doit être celui demandé.
 */
export async function findAddress(a: { street: string; postalCode: string; city: string; countryCode: string }): Promise<FoundAddress | null | "retry"> {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim();
  const q = new URLSearchParams({ format: "jsonv2", limit: "1", addressdetails: "1", street: clean(a.street), postalcode: clean(a.postalCode), city: clean(a.city), countrycodes: a.countryCode.toLowerCase() });
  const key = q.toString().toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 3600_000) return hit.v;
  if (!(await turn(6000))) return "retry";
  try {
    const res = await fetch(`${URL_()}?${q}`, { headers: { "User-Agent": "Skydev livraison (https://skydev.be)", "Accept-Language": "fr" }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return "retry";
    const v = parseAddress(await res.json(), a.postalCode);
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    cache.set(key, { at: Date.now(), v });
    return v;
  } catch {
    return "retry";
  }
}

async function lookup(q: string): Promise<{ lat: number; lng: number } | null | "retry"> {
  await turn();
  try {
    const res = await fetch(`${URL_()}?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`, {
      headers: { "User-Agent": "Skydev annuaire (https://skydev.be)", "Accept-Language": "fr" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return "retry";
    return parseGeocode(await res.json());
  } catch {
    return "retry";
  }
}

/**
 * Place quelques pros visibles dont l'adresse n'a pas encore été cherchée (ou a changé). Appelé en arrière-plan
 * quand l'annuaire est consulté : la carte se remplit automatiquement, sans tâche planifiée.
 */
export function geocodeMissing(limit = 3) {
  if (Date.now() < pausedUntil) return chain;
  chain = chain.then(async () => {
    const rows = await db
      .select({ id: businesses.id, address: businesses.address, postalCode: businesses.postalCode, city: businesses.city, countryCode: businesses.countryCode, locationMode: businesses.locationMode, geocodedFor: businesses.geocodedFor })
      .from(businesses)
      .innerJoin(users, eq(users.id, businesses.ownerId))
      .where(and(visible, isNotNull(businesses.city), ne(businesses.locationMode, "online")))
      .limit(2000);
    // « Déjà cherché pour cette adresse » se compare ici plutôt qu'en SQL : une seule définition de l'adresse (geoKey).
    const todo = rows.filter((b) => { const k = geoKey(b); return k && k !== b.geocodedFor; }).slice(0, limit);
    for (const b of todo) {
      const key = geoKey(b);
      if (!key || key === b.geocodedFor) continue;
      const r = await lookup(key);
      if (r === "retry") { pausedUntil = Date.now() + 10 * 60_000; return; }
      // Rue introuvable : on retombe sur la localité, pour que le pro soit quand même sur la carte.
      const point = r ?? (b.address ? await new Promise<Awaited<ReturnType<typeof lookup>>>((ok) => setTimeout(() => ok(lookup(geoKey({ ...b, address: null })!)), 1100)) : null);
      if (point === "retry") { pausedUntil = Date.now() + 10 * 60_000; return; }
      await db.update(businesses).set({ latitude: point?.lat ?? null, longitude: point?.lng ?? null, geocodedFor: key }).where(eq(businesses.id, b.id));
      await new Promise((ok) => setTimeout(ok, 1100));
    }
  }).catch(() => {});
  return chain;
}
