/**
 * « Faites-le pour moi » : à partir de photos de tarifs et/ou du site du professionnel, l'IA prépare ses prestations,
 * ses horaires, une présentation et son adresse. Ici : lecture et nettoyage de sa réponse. Pur, sans accès réseau.
 */
import { parseServicesRead, type ImportedService } from "./service-import";

export type DraftDay = { start: string; end: string } | null;
export type AutoDraft = {
  services: ImportedService[];
  /** Clé = jour (0 dimanche … 6 samedi). Absent si aucun horaire n'a été trouvé. */
  hours: Record<number, DraftDay> | null;
  description: string;
  address: { street: string; postalCode: string; city: string } | null;
  phone: string;
};

const DAY_KEYS: Record<string, number> = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const hm = (h: string, m?: string) => {
  const hh = Number(h), mm = Number(m ?? 0);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 ? `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}` : null;
};

/** « 09:00-12:00, 13:30-18:00 » → première ouverture et dernière fermeture de la journée (une seule plage). */
export function parseDayHours(raw: unknown): DraftDay {
  const s = clean(raw, 80).toLowerCase();
  if (!s || /ferm|clos|closed|repos/.test(s)) return null;
  const times = [...s.matchAll(/(\d{1,2})\s*(?:[:h.]\s*(\d{2}))?/g)].map((m) => hm(m[1]!, m[2])).filter((t): t is string => !!t);
  if (times.length < 2) return null;
  const start = times[0]!, end = times[times.length - 1]!;
  return start < end ? { start, end } : null;
}

export function parseAutoSetup(text: string): AutoDraft {
  const services = parseServicesRead(text);
  const m = text.match(/\{[\s\S]*\}/);
  let j: Record<string, unknown> = {};
  try { j = m ? (JSON.parse(m[0]) as Record<string, unknown>) : {}; } catch { j = {}; }
  const h = (j.horaires && typeof j.horaires === "object" ? j.horaires : {}) as Record<string, unknown>;
  const hours: Record<number, DraftDay> = {};
  let found = false;
  for (const [k, d] of Object.entries(DAY_KEYS)) {
    const v = h[k];
    hours[d] = parseDayHours(v);
    if (clean(v, 80)) found = true;
  }
  const a = (j.adresse && typeof j.adresse === "object" ? j.adresse : {}) as Record<string, unknown>;
  const address = { street: clean(a.rue, 120), postalCode: clean(a.code_postal, 12), city: clean(a.ville, 80) };
  return {
    services,
    hours: found && Object.values(hours).some(Boolean) ? hours : null,
    description: clean(j.presentation, 600),
    address: address.street || address.city ? address : null,
    phone: clean(j.telephone, 30).replace(/[^\d+ ]/g, "").trim(),
  };
}

/** Texte lisible d'une page web : sans scripts ni balises, mais avec ses données structurées (horaires, adresse). */
export function pageText(html: string, max = 14000): string {
  const ld = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!.trim()).join("\n").slice(0, 4000);
  const body = html
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&euro;/g, "€").replace(/&#8364;/g, "€").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  return (ld ? `${body.slice(0, max - ld.length)}\n\nDONNÉES STRUCTURÉES :\n${ld}` : body.slice(0, max)).trim();
}
