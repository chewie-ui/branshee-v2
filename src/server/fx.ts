import "server-only";

import { type Rates, parseEcbFeed, pickDay } from "@/lib/fx";

/**
 * Taux de change officiels de la Banque centrale européenne.
 *
 * Pour une facture d'achat libellée en devise, l'administration belge retient le taux de référence
 * publié par la BCE le jour de la facture (à défaut, la dernière publication qui précède : la BCE ne
 * publie ni le week-end ni les jours fériés). On ne convertit donc jamais au taux du jour où la
 * dépense est encodée, et on garde le taux retenu avec sa date pour pouvoir justifier le calcul.
 *
 * Le feed « 90 jours » suffit pour des dépenses encodées dans les temps. Pour une pièce plus
 * ancienne, on demande le taux plutôt que d'en inventer un.
 */

const FEED = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";
const TTL = 6 * 60 * 60 * 1000;

let cache: { at: number; days: Rates } | null = null;
let loading: Promise<Rates> | null = null;

async function load(): Promise<Rates> {
  if (cache && Date.now() - cache.at < TTL) return cache.days;
  if (loading) return loading;
  loading = (async () => {
    try {
      const res = await fetch(FEED, { signal: AbortSignal.timeout(12_000), cache: "no-store" });
      if (!res.ok) throw new Error(`BCE ${res.status}`);
      const days = parseEcbFeed(await res.text());
      if (!days.size) throw new Error("BCE : feed illisible");
      cache = { at: Date.now(), days };
      return days;
    } catch (e) {
      console.error("[change] taux BCE :", e);
      // On garde le dernier bon chargement : des taux de la veille valent mieux que pas de taux.
      if (cache) return cache.days;
      throw e;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Les devises publiées par la BCE, euro en tête, pour alimenter un sélecteur. */
export async function fxCurrencies(): Promise<string[]> {
  try {
    const days = await load();
    const last = [...days.keys()].sort().at(-1);
    const codes = [...(days.get(last ?? "") ?? new Map()).keys()].filter((c) => c !== "EUR").sort();
    return ["EUR", ...codes];
  } catch {
    return ["EUR"];
  }
}


export type FxResult =
  | { ok: true; cents: number; rate: number; rateDate: string }
  | { ok: false; reason: "too-old" | "unknown-currency" | "unavailable" };

/**
 * Convertit un montant en euros au taux BCE du jour de la pièce.
 * `amount` est en unités de la devise (12.34 = douze euros trente-quatre), `onDate` au format AAAA-MM-JJ.
 */
export async function fxToEuro(amount: number, currency: string, onDate: string): Promise<FxResult> {
  const code = String(currency || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return { ok: false, reason: "unknown-currency" };
  if (code === "EUR") return { ok: true, cents: Math.round(amount * 100), rate: 1, rateDate: onDate };
  let days: Rates;
  try {
    days = await load();
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const day = pickDay([...days.keys()], onDate);
  if (!day) return { ok: false, reason: "too-old" };
  const rate = days.get(day)?.get(code);
  if (!rate) return { ok: false, reason: "unknown-currency" };
  return { ok: true, cents: Math.round((amount / rate) * 100), rate, rateDate: day };
}
