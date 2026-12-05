/**
 * Import de prestations depuis des captures d'écran (ancienne page de réservation, carte de prix…).
 * L'IA recopie ce qui est écrit ; ici on nettoie, on lit durées et prix, et on retire les doublons
 * (deux captures qui se chevauchent montrent souvent les mêmes prestations). Pur et testé.
 */
import { parseDurationMin, parsePriceCents } from "./prospect-pages";

export type ImportedService = { name: string; description: string; category: string; durationMin: number; priceCents: number | null; uncertain: boolean };

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function parseServicesRead(text: string): ImportedService[] {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return [];
  let j: { prestations?: unknown };
  try { j = JSON.parse(m[0]) as { prestations?: unknown }; } catch { return []; }
  const out: ImportedService[] = [];
  for (const raw of Array.isArray(j.prestations) ? j.prestations : []) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const name = clean(o.nom, 120);
    if (!name) continue;
    const dur = parseDurationMin(clean(o.duree, 40));
    const price = parsePriceCents(clean(o.prix, 40));
    out.push({
      name,
      description: clean(o.description, 500),
      category: clean(o.categorie, 60),
      durationMin: dur && dur > 0 && dur <= 720 ? dur : 30,
      priceCents: price,
      uncertain: !dur || price == null || o.incertain === true,
    });
  }
  return dedupe(out);
}

/** Même nom, même prix et même durée = la même prestation vue sur deux captures. */
export function dedupe(list: ImportedService[]): ImportedService[] {
  const seen = new Map<string, ImportedService>();
  for (const s of list) {
    const k = `${s.name.toLowerCase()}|${s.priceCents}|${s.durationMin}`;
    const prev = seen.get(k);
    // Une description coupée sur une capture (« un joli é ») et entière sur l'autre : on garde la plus longue.
    if (!prev || s.description.length > prev.description.length) seen.set(k, prev ? { ...s, category: s.category || prev.category } : s);
  }
  return [...seen.values()];
}
