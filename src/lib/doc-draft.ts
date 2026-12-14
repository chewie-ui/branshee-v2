import { UNITS, VAT_RATES } from "@/lib/invoicing";

/** Brouillon de lignes proposé par l'IA à partir d'une description dictée ou tapée. Pur : testable sans réseau. */
export type DraftLine = { desc: string; qty: number; unit: string; price: number; vat: number; free: boolean };
export type DocDraft = { lines: DraftLine[]; notes: string };

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Clients déjà connus dont le nom (ou la société) figure dans le texte : pour pré-choisir le client et retirer son nom avant l'IA. */
export function mentioned<T extends { id: string; name: string; company?: string | null }>(text: string, customers: T[]): T[] {
  const hay = ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return customers.filter((c) => {
    const names = [c.name, c.company ?? "", c.name.split(/\s+/).reverse().join(" ")].map((n) => fold(n).replace(/[^\p{L}\p{N}]+/gu, " ").trim()).filter((n) => n.length >= 4);
    return names.some((n) => hay.includes(` ${n} `));
  });
}

const n = (v: unknown, min: number, max: number) => {
  const x = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x * 100) / 100)) : 0;
};

/** Titre de ligne : sans le numéro d'ordre (« 3. ») ; et sans « (offert) » quand la case Offert le dit déjà. */
function cleanDesc(desc: string, free: boolean) {
  const [title = "", ...rest] = desc.split("\n");
  let t = title.replace(/^\s*\d{1,2}[.)]\s+/, "");
  if (free) t = t.replace(/\s*[([]\s*(offerte?s?|gratuite?s?|cadeau)\s*[)\]]\s*$/i, "");
  return [t.trim() || title.trim(), ...rest].join("\n");
}

/** Lit la réponse de l'IA (JSON, éventuellement entouré de texte) et la borne : unités et taux connus, 40 lignes au plus. */
export function parseDocDraft(raw: string, defaultVat = 21): DocDraft | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let j: { lines?: unknown; notes?: unknown };
  try { j = JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
  if (!Array.isArray(j.lines)) return null;
  const lines = (j.lines as Record<string, unknown>[]).slice(0, 40).map((l) => {
    const unit = String(l?.unit ?? "").trim().toLowerCase();
    const vat = Number(l?.vat);
    return {
      desc: cleanDesc(String(l?.desc ?? "").replace(/\[(PATIENT|CLIENT)\]/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, 2000), l?.free === true),
      qty: n(l?.qty, 0, 1_000_000) || 1,
      unit: (UNITS as readonly string[]).includes(unit) ? unit : "forfait",
      price: n(l?.price, 0, 10_000_000),
      vat: (VAT_RATES as readonly number[]).includes(vat) ? vat : defaultVat,
      free: l?.free === true,
    };
  }).filter((l) => l.desc);
  if (!lines.length) return null;
  return { lines, notes: String(j.notes ?? "").trim().slice(0, 2000) };
}

/** Ce que l'IA a lu sur un devis ou une facture papier (photos ou PDF). */
export type DocScan = DocDraft & { readable: boolean; client: string | null; number: string | null; date: string | null; validUntil: string | null; pricesInclVat: boolean };

/**
 * Réponse de l'IA après lecture d'un document → brouillon. Les prix imprimés TVA comprise sont ramenés hors TVA ici,
 * par le code (l'IA ne calcule rien) ; sans TVA à facturer, le prix imprimé est gardé tel quel.
 */
export function parseDocScan(raw: string, noVat: boolean): DocScan | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let j: Record<string, unknown>;
  try { j = JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
  const s = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const date = s(j.date, 10);
  const until = s(j.valable, 10);
  const head = { readable: j.lisible !== false, client: s(j.client, 120), number: s(j.numero, 60), date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null, validUntil: until && /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null, pricesInclVat: j.prix_ttc === true };
  const d = parseDocDraft(raw);
  if (!d) return head.readable ? null : { ...head, lines: [], notes: "" };
  const lines = head.pricesInclVat && !noVat ? d.lines.map((l) => ({ ...l, price: Math.round((l.price / (1 + l.vat / 100)) * 100) / 100 })) : d.lines;
  return { ...head, lines, notes: d.notes };
}
