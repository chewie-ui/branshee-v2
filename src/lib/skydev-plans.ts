/**
 * Offre Skydev : un seul abonnement pour toutes les applications incluses, facturé par utilisateur avec un prix dégressif
 * (le 1er utilisateur 29 €, puis chaque personne ajoutée coûte un peu moins, jamais moins de 15 €), plus des options.
 * Prix TVA comprise ; ils doivent correspondre aux prix Stripe gradués (STRIPE_PRICE_SKYDEV_MONTHLY / _YEARLY,
 * voir deploy/stripe-prices.sh). En interne, l'abonnement Skydev donne les droits du forfait « pro_plus ».
 */
import type { Plan } from "@/lib/plans";

export type PaidPlan = Exclude<Plan, "free">;

/** Forfait interne donné par l'abonnement Skydev (toutes les fonctionnalités). */
export const SKYDEV_PLAN: PaidPlan = "pro_plus";
export const SKYDEV_NAME = "Skydev";

/** Prix mensuel TVAC du n-ième utilisateur (1er, 2e, 3e…). Le dernier palier vaut pour tous les suivants. */
export const USER_TIERS = [29, 25, 22, 20, 18, 16, 15] as const;
export const MIN_USER_PRICE = USER_TIERS[USER_TIERS.length - 1];
/** Paiement annuel : 10 mois payés, 2 offerts. */
export const YEARLY_MONTHS = 10;
export const MAX_USERS = 200;

export const userPrice = (n: number) => USER_TIERS[Math.min(Math.max(n, 1), USER_TIERS.length) - 1];

/** Détail du prix pour `users` utilisateurs : prix de chacun, total mensuel et annuel (TVAC, en euros). */
export function skydevPrice(users: number) {
  const n = Math.min(Math.max(Math.round(users) || 1, 1), MAX_USERS);
  const lines = Array.from({ length: n }, (_, i) => userPrice(i + 1));
  const monthly = lines.reduce((a, b) => a + b, 0);
  return { users: n, lines, monthly, yearly: monthly * YEARLY_MONTHS, perUser: monthly / n };
}

/** Paliers groupés pour l'affichage : « 1er : 29 € », « 2e : 25 € »… « 7e et suivants : 15 € ». */
export function tierLabels() {
  return USER_TIERS.map((price, i) => ({
    label: i === USER_TIERS.length - 1 ? `${i + 1}e et suivants` : i === 0 ? "1er utilisateur" : `${i + 1}e`,
    price,
  }));
}

export const SKYDEV_FEATURES = [
  "Toutes les applications : Rendez-vous, Clients, Factures, Caisse, Employés…",
  "Réservation en ligne et rendez-vous illimités",
  "Rappels automatiques, 30 messages WhatsApp par mois inclus",
  "Grades, accès et journal d'activité",
  "Nouvelles applications incluses dès leur sortie",
];

/** Options facturées sur le même abonnement. `tel_ia` est une application en option (table business_modules). */
export type SkydevAddonKey = "tel_ia" | "assistant_ia" | "domain";

export const SKYDEV_ADDONS: Record<SkydevAddonKey, { label: string; monthly: number; description: string }> = {
  tel_ia: { label: "Tél IA", monthly: 39, description: "Une IA répond à vos appels manqués et vous envoie le résumé. 100 minutes par mois incluses." },
  assistant_ia: { label: "Collaborateur IA", monthly: 15, description: "Un membre de l'équipe en plus, qui est une IA : il répond à vos questions, met vos notes dictées au propre et fait les tâches dans Skydev à votre place, avec votre validation. 0,10 € d'essai offert." },
  domain: { label: "Votre nom de domaine", monthly: 6, description: "Votre page sur votre-nom.skydev.be, activée tout de suite (et bientôt sur votre propre adresse, ex. votre-cabinet.be)." },
};

/** Clé de module (table `modules`) des options qui sont des applications. */
export const MODULE_ADDONS = ["tel_ia", "assistant_ia"] as const;
export type ModuleAddon = (typeof MODULE_ADDONS)[number];

/**
 * Conditions propres à un établissement, fixées par le super-admin :
 * - `offered` : utilisateurs offerts en plus du titulaire (qui paie 1 utilisateur) : non facturés ;
 *   avec un accès offert, c'est aussi le nombre de personnes qu'on peut ajouter à l'équipe.
 * - `first` / `extra` : prix TVAC par mois du 1er utilisateur facturé et de chaque utilisateur en plus
 *   (null = prix public dégressif). `extra` null = même prix que `first`.
 */
export type UserPricing = { offered: number; first: number | null; extra: number | null };
export const PUBLIC_PRICING: UserPricing = { offered: 0, first: null, extra: null };

/** Prix mensuel TVAC du n-ième utilisateur facturé selon les conditions de l'établissement. */
export function priceOfUser(n: number, p: UserPricing = PUBLIC_PRICING) {
  if (p.first == null) return userPrice(n);
  return n <= 1 ? p.first : (p.extra ?? p.first);
}

/** Utilisateurs facturés pour une équipe de `team` personnes (au moins 1). */
export const billedFor = (team: number, p: UserPricing = PUBLIC_PRICING) => Math.min(Math.max(Math.round(team) - Math.max(p.offered, 0), 1), MAX_USERS);

/** Prix de l'équipe : utilisateurs facturés, offerts, total mensuel et annuel, et coût de la prochaine personne ajoutée. */
export function teamQuote(team: number, p: UserPricing = PUBLIC_PRICING) {
  const n = Math.min(Math.max(Math.round(team) || 1, 1), MAX_USERS);
  const billed = billedFor(n, p);
  const lines = Array.from({ length: billed }, (_, i) => priceOfUser(i + 1, p));
  const monthly = Math.round(lines.reduce((a, b) => a + b, 0) * 100) / 100;
  const nextBilled = billedFor(n + 1, p);
  return { users: n, billed, offered: n - billed, lines, monthly, yearly: Math.round(monthly * YEARLY_MONTHS * 100) / 100, perUser: monthly / n, next: nextBilled > billed ? priceOfUser(nextBilled, p) : 0 };
}

/** Conditions à partir des colonnes de la base (centimes). */
export const pricingFrom = (row: { offeredUsers?: number | null; userPriceCents?: number | null; extraUserPriceCents?: number | null } | null | undefined): UserPricing => ({
  offered: row?.offeredUsers ?? 0,
  first: row?.userPriceCents != null ? row.userPriceCents / 100 : null,
  extra: row?.extraUserPriceCents != null ? row.extraUserPriceCents / 100 : null,
});
