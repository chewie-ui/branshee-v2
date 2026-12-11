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
      desc: String(l?.desc ?? "").replace(/\[(PATIENT|CLIENT)\]/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, 2000),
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
