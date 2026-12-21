/**
 * Lecture du feed de taux de la Banque centrale européenne, sans accès réseau :
 * le téléchargement et le cache vivent dans `server/fx.ts`.
 */

/** Par jour : devise → nombre d'unités pour 1 euro (ce que publie la BCE). */
export type Rates = Map<string, Map<string, number>>;
export function parseEcbFeed(xml: string): Rates {
  const days: Rates = new Map();
  // <Cube time="2026-12-18"><Cube currency="USD" rate="1.0704"/>…</Cube>
  for (const block of xml.split(/<Cube\s+time=/).slice(1)) {
    const day = /^"(\d{4}-\d{2}-\d{2})"/.exec(block)?.[1];
    if (!day) continue;
    const one = new Map<string, number>([["EUR", 1]]);
    for (const m of block.matchAll(/currency="([A-Z]{3})"\s+rate="([\d.]+)"/g)) {
      const rate = Number(m[2]);
      if (Number.isFinite(rate) && rate > 0) one.set(m[1]!, rate);
    }
    if (one.size > 1) days.set(day, one);
  }
  return days;
}

/**
 * Le jour de publication à retenir : celui de la pièce, sinon la dernière publication qui le précède
 * (la BCE ne publie ni le week-end ni les jours fériés). `null` si la pièce est plus ancienne que le feed.
 */
export function pickDay(days: string[], onDate: string): string | null {
  const sorted = [...days].sort();
  const before = sorted.filter((d) => d <= onDate).at(-1);
  if (before) return before;
  // Date future (pièce datée de demain) : la dernière publication connue.
  return sorted.length && onDate > sorted[0]! ? sorted.at(-1)! : null;
}

/**
 * Les devises publiées chaque jour par la BCE. En tête, celles qu'un indépendant belge
 * rencontre vraiment (abonnements américains, fournisseurs britanniques ou suisses).
 */
export const FX_CURRENCIES = [
  "EUR", "USD", "GBP", "CHF",
  "AUD", "BGN", "BRL", "CAD", "CNY", "CZK", "DKK", "HKD", "HUF", "IDR", "ILS", "INR",
  "ISK", "JPY", "KRW", "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "ZAR",
] as const;

export function isFxCurrency(code: string): boolean {
  return (FX_CURRENCIES as readonly string[]).includes(code.toUpperCase());
}

/** « 12,34 » comme « 12.34 » : les deux séparateurs décimaux se tapent au clavier. */
export function parseAmount(text: string): number | null {
  const n = Number(String(text).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
