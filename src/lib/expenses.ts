/** App Dépenses : catégories et calculs (purs). Montants en centimes. */
export const EXPENSE_CATEGORIES = [
  "Achats de marchandises",
  "Matériel et équipement",
  "Matériel informatique",
  "Logiciels et abonnements",
  "Loyer et charges",
  "Énergie et eau",
  "Téléphone et internet",
  "Véhicule et carburant",
  "Transport et déplacements",
  "Assurances",
  "Honoraires (comptable, avocat…)",
  "Sous-traitance",
  "Publicité et marketing",
  "Hébergement et domaines",
  "Restaurant et réception",
  "Hôtel et logement",
  "Formation",
  "Fournitures de bureau",
  "Frais bancaires",
  "Autre",
] as const;

export const isExpenseCategory = (c: unknown): c is string => typeof c === "string" && (EXPENSE_CATEGORIES as readonly string[]).includes(c);

/**
 * Part de la TVA déductible selon la catégorie (Code TVA belge, art. 45) :
 * - restaurant, réception, logement : TVA non déductible (§ 3, 3° et 4°) ;
 * - véhicule (voiture, carburant, entretien, leasing) : au plus 50 % (§ 2), selon l'usage professionnel.
 * Le reste : 100 % (dépense professionnelle d'une activité taxée).
 */
export const VAT_DEDUCTIBLE_SHARE: Record<string, number> = {
  "Restaurant et réception": 0,
  "Hôtel et logement": 0,
  "Véhicule et carburant": 0.5,
};
export const vatShare = (category: string) => VAT_DEDUCTIBLE_SHARE[category] ?? 1;
/** TVA récupérable d'une dépense (centimes, arrondi au centime inférieur : jamais plus que permis). */
export const deductibleVat = (e: { vatCents: number; category: string }) => Math.floor(e.vatCents * vatShare(e.category));

/** Montant hors TVA d'une dépense. */
export const excl = (e: { amountCents: number; vatCents: number }) => e.amountCents - e.vatCents;

/** TVA à 21 / 12 / 6 % comprise dans un montant TVAC (pour pré-remplir). */
export const vatFromGross = (grossCents: number, rate: number) => Math.round(grossCents - grossCents / (1 + rate / 100));
