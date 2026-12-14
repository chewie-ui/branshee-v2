/**
 * Impôt des personnes physiques (Belgique) : estimation pure et testée, en centimes.
 *
 * Sources (vérifiées le 12/12/2026) :
 * - tranches : SPF Finances, « Taux d'imposition » (revenus 2025 et 2026) ;
 * - quotité exemptée : 10 910 € (revenus 2025) ; 11 550 € (revenus 2026, loi du 15 juillet 2026) ;
 * - forfait de frais des bénéfices : 30 %, plafonné à 5 930 € (revenus 2025) et 6 070 € (revenus 2026).
 * C'est une estimation : pas de personnes à charge, pas de réductions d'impôt, pas de cotisation spéciale.
 * Une année sans barème ne donne aucun chiffre.
 */
type Scale = { bands: [number, number][]; exempt: number; forfaitMax: number };
export const IPP: Record<number, Scale> = {
  2025: { bands: [[16_320_00, 0.25], [28_800_00, 0.4], [49_840_00, 0.45], [Infinity, 0.5]], exempt: 10_910_00, forfaitMax: 5_930_00 },
  2026: { bands: [[16_720_00, 0.25], [29_510_00, 0.4], [51_070_00, 0.45], [Infinity, 0.5]], exempt: 11_550_00, forfaitMax: 6_070_00 },
};

const onBands = (s: Scale, income: number) => {
  let tax = 0;
  let from = 0;
  for (const [to, rate] of s.bands) {
    if (income <= from) break;
    tax += (Math.min(income, to) - from) * rate;
    from = to;
  }
  return tax;
};

/** Impôt sur un revenu imposable (centimes), additionnels communaux compris. null si l'année est inconnue. */
export function incomeTax(year: number, taxableCents: number, communalRate = 0.07): number | null {
  const s = IPP[year];
  if (!s) return null;
  const income = Math.max(0, taxableCents);
  // La quotité exemptée est une réduction d'impôt, calculée sur le bas du barème.
  const state = Math.max(0, onBands(s, income) - onBands(s, Math.min(income, s.exempt)));
  return Math.round(state * (1 + communalRate));
}

/** Impôt en plus dû à l'activité d'indépendant, par-dessus les autres revenus du foyer (salaire…). */
export function extraTax(i: { year: number; otherCents: number; proCents: number; communalRate?: number }): number | null {
  const withPro = incomeTax(i.year, Math.max(0, i.otherCents) + Math.max(0, i.proCents), i.communalRate);
  const without = incomeTax(i.year, Math.max(0, i.otherCents), i.communalRate);
  return withPro === null || without === null ? null : withPro - without;
}

/**
 * Forfait légal de frais (art. 51 CIR 92) : 30 % des recettes moins les cotisations sociales, plafonné.
 * Il n'existe QUE pour les profits (professions libérales, cadre XVIII) et les salariés : un commerçant ou un artisan
 * (bénéfices, cadre XVII) ne déduit que ses frais réels.
 */
export function forfaitBenefices(year: number, revenueCents: number, socialCents: number): number | null {
  const s = IPP[year];
  if (!s) return null;
  return Math.min(s.forfaitMax, Math.floor(Math.max(0, revenueCents - socialCents) * 0.3));
}

export type ActivityTax = { forfaitCents: number; useForfait: boolean; costsCents: number; taxableCents: number; taxCents: number };
/**
 * Impôt dû à l'activité : recettes − cotisations sociales payées − frais, taxé par-dessus les autres revenus.
 * Frais réels par défaut. `forfait: true` (profession libérale, cadre XVIII seulement) : le plus avantageux du forfait
 * et des frais réels. null si l'année n'a pas de barème.
 */
export function activityTax(i: { year: number; revenueCents: number; socialPaidCents: number; realCostsCents: number; otherCents: number; communalRate?: number; forfait?: boolean }): ActivityTax | null {
  const forfaitCents = forfaitBenefices(i.year, i.revenueCents, i.socialPaidCents);
  if (forfaitCents === null) return null;
  const useForfait = i.forfait === true && forfaitCents > i.realCostsCents;
  const costsCents = useForfait ? forfaitCents : i.realCostsCents;
  const taxableCents = Math.max(0, i.revenueCents - i.socialPaidCents - costsCents);
  const taxCents = extraTax({ year: i.year, otherCents: i.otherCents, proCents: taxableCents, communalRate: i.communalRate });
  return taxCents === null ? null : { forfaitCents, useForfait, costsCents, taxableCents, taxCents };
}
