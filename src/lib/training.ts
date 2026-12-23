/** App Formation : règles partagées entre l'écran et le serveur. */

export type GuideItem = { name: string; qty: number | null; unit: string };
export type GuideStep = { text: string; photo: string | null };

/** Unités proposées. « pièce » s'accorde ; les autres s'écrivent telles quelles. */
export const UNITS = ["g", "kg", "ml", "cl", "l", "pièce", "tranche", "feuille", "c. à soupe", "c. à café", "pincée", "min", "cm"] as const;

export const MAX_VIDEO = 300 * 1024 * 1024;
export const MAX_PHOTO = 8 * 1024 * 1024;
/** Place totale par entreprise. */
export const MAX_TOTAL = 2 * 1024 * 1024 * 1024;
/** Taille d'un morceau : sous la limite du serveur web, et vite renvoyé si la 4G coupe. */
export const CHUNK = 4 * 1024 * 1024;

const PLURAL = new Set(["pièce", "tranche", "feuille", "pincée"]);
/** Un nombre lisible sur un plan de travail : 112,5 → « 113 », 7,25 → « 7,3 », 0,5 → « 0,5 ». */
export function niceNumber(n: number, locale = "fr"): string {
  const digits = n >= 20 ? 0 : n >= 2 ? 1 : 2;
  return new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-BE", { maximumFractionDigits: digits }).format(n);
}

/** Quantité d'un ingrédient pour la production voulue : 80 g pour 8 pièces → « 1,25 kg » pour 125 pièces. */
export function scaledQty(item: GuideItem, factor: number, locale = "fr"): string {
  if (item.qty === null || !Number.isFinite(item.qty)) return "";
  let n = item.qty * (Number.isFinite(factor) && factor > 0 ? factor : 1), unit = item.unit;
  const exact = (x: number) => new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-BE", { maximumFractionDigits: 2 }).format(x);
  if ((unit === "g" || unit === "ml") && n >= 1000) { n /= 1000; unit = unit === "g" ? "kg" : "l"; return `${exact(n)} ${unit}`; }
  if ((unit === "kg" || unit === "l") && n < 1) { n *= 1000; unit = unit === "kg" ? "g" : "ml"; return `${niceNumber(n, locale)} ${unit}`; }
  // Sans changement de production, on affiche ce qui a été écrit, pas un arrondi.
  const shown = factor === 1 || unit === "kg" || unit === "l" ? exact(n) : niceNumber(n, locale);
  if (locale === "fr" && PLURAL.has(unit) && n >= 2) unit += "s";
  return unit ? `${shown} ${unit}` : shown;
}

/** « 8 pièces », « 1 pièce », « 2 l ». */
export function yieldText(qty: number, unit: string, locale = "fr"): string {
  const u = locale === "fr" && PLURAL.has(unit) && qty >= 2 ? `${unit}s` : unit;
  return `${new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-BE", { maximumFractionDigits: 2 }).format(qty)} ${u}`.trim();
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Nombre tapé à la main (« 12,5 »). Vide ou illisible → null. */
export function parseQty(v: string): number | null {
  const s = v.replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) return null;
  return Number(s);
}

/** En-tête Range d'une lecture vidéo (« bytes=0- », « bytes=-500 »). `null` = hors du fichier. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | undefined {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return undefined;
  if (!m[1]) { const n = Number(m[2]); return n > 0 ? { start: Math.max(0, size - n), end: size - 1 } : null; }
  const start = Number(m[1]), end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start < size && start <= end ? { start, end } : null;
}

/** Type réel d'une vidéo, d'après ses premiers octets (MP4, MOV d'iPhone, WebM). */
export function sniffVideo(head: Uint8Array): string | null {
  const s = String.fromCharCode(...head.slice(4, 8));
  // Un .mov est servi comme un MP4 : même format à l'intérieur, et tous les navigateurs acceptent ce nom.
  if (s === "ftyp" || s === "moov" || s === "mdat" || s === "wide") return "video/mp4";
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video/webm";
  return null;
}
