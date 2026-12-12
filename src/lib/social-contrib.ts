/**
 * Cotisations sociales d'indépendant (Belgique), estimation pure et testée. Montants en centimes.
 *
 * Source : « Note de cotisations 2026 » du SPF Sécurité sociale (montants hors frais de gestion de la caisse),
 * socialsecurity.belgium.be, vérifiée le 12/12/2026. Année incomplète : le revenu est ramené à l'année
 * (revenu × 4 ÷ trimestres d'activité), règle confirmée par Securex et Partena.
 * Les montants changent chaque année : BAREME est indexé par année, et une année inconnue ne donne aucun chiffre.
 */
export type SocialStatus = "principale" | "complementaire" | "etudiant";

type Scale = { minPrincipal: number; complementaryFloor: number; studentFloor: number; mid: number; top: number; rate: number; rateHigh: number };
export const BAREME: Record<number, Scale> = {
  2026: { minPrincipal: 17_374_08, complementaryFloor: 1_922_16, studentFloor: 8_687_04, mid: 75_024_54, top: 110_562_42, rate: 0.205, rateHigh: 0.1416 },
};

const bands = (s: Scale, income: number) => Math.min(income, s.mid) * s.rate + Math.max(0, Math.min(income, s.top) - s.mid) * s.rateHigh;

export type SocialEstimate = {
  /** Cotisation estimée pour les trimestres d'activité de l'année (centimes, hors frais de gestion). */
  cents: number;
  quarters: number;
  /** Revenu ramené à l'année qui sert de base. */
  annualIncome: number;
  /** Règle appliquée, en clair. */
  rule: string;
};

const eur = (c: number) => `${(c / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ")} €`;

/** Trimestres d'activité dans l'année : 4, ou moins si l'activité a commencé cette année-là (mois AAAA-MM). */
export function activeQuarters(year: number, since: string | null | undefined): number {
  const m = since?.match(/^(\d{4})-(\d{2})$/);
  if (!m) return 4;
  const y = Number(m[1]);
  if (y < year) return 4;
  if (y > year) return 0;
  return 4 - Math.floor((Number(m[2]) - 1) / 3);
}

/**
 * Estimation des cotisations d'une année à partir du bénéfice (ventes − dépenses) encodé.
 * Renvoie null si l'année n'a pas de barème connu : on n'invente pas de chiffre.
 */
export function socialEstimate(i: { year: number; status: SocialStatus; profitCents: number; quarters?: number }): SocialEstimate | null {
  const s = BAREME[i.year];
  if (!s) return null;
  const quarters = Math.max(0, Math.min(4, i.quarters ?? 4));
  if (quarters === 0) return { cents: 0, quarters, annualIncome: 0, rule: "Pas encore d'activité cette année-là." };
  const annual = Math.max(0, Math.round((i.profitCents * 4) / quarters));
  const share = quarters / 4;
  const part = (yearly: number) => Math.round(yearly * share);
  const yearNote = quarters < 4 ? ` Votre année est incomplète (${quarters} trimestre${quarters > 1 ? "s" : ""}) : le bénéfice est d'abord ramené à l'année, soit ${eur(annual)}.` : "";
  const principal = (): SocialEstimate => {
    const base = Math.max(annual, s.minPrincipal);
    return { cents: part(bands(s, base)), quarters, annualIncome: annual, rule: `${annual < s.minPrincipal ? `Sous ${eur(s.minPrincipal)} de bénéfice par an, la cotisation minimale s'applique : ${eur(Math.round((s.minPrincipal * s.rate) / 4))} par trimestre.` : `20,5 % du bénéfice jusqu'à ${eur(s.mid)}, puis 14,16 %.`}${yearNote}` };
  };
  if (i.status === "principale") return principal();
  if (i.status === "complementaire") {
    if (annual < s.complementaryFloor) return { cents: 0, quarters, annualIncome: annual, rule: `Activité complémentaire sous ${eur(s.complementaryFloor)} de bénéfice par an : pas de cotisation.${yearNote}` };
    return { cents: part(bands(s, annual)), quarters, annualIncome: annual, rule: `Activité complémentaire : 20,5 % du bénéfice (au-dessus de ${eur(s.complementaryFloor)} par an).${yearNote}` };
  }
  if (annual < s.studentFloor) return { cents: 0, quarters, annualIncome: annual, rule: `Étudiant-indépendant sous ${eur(s.studentFloor)} de bénéfice par an : pas de cotisation.${yearNote}` };
  if (annual < s.minPrincipal) return { cents: part((annual - s.studentFloor) * s.rate), quarters, annualIncome: annual, rule: `Étudiant-indépendant : 20,5 % seulement sur la partie du bénéfice au-dessus de ${eur(s.studentFloor)} par an.${yearNote}` };
  const p = principal();
  return { ...p, rule: `Au-dessus de ${eur(s.minPrincipal)} de bénéfice par an, un étudiant-indépendant cotise comme un indépendant à titre principal. ${p.rule}` };
}
