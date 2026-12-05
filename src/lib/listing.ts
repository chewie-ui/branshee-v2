/**
 * Listing annuel des clients assujettis (TVA belge) : clients avec un n° de TVA belge à qui on a facturé plus de
 * 250 € hors TVA sur l'année civile (notes de crédit déduites). Pur et testé. Montants en centimes.
 */
import { validEnterpriseNumber } from "./ubl";

export const LISTING_THRESHOLD = 25_000;
export type ListingDoc = { docType: "invoice" | "credit"; clientName: string; clientVat: string; ht: number; vat: number };
export type ListingRow = { vat: string; name: string; ht: number; vatAmount: number; docs: number };

/** BE + 10 chiffres valides (clé mod 97), ou null : particuliers et clients étrangers ne vont pas au listing. */
export function beVat(v: string): string | null {
  const s = v.replace(/[\s.\-]/g, "").toUpperCase();
  const d = s.startsWith("BE") ? s.slice(2) : /^\d{9,10}$/.test(s) ? s : "";
  const n = d.length === 9 ? `0${d}` : d;
  return /^[01]\d{9}$/.test(n) && validEnterpriseNumber(n) ? `BE${n}` : null;
}

export function buildListing(docs: ListingDoc[]) {
  const by = new Map<string, ListingRow>();
  const skipped = { foreignOrPrivate: 0 };
  for (const d of docs) {
    const vat = beVat(d.clientVat);
    if (!vat) { skipped.foreignOrPrivate++; continue; }
    const sign = d.docType === "credit" ? -1 : 1;
    const r = by.get(vat) ?? { vat, name: d.clientName, ht: 0, vatAmount: 0, docs: 0 };
    r.ht += sign * Math.abs(d.ht);
    r.vatAmount += sign * Math.abs(d.vat);
    r.docs++;
    by.set(vat, r);
  }
  const rows = [...by.values()].filter((r) => r.ht > LISTING_THRESHOLD).sort((a, b) => b.ht - a.ht);
  return { rows, total: { ht: rows.reduce((a, r) => a + r.ht, 0), vat: rows.reduce((a, r) => a + r.vatAmount, 0) }, belowThreshold: by.size - rows.length, skipped };
}
