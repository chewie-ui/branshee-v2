import "server-only";
import type Stripe from "stripe";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { businessModules, businessPlans, businesses, formQuestions, members, notificationSettings, promoCampaigns, promoCodes, promoRedemptions, services, subscriptions, users } from "@/db/schema";
import { LIMITS, PLANS, collaboratorLimit, type Plan } from "@/lib/plans";
import { stripe } from "@/server/payments";
import { isStaging } from "@/lib/staging";
import { fromStripe } from "@/lib/billing-details";
import { rememberPaidDetails } from "@/server/billing-details";
import { invoiceFooter } from "@/lib/legal";
import type { BrandId } from "@/lib/brand";
import { MODULE_ADDONS, SKYDEV_ADDONS, SKYDEV_PLAN, YEARLY_MONTHS, billedFor, pricingFrom, type ModuleAddon, type UserPricing } from "@/lib/skydev-plans";
import { sendEmail } from "@/server/email/mailer";
import { REFERRAL_MIN_PAYMENTS } from "@/lib/referral";
import { effectivePlan } from "@/server/plan";
import { emails } from "@/server/email/templates";

/**
 * Abonnements Branshee (le pro paie Branshee), portés par l'établissement.
 * Un abonnement Stripe = le forfait + options (URL personnalisée, sièges) en lignes du même abonnement.
 */
type Interval = "month" | "year";
const env = (k: string) => process.env[k] || null;

/** Variables d'environnement des prix de forfait Branshee (Pro, Pro+). */
const PLAN_KEYS: Record<Exclude<Plan, "free">, string> = { pro: "PRO", pro_plus: "PROPLUS" };
const planKey = (plan: Exclude<Plan, "free">, interval: Interval) => `STRIPE_PRICE_${PLAN_KEYS[plan]}_${interval === "year" ? "YEARLY" : "MONTHLY"}`;

/**
 * Skydev : un seul prix Stripe « gradué » par période (quantité = nombre d'utilisateurs, prix dégressif par palier).
 * Pas de prix annuel configuré : on facture le mensuel plutôt que de bloquer.
 */
const skydevKey = (interval: Interval) => `STRIPE_PRICE_SKYDEV_${interval === "year" ? "YEARLY" : "MONTHLY"}`;
export const skydevPriceFor = (interval: Interval) => env(skydevKey(interval)) ?? env(skydevKey("month"));
export const isSkydevPrice = (priceId: string | null | undefined) => !!priceId && (env(skydevKey("month")) === priceId || env(skydevKey("year")) === priceId);
/** Ligne d'abonnement Skydev par utilisateur : prix public, ou prix personnalisé créé pour un établissement. */
export const isSkydevItemPrice = (price: { id: string; metadata?: Record<string, string> | null } | null | undefined) => !!price && (isSkydevPrice(price.id) || price.metadata?.skydev_users === "1");

export function priceFor(plan: Exclude<Plan, "free">, interval: Interval, brand: BrandId = "branshee") {
  if (brand === "skydev") return skydevPriceFor(interval);
  // Pas de prix annuel configuré : on facture le mensuel plutôt que de bloquer (comme l'ancien).
  return env(planKey(plan, interval)) ?? env(planKey(plan, "month"));
}

/** Options en lignes d'abonnement : prix Branshee et prix Skydev reconnus tous les deux. */
const ADDON_KEYS = {
  customUrl: { branshee: "STRIPE_PRICE_CUSTOM_URL", skydev: "STRIPE_PRICE_SKYDEV_DOMAIN" },
  seat: { branshee: "STRIPE_PRICE_EXTRA_SEAT", skydev: "STRIPE_PRICE_EXTRA_SEAT" },
} as const;
export type AddonKey = keyof typeof ADDON_KEYS;
/** Prix à utiliser pour ajouter une option (celui de la marque, sinon celui de Branshee). */
export const addonPriceFor = (addon: AddonKey, brand: BrandId = "branshee") => env(ADDON_KEYS[addon][brand]) ?? env(ADDON_KEYS[addon].branshee);
export const isAddonPrice = (addon: AddonKey, priceId: string) => Object.values(ADDON_KEYS[addon]).some((k) => env(k) === priceId);
/** Compatibilité : prix Branshee des options. */
export const addonPrice = { customUrl: () => addonPriceFor("customUrl"), seat: () => addonPriceFor("seat") };

/** Apps en option (Tél IA…) : un prix Stripe par module, STRIPE_PRICE_MODULE_<CLÉ>. */
export const modulePrice = (key: ModuleAddon) => env(`STRIPE_PRICE_MODULE_${key.toUpperCase()}`);
export const moduleFromPrice = (priceId: string): ModuleAddon | null => MODULE_ADDONS.find((k) => modulePrice(k) === priceId) ?? null;

export function planFromPrice(priceId: string | undefined | null): { plan: Exclude<Plan, "free">; interval: Interval; brand: BrandId } | null {
  if (!priceId) return null;
  for (const interval of ["month", "year"] as const) if (env(skydevKey(interval)) === priceId) return { plan: SKYDEV_PLAN, interval, brand: "skydev" };
  for (const plan of ["pro", "pro_plus"] as const)
    for (const interval of ["month", "year"] as const) if (env(planKey(plan, interval)) === priceId) return { plan, interval, brand: "branshee" };
  return null;
}

/** Ligne de forfait reconnue par son prix : prix de la config, ou prix « tarif garanti » (métadonnées Stripe). */
export function planFromStripePrice(price: { id: string; metadata?: Record<string, string> | null } | null | undefined): { plan: Exclude<Plan, "free">; interval: Interval } | null {
  if (!price) return null;
  const known = planFromPrice(price.id);
  if (known) return known;
  const p = price.metadata?.branshee_plan;
  return p === "pro" || p === "pro_plus" ? { plan: p, interval: price.metadata?.branshee_interval === "year" ? "year" : "month" } : null;
}

/**
 * Prix Stripe du tarif garanti à vie (Pro mensuel, TVAC) : retrouvé par sa clé, sinon créé une fois
 * sur le même produit que le Pro normal. Exemple : 19 € promis aux premières clientes.
 */
export async function lockedProPrice(cents: number): Promise<string | null> {
  const s = stripe();
  const base = priceFor("pro", "month");
  if (!s || !base) return null;
  const lookup = `branshee_ttc_pro_monthly_locked_${cents}`;
  const found = (await s.prices.list({ lookup_keys: [lookup], limit: 1 })).data[0];
  if (found) return found.id;
  const ref = await s.prices.retrieve(base);
  const product = typeof ref.product === "string" ? ref.product : ref.product.id;
  const created = await s.prices.create({ currency: "eur", unit_amount: cents, recurring: { interval: "month" }, tax_behavior: "inclusive", lookup_key: lookup, product, nickname: `Pro — tarif garanti ${(cents / 100).toFixed(2).replace(".", ",")} €`, metadata: { branshee_plan: "pro", branshee_interval: "month", locked: "1" } });
  return created.id;
}

/**
 * Prix Stripe personnalisé par utilisateur (TVAC, centimes) pour un établissement : 1er utilisateur à `first`,
 * chacun en plus à `extra` (paliers gradués). Retrouvé par sa clé, sinon créé une fois sur le produit Skydev.
 * Annuel = 10 mois payés, comme le prix public.
 */
export async function skydevCustomPrice(first: number, extra: number | null, interval: Interval): Promise<string | null> {
  const s = stripe();
  const base = skydevPriceFor("month");
  if (!s || !base) return null;
  const k = interval === "year" ? YEARLY_MONTHS : 1;
  const a = first * k, b = (extra ?? first) * k;
  const lookup = `skydev_ttc_users_${interval}_${a}_${b}`;
  const found = (await s.prices.list({ lookup_keys: [lookup], limit: 1 })).data[0];
  if (found) return found.id;
  const ref = await s.prices.retrieve(base);
  const product = typeof ref.product === "string" ? ref.product : ref.product.id;
  const label = `${(first / 100).toFixed(2).replace(".", ",")} €${b !== a ? ` puis ${((extra ?? first) / 100).toFixed(2).replace(".", ",")} €` : ""} par utilisateur`;
  const metadata = { branshee_plan: SKYDEV_PLAN, branshee_interval: interval, skydev_users: "1", custom: "1" };
  const created =
    a === b
      ? await s.prices.create({ currency: "eur", unit_amount: a, recurring: { interval, usage_type: "licensed" }, tax_behavior: "inclusive", lookup_key: lookup, product, nickname: `Skydev — ${label}`, metadata })
      : await s.prices.create({ currency: "eur", billing_scheme: "tiered", tiers_mode: "graduated", tiers: [{ up_to: 1, unit_amount: a }, { up_to: "inf", unit_amount: b }], recurring: { interval, usage_type: "licensed" }, tax_behavior: "inclusive", lookup_key: lookup, product, nickname: `Skydev — ${label}`, metadata });
  return created.id;
}

/** Intitulé légal de la ligne de facture (nature du service, pas seulement « Skydev »). */
export const SKYDEV_PRODUCT_NAME = "Abonnement au logiciel Skydev (SaaS) – toutes les applications, prix par utilisateur";
let productNamed = false;
/** Renomme une fois le produit Stripe de l'abonnement Skydev : son nom est l'intitulé de la ligne sur chaque facture. */
export async function ensureSkydevProductName() {
  const s = stripe();
  const base = skydevPriceFor("month");
  if (productNamed || !s || !base) return;
  const ref = await s.prices.retrieve(base, { expand: ["product"] }).catch(() => null);
  const product = ref && typeof ref.product !== "string" && !("deleted" in ref.product && ref.product.deleted) ? (ref.product as Stripe.Product) : null;
  if (product && product.name !== SKYDEV_PRODUCT_NAME) {
    await s.products.update(product.id, { name: SKYDEV_PRODUCT_NAME, description: "Logiciel en ligne Skydev pour indépendants : rendez-vous, site, boutique, facturation et autres applications. Abonnement mensuel ou annuel, facturé par utilisateur de l'équipe." }).catch((e) => console.error("[billing] nom du produit :", e));
  }
  productNamed = true;
}

/** Conditions de l'établissement (utilisateurs offerts, prix par utilisateur). */
export async function businessPricing(businessId: string): Promise<UserPricing> {
  const [row] = await db.select({ offeredUsers: businessPlans.offeredUsers, userPriceCents: businessPlans.userPriceCents, extraUserPriceCents: businessPlans.extraUserPriceCents }).from(businessPlans).where(eq(businessPlans.businessId, businessId));
  return pricingFrom(row);
}

/** Prix Stripe de l'abonnement Skydev pour cet établissement : personnalisé s'il en a un, sinon le prix public. */
export async function skydevPriceForBusiness(businessId: string, interval: Interval) {
  const p = await businessPricing(businessId);
  return p.first != null ? skydevCustomPrice(Math.round(p.first * 100), p.extra != null ? Math.round(p.extra * 100) : null, interval) : skydevPriceFor(interval);
}

/** Quantité facturée : équipe moins les utilisateurs offerts, au moins 1. */
export async function billableUsers(businessId: string) {
  return billedFor(await countBilledUsers(businessId), await businessPricing(businessId));
}

export const billingEnabled = (brand: BrandId = "branshee") => !!stripe() && !!priceFor("pro", "month", brand);

/** Version de test sans clés Stripe : le paiement est simulé (jamais sur le vrai site). */
export const testPayments = () => isStaging() && !stripe();

/** Utilisateurs facturés sur Skydev : propriétaire et membres actifs ou invités (pas les demandes en attente). */
export async function countBilledUsers(businessId: string) {
  const [row] = await db.execute<{ n: number }>(sql`select count(*)::int as n from members where business_id = ${businessId} and is_active and status in ('active', 'invited')`);
  return Math.max(1, Number(row?.n ?? 1));
}

/**
 * Skydev : après un changement d'équipe, la quantité de l'abonnement suit le nombre d'utilisateurs
 * (ajout ou retrait au prorata). Ne fait rien pour un abonnement Branshee ou sans abonnement Skydev.
 */
export async function syncSkydevUsers(businessId: string) {
  const s = stripe();
  if (!s) return;
  await ensureSkydevProductName();
  const [row] = await db.select({ sub: businessPlans.stripeSubscriptionId, billed: businessPlans.billedUsers }).from(businessPlans).where(eq(businessPlans.businessId, businessId));
  if (!row?.sub || row.billed == null) return;
  const sub = await s.subscriptions.retrieve(row.sub).catch(() => null);
  if (!sub || !["active", "trialing", "past_due"].includes(sub.status)) return;
  const item = sub.items.data.find((i) => isSkydevItemPrice(i.price));
  if (!item) return;
  const users = await billableUsers(businessId);
  if (item.quantity === users) return;
  await s.subscriptionItems.update(item.id, { quantity: users, proration_behavior: "create_prorations" });
  await syncSubscription(await s.subscriptions.retrieve(sub.id));
}

/** Adresse de retour après Stripe (paiement, portail) : celle de la marque où le client se trouve. */
export function brandOrigin(brand: BrandId) {
  const raw = brand === "skydev" ? (process.env.SKYDEV_APP_URL ?? "https://client.skydev.be") : (process.env.APP_URL ?? "https://branshee.com");
  return raw.replace(/\/$/, "");
}

export async function getOrCreateCustomer(user: { id: string; email: string; fullName: string }) {
  const s = stripe()!;
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.id));
  if (row?.stripeCustomerId) {
    const c = await s.customers.retrieve(row.stripeCustomerId).catch(() => null);
    if (c && !("deleted" in c && c.deleted)) {
      if (c.invoice_settings?.footer !== invoiceFooter) await s.customers.update(row.stripeCustomerId, { invoice_settings: { footer: invoiceFooter } }).catch(() => {});
      return row.stripeCustomerId;
    }
  }
  // Pied de facture légal (identité, adresse, BCE, TVA) sur toutes les factures de ce client.
  const c = await s.customers.create({ email: user.email, name: user.fullName, preferred_locales: ["fr"], metadata: { userId: user.id }, invoice_settings: { footer: invoiceFooter } });
  await db.insert(subscriptions).values({ userId: user.id, stripeCustomerId: c.id }).onConflictDoUpdate({ target: subscriptions.userId, set: { stripeCustomerId: c.id } });
  return c.id;
}

const STATUS: Record<string, "active" | "trialing" | "past_due" | "cancelled" | "expired"> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  unpaid: "past_due",
  canceled: "cancelled",
  incomplete: "expired",
  incomplete_expired: "expired",
  paused: "expired",
};

/** Recopie l'état d'un abonnement Stripe sur l'établissement (appelé au retour du paiement et par le webhook). */
/**
 * Compte Stripe partagé avec Branshee : sur le serveur Skydev, nos métadonnées portent leurs propres noms
 * (skyBusinessId, skyUserId…). Branshee ne les reconnaît pas et ignore proprement les paiements Skydev ;
 * Skydev lit les deux (les abonnements Branshee migrés gardent « businessId »).
 */
const onSkydev = () => process.env.FORCE_BRAND === "skydev";
export const META = { business: () => (onSkydev() ? "skyBusinessId" : "businessId"), user: () => (onSkydev() ? "skyUserId" : "userId"), smsType: () => (onSkydev() ? "sky_sms_topup" : "sms_topup") };
type Meta = Record<string, string> | null | undefined;
export const metaBusiness = (m: Meta) => m?.skyBusinessId || m?.businessId || null;
export const metaUser = (m: Meta) => m?.skyUserId || m?.userId || undefined;
export const isSmsTopup = (m: Meta) => m?.type === "sms_topup" || m?.type === "sky_sms_topup";

export async function syncSubscription(sub: Stripe.Subscription) {
  let businessId = metaBusiness(sub.metadata);
  // Événement d'un autre serveur (même compte Stripe) : entreprise inconnue ici, on l'ignore sans erreur.
  if (businessId) {
    const [known] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, businessId));
    if (!known) businessId = null;
  }
  if (!businessId) {
    const [row] = await db.select({ id: businessPlans.businessId }).from(businessPlans).where(eq(businessPlans.stripeSubscriptionId, sub.id));
    businessId = row?.id ?? null;
  }
  if (!businessId) return null;
  let base: { plan: Exclude<Plan, "free">; interval: Interval } | null = null;
  const moduleItems = new Map<ModuleAddon, string>();
  let seats = 0;
  let customUrl = false;
  let billedUsers: number | null = null;
  let periodEnd: number | null = null;
  for (const item of sub.items.data) {
    const id = item.price.id;
    const found = planFromStripePrice(item.price);
    if (found) base = found;
    if (isSkydevItemPrice(item.price)) billedUsers = item.quantity ?? 1;
    if (isAddonPrice("seat", id)) seats = item.quantity ?? 0;
    if (isAddonPrice("customUrl", id)) customUrl = true;
    const mod = moduleFromPrice(id);
    if (mod) moduleItems.set(mod, item.id);
    const end = (item as unknown as { current_period_end?: number }).current_period_end;
    if (end) periodEnd = Math.max(periodEnd ?? 0, end);
  }
  periodEnd ??= (sub as unknown as { current_period_end?: number }).current_period_end ?? null;
  const status = STATUS[sub.status] ?? "expired";
  const ended = status === "cancelled" || status === "expired";
  const values = {
    plan: (ended ? "free" : (base?.plan ?? "pro")) as Plan,
    interval: base?.interval ?? null,
    status,
    stripeSubscriptionId: ended ? null : sub.id,
    periodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
    extraSeats: ended ? 0 : seats,
    customUrlAddon: ended ? false : customUrl,
    billedUsers: ended ? null : billedUsers,
    // L'essai gratuit s'arrête dès qu'un abonnement existe (ses jours restants sont repris par Stripe).
    isTrial: false,
    ...(ended ? { grantedUntil: null } : {}),
  };
  const [before] = await db.select({ plan: businessPlans.plan }).from(businessPlans).where(eq(businessPlans.businessId, businessId));
  await db.insert(businessPlans).values({ businessId, ...values }).onConflictDoUpdate({ target: businessPlans.businessId, set: values });
  if (!ended) await countReferral(metaUser(sub.metadata), sub.id).catch(() => {});
  await syncModules(businessId, ended ? new Map() : moduleItems);
  // Passage du gratuit au payant : les rappels SMS (quota inclus dans le forfait) s'allument d'office.
  // Le pro peut toujours les couper dans Réglages › SMS et WhatsApp.
  if (!ended && rank(values.plan) > 0 && (!before || rank(before.plan) === 0)) {
    await db.insert(notificationSettings).values({ businessId, smsReminders: true }).onConflictDoUpdate({ target: notificationSettings.businessId, set: { smsReminders: true } });
  }
  // Forfait inférieur : on désactive ce qui dépasse (jamais de suppression).
  if (before && rank(values.plan) < rank(before.plan)) await enforceLimits(businessId, values.plan, values.extraSeats);
  return { businessId, ...values };
}

/**
 * Apps en option : une ligne business_modules par module payé sur l'abonnement, retirée quand la ligne
 * Stripe disparaît. Une nouvelle activation prévient l'équipe (le Tél IA se configure avec le client).
 */
async function syncModules(businessId: string, items: Map<ModuleAddon, string>) {
  const rows = await db.select({ key: businessModules.moduleKey }).from(businessModules).where(and(eq(businessModules.businessId, businessId), inArray(businessModules.moduleKey, [...MODULE_ADDONS])));
  const had = new Set(rows.map((r) => r.key));
  const gone = [...had].filter((k) => !items.has(k as ModuleAddon));
  if (gone.length) await db.delete(businessModules).where(and(eq(businessModules.businessId, businessId), inArray(businessModules.moduleKey, gone)));
  for (const [key, itemId] of items) {
    await db.insert(businessModules).values({ businessId, moduleKey: key, stripeSubscriptionItemId: itemId }).onConflictDoUpdate({ target: [businessModules.businessId, businessModules.moduleKey], set: { stripeSubscriptionItemId: itemId } });
    if (!had.has(key) && key !== "assistant_ia") await notifyModuleActivated(businessId, key).catch((e) => console.error("[billing] alerte module :", e));
  }
}

/**
 * Facture payée par un client assujetti à la TVA (n° sur la facture) : elle doit aussi partir par Peppol.
 * Alerte à l'équipe Skydev avec tout ce qu'il faut pour la refaire dans l'outil Peppol.
 */
export async function notifyPeppolInvoice(inv: Stripe.Invoice) {
  if (!inv.customer_tax_ids?.length || inv.metadata?.peppol_alerted) return;
  const s = stripe();
  if (!s || !inv.id) return;
  // L'événement renvoyé par Stripe (nouvel essai après une erreur) contient l'ancienne facture : relire la marque à jour.
  const fresh = await s.invoices.retrieve(inv.id).catch(() => null);
  if (fresh?.metadata?.peppol_alerted) return;
  const to = process.env.SKYDEV_CONTACT_EMAIL || "info@skydev.be";
  const eurs = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
  const ht = inv.total_excluding_tax ?? inv.total;
  const line = inv.lines?.data?.[0];
  const period = line?.period ? `${new Date(line.period.start * 1000).toLocaleDateString("fr-BE")} → ${new Date(line.period.end * 1000).toLocaleDateString("fr-BE")}` : "—";
  const a = inv.customer_address;
  const base = (process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "");
  await sendEmail({
    to,
    ...emails.skydevTeamAlert({
      subject: `Facture ${inv.number ?? ""} à envoyer par Peppol : ${inv.customer_name ?? inv.customer_email ?? ""}`,
      title: "Facture à envoyer par Peppol",
      intro: `Ce client a un numéro de TVA : refaites cette facture dans votre outil Peppol avec les mêmes montants, puis marquez-la « envoyée » dans Admin › Factures : ${base}/admin/factures?statut=peppol`,
      details: [
        { label: "Facture Stripe", value: inv.number ?? inv.id },
        { label: "Client", value: inv.customer_name ?? "—" },
        { label: "N° de TVA", value: inv.customer_tax_ids.map((t) => t.value).join(", ") },
        { label: "Adresse", value: a ? [a.line1, [a.postal_code, a.city].filter(Boolean).join(" "), a.country].filter(Boolean).join(", ") : "—" },
        { label: "Objet", value: (line?.description ?? "").replace(/ \(at [^)]*\)$/, "") || "—" },
        { label: "Période", value: period },
        { label: "HTVA", value: eurs(ht) },
        { label: "TVA 21 %", value: eurs(inv.total - ht) },
        { label: "TVAC", value: eurs(inv.total) },
      ],
      note: "Alerte interne automatique : le client n'a pas reçu ce message.",
    }),
    template: "peppol_invoice",
  });
  // Une seule alerte par facture, même si Stripe renvoie l'événement.
  await s.invoices.update(inv.id, { metadata: { ...(inv.metadata ?? {}), peppol_alerted: "1" } }).catch(() => {});
}

async function notifyModuleActivated(businessId: string, key: ModuleAddon) {
  const [b] = await db.select({ name: businesses.name, email: users.email, owner: users.fullName }).from(businesses).innerJoin(users, eq(users.id, businesses.ownerId)).where(eq(businesses.id, businessId));
  if (!b) return;
  const to = process.env.SKYDEV_CONTACT_EMAIL || "info@skydev.be";
  const label = SKYDEV_ADDONS[key].label;
  await sendEmail({
    to,
    ...emails.skydevTeamAlert({
      subject: `${label} activé : ${b.name}`,
      title: `${label} à configurer`,
      intro: `${b.name} vient d'ajouter l'option ${label} à son abonnement. Contactez le client pour la configurer.`,
      details: [{ label: "Établissement", value: b.name }, { label: "Titulaire", value: b.owner }, { label: "Email", value: b.email }],
    }),
    template: "module_activated",
    businessId,
    replyTo: b.email,
  });
}

const rank = (p: Plan) => ({ free: 0, pro: 1, pro_plus: 2 })[p];

/**
 * Parrainage : un filleul compte pour son parrain après son 2e paiement réel (plus de remboursement
 * opportuniste après le 1er), une seule fois. Appelé à chaque mise à jour de l'abonnement (renouvellements compris).
 */
export async function countReferral(userId: string | undefined, subscriptionId: string) {
  if (!userId) return;
  const [u] = await db.select({ ref: users.referredById, paid: users.referralPaidAt }).from(users).where(eq(users.id, userId));
  if (!u?.ref || u.paid) return;
  const s = stripe();
  if (!s) return;
  const list = await s.invoices.list({ subscription: subscriptionId, status: "paid", limit: 10 });
  const paid = list.data.filter((i) => i.amount_paid > 0 && !(i as unknown as { post_payment_credit_notes_amount?: number }).post_payment_credit_notes_amount).length;
  if (paid < REFERRAL_MIN_PAYMENTS) return;
  const done = await db.update(users).set({ referralPaidAt: new Date() }).where(and(eq(users.id, userId), isNull(users.referralPaidAt), sql`${users.referredById} is not null`)).returning({ id: users.id, name: users.fullName });
  if (!done.length) return;
  // Le parrain est prévenu : il voit qu'inviter rapporte vraiment.
  const [parrain] = await db.select({ email: users.email, name: users.fullName }).from(users).where(eq(users.id, u.ref));
  if (parrain) {
    const base = (process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "");
    await sendEmail({ to: parrain.email, ...emails.referralEarned({ firstName: parrain.name.split(" ")[0] ?? "", friend: done[0]!.name, url: `${base}/app/parrainage`, brand: onSkydev() ? "Skydev" : "Branshee" }), template: "referral_earned" }).catch(() => false);
  }
}

/**
 * Passage à un forfait inférieur : prestations au-delà de la limite masquées, collaborateurs en trop
 * rendus non réservables, questions du formulaire en trop retirées (comme l'ancien Branshee).
 */
export async function enforceLimits(businessId: string, plan: Plan, extraSeats: number) {
  const maxServices = LIMITS.services[plan];
  if (Number.isFinite(maxServices)) {
    const active = await db.select({ id: services.id }).from(services).where(and(eq(services.businessId, businessId), eq(services.isActive, true))).orderBy(asc(services.position), asc(services.createdAt));
    const extra = active.slice(maxServices).map((s) => s.id);
    if (extra.length) await db.update(services).set({ isActive: false }).where(inArray(services.id, extra));
  }
  const maxCollab = collaboratorLimit(plan, extraSeats);
  const collab = await db.select({ id: members.id }).from(members).where(and(eq(members.businessId, businessId), eq(members.isOwner, false), eq(members.isBookable, true))).orderBy(asc(members.joinedAt), asc(members.createdAt));
  const tooMany = collab.slice(maxCollab).map((m) => m.id);
  if (tooMany.length) await db.update(members).set({ isBookable: false }).where(inArray(members.id, tooMany));
  const maxQ = LIMITS.formQuestions[plan];
  const qs = await db.select({ id: formQuestions.id }).from(formQuestions).where(eq(formQuestions.businessId, businessId)).orderBy(asc(formQuestions.position));
  const dropQ = qs.slice(maxQ).map((q) => q.id);
  if (dropQ.length) await db.delete(formQuestions).where(inArray(formQuestions.id, dropQ));
}

/** Code promo valable pour ce compte et ce forfait ? */
export async function findPromo(code: string, userId: string, plan: Exclude<Plan, "free">, interval: Interval) {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  const [p] = await db.select().from(promoCodes).where(and(sql`upper(${promoCodes.code}) = ${clean}`, eq(promoCodes.isActive, true)));
  if (!p) return null;
  if (p.expiresAt && p.expiresAt < new Date()) return null;
  if (p.maxUses != null && p.usedCount >= p.maxUses) return null;
  if (p.appliesTo && p.appliesTo !== `${plan}:${interval}` && p.appliesTo !== plan) return null;
  const [used] = await db.select().from(promoRedemptions).where(and(eq(promoRedemptions.promoCodeId, p.id), eq(promoRedemptions.userId, userId)));
  return used ? null : p;
}

export function describePromo(p: typeof promoCodes.$inferSelect) {
  if (p.discountType === "trial") return `${p.trialDays} jours d'essai gratuit`;
  if (p.discountType === "percent") return `-${p.discountValue} % sur la première période`;
  return `-${(p.discountValue / 100).toFixed(2).replace(".", ",")} € sur la première facture`;
}

/** Campagne en cours (compte à rebours) : première période à prix cassé, une seule fois par compte. */
export async function activeCampaign() {
  const [c] = await db.select().from(promoCampaigns).where(and(eq(promoCampaigns.isActive, true), sql`(${promoCampaigns.endsAt} is null or ${promoCampaigns.endsAt} > now())`)).limit(1);
  return c ?? null;
}

export async function hadSubscriptionBefore(userId: string) {
  const [row] = await db.select({ id: subscriptions.stripeSubscriptionId }).from(subscriptions).where(eq(subscriptions.userId, userId));
  const [biz] = await db.execute<{ n: number }>(sql`select count(*)::int as n from business_plans bp join businesses b on b.id = bp.business_id where b.owner_id = ${userId} and bp.interval is not null`);
  return !!row?.id || Number(biz?.n ?? 0) > 0;
}

export const monthlyPriceCents = (plan: Exclude<Plan, "free">) => Math.round(PLANS[plan].monthly * 100);

/** Paiement d'abonnement confirmé (retour de Stripe ou webhook) : forfait activé, code promo consommé. */
export async function completeCheckout(session: Stripe.Checkout.Session) {
  if (session.mode !== "subscription" || !["paid", "no_payment_required"].includes(session.payment_status) || !session.subscription) return null;
  const s = stripe()!;
  const sub = typeof session.subscription === "string" ? await s.subscriptions.retrieve(session.subscription) : session.subscription;
  if (!metaBusiness(sub.metadata) && metaBusiness(session.metadata)) await s.subscriptions.update(sub.id, { metadata: { ...sub.metadata, [META.business()]: metaBusiness(session.metadata)!, [META.user()]: metaUser(session.metadata) ?? "" } });
  const synced = await syncSubscription({ ...sub, metadata: { ...sub.metadata, ...(session.metadata ?? {}) } } as Stripe.Subscription);
  // Ce que le client vient d'indiquer (nom, adresse, n° de TVA) sert aussi à ses propres factures. Ne bloque jamais l'activation.
  const biz = synced ? metaBusiness(session.metadata) : null;
  if (biz) await rememberPaidDetails(biz, fromStripe(session.customer_details)).catch((e) => console.error("[billing] coordonnées :", e instanceof Error ? e.message : e));
  const promoId = session.metadata?.promoCodeId;
  const userId = metaUser(session.metadata);
  if (synced && promoId && userId) {
    const inserted = await db.insert(promoRedemptions).values({ promoCodeId: promoId, userId }).onConflictDoNothing().returning({ id: promoRedemptions.promoCodeId });
    if (inserted.length) await db.update(promoCodes).set({ usedCount: sql`${promoCodes.usedCount} + 1` }).where(eq(promoCodes.id, promoId));
  }
  return synced;
}

/** Abonnement payé directement avec une carte enregistrée (sans page Stripe) : activé, code promo consommé. */
export async function completeDirectSubscription(sub: Stripe.Subscription, metadata: Record<string, string>) {
  const synced = await syncSubscription(sub);
  const promoId = metadata.promoCodeId;
  const userId = metaUser(metadata);
  if (synced && promoId && userId) {
    const inserted = await db.insert(promoRedemptions).values({ promoCodeId: promoId, userId }).onConflictDoNothing().returning({ id: promoRedemptions.promoCodeId });
    if (inserted.length) await db.update(promoCodes).set({ usedCount: sql`${promoCodes.usedCount} + 1` }).where(eq(promoCodes.id, promoId));
  }
  return synced;
}

let vatRateId: string | null = null;
/** Taux de TVA Stripe (21 %, Belgique, compris dans le prix) appliqué aux factures Branshee ; créé une fois, puis réutilisé. */
export async function vatRate(): Promise<string> {
  if (vatRateId) return vatRateId;
  const s = stripe()!;
  for await (const r of s.taxRates.list({ active: true, limit: 100 })) {
    if (r.metadata?.branshee === "vat21-incl") return (vatRateId = r.id);
  }
  const r = await s.taxRates.create({ display_name: "TVA", description: "TVA belge 21 %", percentage: 21, inclusive: true, country: "BE", jurisdiction: "BE", tax_type: "vat", metadata: { branshee: "vat21-incl" } });
  return (vatRateId = r.id);
}

/**
 * Tâche quotidienne : filleuls pas encore validés dont l'entreprise a un abonnement en cours
 * (au cas où un événement Stripe aurait été manqué). Borné, idempotent.
 */
export async function reconcileReferrals() {
  const rows = await db
    .select({ userId: users.id, sub: businessPlans.stripeSubscriptionId })
    .from(users)
    .innerJoin(members, and(eq(members.userId, users.id), eq(members.isOwner, true)))
    .innerJoin(businessPlans, eq(businessPlans.businessId, members.businessId))
    .where(and(sql`${users.referredById} is not null`, isNull(users.referralPaidAt), sql`${businessPlans.stripeSubscriptionId} is not null`))
    .limit(300);
  let n = 0;
  for (const r of rows) {
    await countReferral(r.userId, r.sub!).catch(() => {});
    n++;
  }
  return n;
}

/**
 * Coupe la facturation d'une entreprise à la fin de la période déjà payée.
 * Utilisé quand le propriétaire supprime son entreprise : il ne devrait pas avoir à résilier d'abord.
 * On ne rembourse pas et on ne coupe pas au milieu d'un mois payé — l'accès va jusqu'à l'échéance, puis s'arrête.
 * Renvoie `true` si quelque chose a été résilié maintenant, `false` s'il n'y avait rien ou que c'était déjà fait.
 */
export async function stopBillingAtPeriodEnd(businessId: string): Promise<boolean> {
  const s = stripe();
  if (!s) return false;
  const p = await effectivePlan(businessId);
  if (!p.stripeSubscriptionId || (p.source !== "stripe" && p.source !== "account")) return false;
  const sub = await s.subscriptions.retrieve(p.stripeSubscriptionId).catch(() => null);
  if (!sub || !["active", "trialing", "past_due"].includes(sub.status)) return false;
  if (sub.cancel_at_period_end) return false;
  const updated = await s.subscriptions.update(sub.id, { cancel_at_period_end: true, cancellation_details: { comment: "Entreprise supprimée par son propriétaire" } });
  await syncSubscription(updated);
  return true;
}
