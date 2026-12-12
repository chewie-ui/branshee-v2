/**
 * Préparation de la déclaration d'impôt d'un indépendant en nom propre (partie 2), pure et testée.
 * Montants en centimes. Rien n'est envoyé au fisc : la page donne les montants à recopier, et dit ce qu'elle ne sait pas.
 *
 * Règles (vérifiées le 12/12/2026) :
 * - restaurant : déductible à 69 % (KBC, Securex, Xerius, Accountable concordent) ; réceptions et cadeaux : 50 % ;
 * - voiture : la part déductible dépend du véhicule (CO2, carburant) : elle n'est pas devinée, l'utilisateur la donne ;
 * - un investissement se déduit sur plusieurs années (usage : 3 ans pour l'informatique, 5 ans pour le matériel) ;
 *   sous 1 000 €, l'usage est de le déduire en une fois. Ce sont des usages, pas des obligations : c'est dit à l'écran.
 * Codes de la partie 2 (exercice 2026) : cadre XVII 1600 / 1632 / 1606, cadre XVIII 1650 / 1656 / 1657.
 */
export const RESTAURANT = "Restaurant et réception";
export const VEHICLE = "Véhicule et carburant";
/** Paiements à la caisse d'assurances sociales : déduits à part (case 1632 ou 1656), pas dans les « autres frais ». */
export const SOCIAL = "Cotisations sociales";
export const INVESTMENT_YEARS: Record<string, number> = { "Matériel informatique": 3, "Matériel et équipement": 5 };
export const INVESTMENT_FLOOR_CENTS = 1_000_00;
export const RESTAURANT_SHARE = 0.69;

export type TaxExpense = { id: string; date: string; label: string; category: string; costCents: number };
export type TaxLine = { category: string; totalCents: number; share: number | null; deductibleCents: number; note?: string };
export type TaxInvestment = { id: string; label: string; date: string; costCents: number; years: number; yearIndex: number; annuityCents: number };
export type TaxPrep = { revenueCents: number; lines: TaxLine[]; investments: TaxInvestment[]; expensesCents: number; investmentsCents: number; deductibleCents: number; socialPaidCents: number; resultCents: number; vehiclePending: number };

const isInvestment = (e: TaxExpense) => INVESTMENT_YEARS[e.category] !== undefined && e.costCents >= INVESTMENT_FLOOR_CENTS;

/**
 * @param expenses dépenses validées de l'année ET des années précédentes (pour les investissements encore en cours).
 * @param vehicleShare part déductible des frais de voiture (0 à 1), ou null si l'utilisateur ne l'a pas encore donnée.
 */
export function taxPrep(i: { year: number; revenueCents: number; expenses: TaxExpense[]; vehicleShare: number | null }): TaxPrep {
  const yearOf = (e: TaxExpense) => Number(e.date.slice(0, 4));
  const byCat = new Map<string, number>();
  const investments: TaxInvestment[] = [];
  let socialPaidCents = 0;
  for (const e of i.expenses) {
    const y = yearOf(e);
    if (y > i.year) continue;
    if (isInvestment(e)) {
      const years = INVESTMENT_YEARS[e.category]!;
      const idx = i.year - y + 1;
      if (idx > years) continue;
      // Annuités égales ; la dernière prend le reste, pour retomber exactement sur le prix.
      const annuity = Math.floor(e.costCents / years);
      investments.push({ id: e.id, label: e.label, date: e.date, costCents: e.costCents, years, yearIndex: idx, annuityCents: idx === years ? e.costCents - annuity * (years - 1) : annuity });
      continue;
    }
    if (e.category === SOCIAL) { if (y === i.year) socialPaidCents += e.costCents; continue; }
    if (y === i.year) byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.costCents);
  }
  const lines: TaxLine[] = [...byCat].sort((a, b) => b[1] - a[1]).map(([category, totalCents]) => {
    if (category === RESTAURANT) return { category, totalCents, share: RESTAURANT_SHARE, deductibleCents: Math.floor(totalCents * RESTAURANT_SHARE), note: "Restaurant : 69 %. Si c'est une réception ou un cadeau d'affaires, c'est 50 % : corrigez à la main." };
    if (category === VEHICLE) return i.vehicleShare === null ? { category, totalCents, share: null, deductibleCents: 0, note: "La part déductible dépend de votre véhicule : indiquez-la ci-dessous. En attendant, rien n'est compté." } : { category, totalCents, share: i.vehicleShare, deductibleCents: Math.floor(totalCents * i.vehicleShare), note: "Part que vous avez indiquée, pour l'usage professionnel et selon votre véhicule." };
    return { category, totalCents, share: 1, deductibleCents: totalCents };
  });
  investments.sort((a, b) => a.date.localeCompare(b.date));
  const expensesCents = lines.reduce((a, l) => a + l.deductibleCents, 0);
  const investmentsCents = investments.reduce((a, x) => a + x.annuityCents, 0);
  const deductibleCents = expensesCents + investmentsCents;
  return { revenueCents: i.revenueCents, lines, investments, expensesCents, investmentsCents, deductibleCents, socialPaidCents, resultCents: i.revenueCents - deductibleCents - socialPaidCents, vehiclePending: lines.find((l) => l.category === VEHICLE && l.share === null)?.totalCents ?? 0 };
}
