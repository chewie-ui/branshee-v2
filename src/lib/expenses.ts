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
  "Cotisations sociales",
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

/**
 * Case d'achat de la déclaration TVA (montant HTVA) : 81 marchandises, 83 biens d'investissement, 82 le reste
 * (services et biens divers). Le matériel est classé en investissement : à revoir avec un comptable si c'est
 * un petit achat consommable.
 */
export const purchaseGrid = (category: string): "81" | "82" | "83" =>
  category === "Achats de marchandises" ? "81" : category === "Matériel et équipement" || category === "Matériel informatique" ? "83" : "82";

/**
 * Montant d'une dépense dans les cases d'achat 81/82/83 : hors TVA DÉDUCTIBLE (manuel Intervat, SPF Finances).
 * La TVA non récupérable (restaurant, part privée d'un véhicule…) reste dans la case ; en autoliquidation,
 * la part non déductible de la TVA autoliquidée aussi.
 */
export const purchaseGridAmount = (e: { amountCents: number; vatCents: number; category: string; reverseVatCents?: number }) => {
  const rc = e.reverseVatCents ?? 0;
  return e.amountCents - deductibleVat({ vatCents: e.vatCents, category: e.category }) + (rc - deductibleVat({ vatCents: rc, category: e.category }));
};

/** TVA belge due en autoliquidation (service étranger facturé sans TVA). */
export const reverseVat = (baseCents: number, rate: number | null | undefined) => Math.round((baseCents * (rate ?? 21)) / 100);

const EU = ["AT", "BG", "CY", "CZ", "DE", "DK", "EE", "EL", "ES", "FI", "FR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK", "XI"];
/** Fournisseur d'un autre pays de l'UE (d'après son n° de TVA) : une facture sans TVA est alors en autoliquidation. */
export const isEuForeignVat = (vat: string | null | undefined) => EU.includes(String(vat ?? "").replace(/[\s.]/g, "").toUpperCase().slice(0, 2));
