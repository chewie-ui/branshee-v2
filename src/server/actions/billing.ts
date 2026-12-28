"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, isNotNull } from "drizzle-orm";
import type Stripe from "stripe";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { referralStatus } from "@/server/referral-status";
import { REFERRAL_MONTH_CENTS } from "@/lib/referral";
import { activityLogs, businessPlans, referralCredits, users } from "@/db/schema";
import { META, activeCampaign, addonPriceFor, billingEnabled, brandOrigin, billableUsers, businessPricing, describePromo, skydevPriceForBusiness, findPromo, getOrCreateCustomer, hadSubscriptionBefore, isAddonPrice, lockedProPrice, modulePrice, monthlyPriceCents, planFromPrice, planFromStripePrice, priceFor, syncSubscription, vatRate, completeDirectSubscription, ensureSkydevProductName, testPayments } from "@/server/billing";
import { paidDetails } from "@/lib/billing-details";
import { rememberPaidDetails } from "@/server/billing-details";
import { vatNumberOk } from "@/lib/expense-check";
import { businessBrand } from "@/server/brand";
import { MODULE_ADDONS, SKYDEV_ADDONS, SKYDEV_NAME, SKYDEV_PLAN, teamQuote, type ModuleAddon } from "@/lib/skydev-plans";
import { requireContext, type AppContext } from "@/server/context";
import { stripe } from "@/server/payments";
import { effectivePlan } from "@/server/plan";
import { isStartedSubscription, oneClickIdempotencyKey } from "@/lib/billing-oneclick";

type Result = { ok: true; message?: string; url?: string } | { ok: false; error: string };
const log = (ctx: AppContext, action: string, description: string) => db.insert(activityLogs).values({ businessId: ctx.business.id, userId: ctx.user.id, actorName: ctx.user.name, action, description });

const planSchema = z.object({ plan: z.enum(["pro", "pro_plus"]), interval: z.enum(["month", "year"]), promo: z.string().max(40).optional() });

async function liveSubscription(ctx: AppContext) {
  const p = await effectivePlan(ctx.business.id);
  if (p.source !== "stripe" && p.source !== "account") return null;
  if (!p.stripeSubscriptionId) return null;
  const sub = await stripe()!.subscriptions.retrieve(p.stripeSubscriptionId).catch(() => null);
  return sub && ["active", "trialing", "past_due"].includes(sub.status) ? sub : null;
}

export async function checkPromo(input: { code: string; plan: string; interval: string }): Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  const v = planSchema.safeParse({ plan: input.plan, interval: input.interval });
  if (!v.success) return { ok: false, error: "Forfait invalide." };
  const promo = await findPromo(input.code, ctx.user.id, v.data.plan, v.data.interval);
  return promo ? { ok: true, label: describePromo(promo) } : { ok: false, error: "Code invalide, expiré ou déjà utilisé." };
}

/**
 * Choisir un forfait : abonnement existant → changement au prorata ; sinon page de paiement Stripe.
 * Code promo (essai, % ou montant), campagne de lancement ou offre par défaut appliqués une seule fois.
 */
export async function choosePlan(input: { plan: string; interval: string; promo?: string; savedCard?: string }): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Forfait invalide." };
  // Prix selon la marque de l'établissement (fixée à sa création), jamais selon l'adresse visitée.
  const brand = businessBrand(ctx.business);
  if (brand === "skydev" && testPayments()) return { ok: true, url: `/app/reglages/abonnement/paiement-test?periode=${parsed.data.interval}` };
  if (!billingEnabled(brand)) return { ok: false, error: "Le paiement des abonnements n'est pas encore configuré sur ce serveur." };
  // Skydev : un seul abonnement (toutes les applications), facturé au nombre d'utilisateurs de l'équipe.
  const plan = brand === "skydev" ? SKYDEV_PLAN : parsed.data.plan;
  // Skydev : équipe moins les utilisateurs offerts par l'équipe Skydev (au moins 1).
  const users = brand === "skydev" ? await billableUsers(ctx.business.id) : 1;
  // Tarif garanti à vie (Pro, Branshee) : toujours le prix mensuel bloqué, jamais le prix public.
  const [lock] = await db.select({ cents: businessPlans.lockedPriceCents }).from(businessPlans).where(eq(businessPlans.businessId, ctx.business.id));
  const locked = brand === "branshee" && plan === "pro" && lock?.cents ? lock.cents : null;
  const interval = locked ? "month" : parsed.data.interval;
  // Skydev : prix par utilisateur personnalisé (fixé par le super-admin) s'il y en a un, sinon le prix public dégressif.
  const price = locked ? await lockedProPrice(locked) : brand === "skydev" ? await skydevPriceForBusiness(ctx.business.id, interval) : priceFor(plan, interval, brand);
  if (!price) return { ok: false, error: "Le paiement des abonnements n'est pas encore configuré sur ce serveur." };
  const planName = brand === "skydev" ? SKYDEV_NAME : plan === "pro" ? "Pro" : "Pro+";
  const s = stripe()!;
  if (brand === "skydev") await ensureSkydevProductName();

  const live = await liveSubscription(ctx);
  if (live) {
    // Ligne du forfait (Branshee, Skydev ou tarif garanti) ; les options et applications en option restent telles quelles.
    const baseItem = live.items.data.find((i) => planFromStripePrice(i.price));
    if (!baseItem) return { ok: false, error: "Abonnement introuvable : contactez le support." };
    // Jamais de passage d'une famille de prix à l'autre (Branshee ↔ Skydev) sur un abonnement en cours.
    const family = planFromPrice(baseItem.price.id)?.brand ?? (baseItem.price.metadata?.skydev_users === "1" ? "skydev" : baseItem.price.metadata?.branshee_plan ? "branshee" : null);
    if (family && family !== brand) return { ok: false, error: "Cet abonnement ne peut pas être changé ici : contactez le support." };
    const updated = await s.subscriptions.update(live.id, { items: [{ id: baseItem.id, price, quantity: users }], default_tax_rates: [await vatRate()], proration_behavior: "create_prorations", cancel_at_period_end: false, metadata: { ...live.metadata, [META.business()]: ctx.business.id, [META.user()]: ctx.user.id, plan, brand } });
    await syncSubscription(updated);
    await log(ctx, "billing.change", `Forfait changé : ${planName} (${interval === "year" ? "annuel" : "mensuel"})`);
    revalidatePath("/app", "layout");
    return { ok: true, message: `${brand === "skydev" ? `Abonnement ${planName} mis à jour (${interval === "year" ? "annuel" : "mensuel"})` : "Forfait mis à jour"}. La différence est calculée au prorata.` };
  }

  const customer = await getOrCreateCustomer({ id: ctx.user.id, email: ctx.user.email, fullName: ctx.user.name });
  const metadata = { [META.business()]: ctx.business.id, [META.user()]: ctx.user.id, plan, brand };
  const origin = brandOrigin(brand);
  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    customer,
    client_reference_id: ctx.user.id,
    line_items: [{ price, quantity: users }],
    metadata,
    // TVA belge 21 % comprise dans les prix (taux « inclusive ») ; vaut aussi pour les options ajoutées plus tard.
    subscription_data: { metadata, default_tax_rates: [await vatRate()] },
    payment_method_collection: "if_required",
    success_url: `${origin}/app/reglages/abonnement/retour?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/app/reglages/abonnement`,
    locale: "fr",
    // Mentions légales : nom, adresse complète et n° de TVA (entreprises) repris sur la facture.
    custom_text: { submit: { message: `Indiquez le nom et l'adresse complète à mettre sur la facture. Si vous êtes une entreprise assujettie à la TVA, cochez « J'achète en tant qu'entreprise » et ajoutez votre numéro de TVA. En payant, vous acceptez les conditions d'utilisation de ${brand === "skydev" ? "Skydev (skydev.be/conditions-utilisation)" : "Branshee (branshee.com/conditions-utilisation)"}.` } },
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    customer_update: { name: "auto", address: "auto" },
  };

  const promo = parsed.data.promo ? await findPromo(parsed.data.promo, ctx.user.id, plan, interval) : null;
  if (parsed.data.promo && !promo) return { ok: false, error: "Code promo invalide, expiré ou déjà utilisé." };
  if (promo) {
    if (promo.discountType === "trial") {
      params.subscription_data = { ...params.subscription_data, trial_period_days: promo.trialDays };
      params.payment_method_collection = "always";
    } else {
      // Annuel + pourcentage : la remise vaut un mois, pas une année entière (comme l'ancien).
      const coupon = await s.coupons.create(
        promo.discountType === "percent" && interval === "year"
          ? { duration: "once", amount_off: Math.round(((brand === "skydev" ? teamQuote(users, { ...(await businessPricing(ctx.business.id)), offered: 0 }).monthly * 100 : monthlyPriceCents(plan)) * promo.discountValue) / 100), currency: "eur" }
          : promo.discountType === "percent"
            ? { duration: "once", percent_off: Math.min(promo.discountValue, 99) }
            : { duration: "once", amount_off: promo.discountValue, currency: "eur" },
      );
      params.discounts = [{ coupon: coupon.id }];
    }
    params.metadata = { ...metadata, promoCodeId: promo.id };
  } else if (brand === "branshee" && !(await hadSubscriptionBefore(ctx.user.id))) {
    // Offre de lancement : première période à prix cassé, une seule fois par compte.
    const campaign = await activeCampaign();
    if (!locked && campaign && campaign.plan === plan && interval === "month") {
      const off = monthlyPriceCents(plan) - campaign.firstPeriodCents;
      if (off > 0) {
        const coupon = await s.coupons.create({ duration: "once", amount_off: off, currency: "eur", name: `Offre de lancement — ${(campaign.firstPeriodCents / 100).toFixed(2).replace(".", ",")} € le premier mois` });
        params.discounts = [{ coupon: coupon.id }];
        params.payment_method_collection = "always";
      }
    }
  }
  // Paiement en un clic avec une carte déjà enregistrée (Réglages › Factures et cartes) : pas de passage par la page Stripe.
  const card = input.savedCard ? await s.customers.retrieve(customer) : null;
  // Facture : sans nom ni adresse connus, on passe par la page de paiement, qui les demande.
  if (input.savedCard && card && !card.deleted && card.name && card.address?.line1) {
    const pmId = String(input.savedCard);
    const pm = /^pm_[A-Za-z0-9]{6,60}$/.test(pmId) ? await s.paymentMethods.retrieve(pmId).catch(() => null) : null;
    const pmCustomer = pm ? (typeof pm.customer === "string" ? pm.customer : pm.customer?.id) : null;
    if (!pm || pmCustomer !== customer) return { ok: false, error: "Carte introuvable : choisissez « Payer avec une autre carte »." };
    const meta = (params.metadata ?? metadata) as Record<string, string>;
    try {
      // Clé d'idempotence : un double clic (ou deux onglets) ne crée jamais deux abonnements ni deux prélèvements.
      const idempotencyKey = oneClickIdempotencyKey({ businessId: ctx.business.id, paymentMethodId: pm.id, priceId: price, quantity: users, interval, promoId: promo?.id });
      const sub = await s.subscriptions.create({
        customer,
        items: [{ price, quantity: users }],
        default_payment_method: pm.id,
        default_tax_rates: [await vatRate()],
        metadata: meta,
        ...(params.discounts ? { discounts: params.discounts.map((d) => ({ coupon: d.coupon! })) } : {}),
        ...(params.subscription_data?.trial_period_days ? { trial_period_days: params.subscription_data.trial_period_days } : {}),
        // Si la banque demande une confirmation (3D Secure), rien n'est créé : on propose alors la page de paiement.
        payment_behavior: "error_if_incomplete",
      }, { idempotencyKey });
      if (!isStartedSubscription(sub.status)) return { ok: false, error: "Le paiement avec cette carte n'a pas abouti. Choisissez « Payer avec une autre carte » pour confirmer chez Stripe." };
      await completeDirectSubscription(sub, meta);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      console.error("[billing] paiement en un clic :", msg);
      // Même clé, autres paramètres (code promo : nouveau coupon à chaque envoi) : le premier envoi est déjà en cours.
      if ((e as { type?: string })?.type === "StripeIdempotencyError") return { ok: false, error: "Ce paiement est déjà en cours : patientez quelques secondes puis rechargez la page." };
      return { ok: false, error: "Le paiement avec cette carte n'a pas abouti (refus ou confirmation demandée par la banque). Choisissez « Payer avec une autre carte » pour confirmer chez Stripe." };
    }
    await log(ctx, "billing.subscribe", `Abonnement ${planName} (${interval === "year" ? "annuel" : "mensuel"}) payé avec la carte enregistrée`);
    revalidatePath("/app", "layout");
    return { ok: true, message: `Bienvenue ! Votre abonnement ${planName} est actif. La facture est dans Réglages › Factures et cartes.` };
  }

  // Abonnement pris pendant l'essai gratuit : il démarre (et se paie) tout de suite ; l'essai s'arrête alors.
  if (!params.discounts) params.allow_promotion_codes = true;
  const session = await s.checkout.sessions.create(params);
  return { ok: true, url: session.url! };
}

/** Version de test sans Stripe : active l'abonnement sans carte ni débit. Impossible sur le vrai site. */
export async function payTest(input: { name: string; street: string; zip: string; city: string; vat: string; interval: string }): Promise<Result> {
  if (!testPayments()) return { ok: false, error: "Paiement simulé indisponible ici." };
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const d = paidDetails({ ...input, country: "BE" });
  if (!d.legalName || !d.street || !d.zip || !d.city) return { ok: false, error: "Indiquez le nom et l'adresse complète pour la facture." };
  if (!vatNumberOk(d.vatNumber)) return { ok: false, error: "Ce numéro de TVA n'est pas valable (ex. BE0123456749)." };
  const interval = input.interval === "year" ? ("year" as const) : ("month" as const);
  const periodEnd = new Date();
  periodEnd.setMonth(periodEnd.getMonth() + (interval === "year" ? 12 : 1));
  const values = { plan: SKYDEV_PLAN, interval, status: "active" as const, stripeSubscriptionId: `essai_${ctx.business.id}`, periodEnd, cancelAtPeriodEnd: false, isTrial: false, grantedUntil: null, billedUsers: await billableUsers(ctx.business.id), updatedAt: new Date() };
  await db.insert(businessPlans).values({ businessId: ctx.business.id, ...values }).onConflictDoUpdate({ target: businessPlans.businessId, set: values });
  await rememberPaidDetails(ctx.business.id, d);
  await log(ctx, "billing.subscribe", "Abonnement Skydev activé (paiement simulé, version de test)");
  revalidatePath("/app", "layout");
  return { ok: true };
}

export async function cancelPlan(): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (testPayments()) {
    await db.update(businessPlans).set({ plan: "free", stripeSubscriptionId: null, billedUsers: null, periodEnd: null }).where(eq(businessPlans.businessId, ctx.business.id));
    revalidatePath("/app", "layout");
    return { ok: true, message: "Abonnement simulé retiré : vous pouvez refaire le parcours." };
  }
  const live = await liveSubscription(ctx);
  if (!live) return { ok: false, error: "Aucun abonnement payant à résilier." };
  const updated = await stripe()!.subscriptions.update(live.id, { cancel_at_period_end: true });
  await syncSubscription(updated);
  await log(ctx, "billing.cancel", "Abonnement résilié (fin à l'échéance)");
  revalidatePath("/app/reglages/abonnement");
  return { ok: true, message: "Résiliation enregistrée : vous gardez votre abonnement jusqu'à l'échéance." };
}

export async function resumePlan(): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const live = await liveSubscription(ctx);
  if (!live) return { ok: false, error: "Aucun abonnement à reprendre." };
  const updated = await stripe()!.subscriptions.update(live.id, { cancel_at_period_end: false });
  await syncSubscription(updated);
  await log(ctx, "billing.resume", "Abonnement repris");
  revalidatePath("/app/reglages/abonnement");
  return { ok: true, message: "Abonnement repris." };
}

/** Cartes, factures PDF, adresse de facturation : portail sécurisé de Stripe. */
export async function openBillingPortal(): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (!stripe()) return { ok: false, error: "Facturation non configurée." };
  const customer = await getOrCreateCustomer({ id: ctx.user.id, email: ctx.user.email, fullName: ctx.user.name });
  const portal = await stripe()!.billingPortal.sessions.create({ customer, return_url: `${brandOrigin(businessBrand(ctx.business))}/app/reglages/abonnement`, locale: "fr" }).catch(() => null);
  // Portail Stripe pas encore activé : on n'affiche pas d'erreur technique, les factures restent sur la page.
  if (!portal) return { ok: false, error: "Le changement de carte n'est pas encore disponible en ligne : écrivez-nous via Aide et nous nous en occuperons. Vos factures sont en bas de cette page." };
  return { ok: true, url: portal.url };
}

/** Options : URL personnalisée (Pro) et sièges collaborateurs (Pro et Pro+), ajoutées à l'abonnement en cours. */
export async function setCustomUrlAddon(on: boolean): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const live = await liveSubscription(ctx);
  const price = addonPriceFor("customUrl", businessBrand(ctx.business));
  if (!live || !price) return { ok: false, error: "Option disponible avec un abonnement actif." };
  const item = live.items.data.find((i) => isAddonPrice("customUrl", i.price.id));
  const s = stripe()!;
  if (on && !item) await s.subscriptionItems.create({ subscription: live.id, price, quantity: 1, proration_behavior: "create_prorations" });
  if (!on && item) await s.subscriptionItems.del(item.id, { proration_behavior: "create_prorations" });
  await syncSubscription(await s.subscriptions.retrieve(live.id));
  await log(ctx, "billing.addon", on ? "Option URL personnalisée ajoutée" : "Option URL personnalisée retirée");
  revalidatePath("/app", "layout");
  return { ok: true, message: on ? "Option ajoutée." : "Option retirée." };
}

export async function setExtraSeats(n: number): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const seats = z.number().int().min(0).max(50).safeParse(n);
  if (!seats.success) return { ok: false, error: "Nombre de sièges invalide." };
  const live = await liveSubscription(ctx);
  const price = addonPriceFor("seat", businessBrand(ctx.business));
  if (!live || !price) return { ok: false, error: "Disponible avec un abonnement actif." };
  const item = live.items.data.find((i) => isAddonPrice("seat", i.price.id));
  const s = stripe()!;
  if (seats.data === 0 && item) await s.subscriptionItems.del(item.id, { proration_behavior: "create_prorations" });
  else if (seats.data > 0 && item) await s.subscriptionItems.update(item.id, { quantity: seats.data, proration_behavior: "create_prorations" });
  else if (seats.data > 0) await s.subscriptionItems.create({ subscription: live.id, price, quantity: seats.data, proration_behavior: "create_prorations" });
  await syncSubscription(await s.subscriptions.retrieve(live.id));
  await log(ctx, "billing.seats", `Sièges collaborateurs : ${seats.data}`);
  revalidatePath("/app", "layout");
  const pl = seats.data > 1 ? "s" : "";
  if (businessBrand(ctx.business) === "skydev") return { ok: true, message: seats.data ? `${seats.data} utilisateur${pl} en plus sur votre abonnement.` : "Plus d'utilisateur en option sur votre abonnement." };
  return { ok: true, message: `${seats.data} siège${pl} supplémentaire${pl}.` };
}

/** Apps en option (Tél IA…) : une ligne de plus sur l'abonnement en cours, au prorata. */
export async function setModuleAddon(key: string, on: boolean): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  if (!(MODULE_ADDONS as readonly string[]).includes(key)) return { ok: false, error: "Option inconnue." };
  const mod = key as ModuleAddon;
  const live = await liveSubscription(ctx);
  const price = modulePrice(mod);
  if (!live) return { ok: false, error: "Choisissez d'abord un abonnement : les options s'y ajoutent." };
  if (!price) return { ok: false, error: "Cette option n'est pas encore configurée sur ce serveur." };
  const s = stripe()!;
  const item = live.items.data.find((i) => i.price.id === price);
  if (on && !item) await s.subscriptionItems.create({ subscription: live.id, price, quantity: 1, proration_behavior: "create_prorations" });
  if (!on && item) await s.subscriptionItems.del(item.id, { proration_behavior: "create_prorations" });
  await syncSubscription(await s.subscriptions.retrieve(live.id));
  const label = SKYDEV_ADDONS[mod].label;
  await log(ctx, "billing.module", on ? `Option ${label} ajoutée` : `Option ${label} retirée`);
  revalidatePath("/app", "layout");
  if (on && mod === "assistant_ia") return { ok: true, message: `${label} ajouté : il vous attend dans l'assistant, en bas à droite.` };
  return { ok: true, message: on ? `${label} ajouté à votre abonnement. Nous vous contacterons pour le configurer.` : `${label} retiré de votre abonnement.` };
}

/* ───────── Parrainage : 1 filleul payant (2 paiements) = 1 mois offert, 12 par an au plus ───────── */

/**
 * Les mois gagnés deviennent un crédit sur le compte Stripe du client (déduit automatiquement des prochaines
 * factures) : les crédits s'additionnent, contrairement à une réduction qui remplacerait la précédente.
 * La réservation en base passe avant Stripe : deux clics simultanés ne créditent jamais deux fois.
 */
export async function claimReferral(): Promise<Result> {
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  if (ctx.impersonating) return { ok: false, error: "Action réservée au titulaire du compte (session de supervision)." };
  const st = await referralStatus(ctx.user.id);
  if (st.claimable <= 0) return { ok: false, error: "Aucun mois à utiliser pour le moment." };
  const live = await liveSubscription(ctx);
  if (!live) return { ok: false, error: "Vos mois offerts s'utilisent sur un abonnement payant : abonnez-vous d'abord, ils seront déduits de vos prochaines factures." };
  const s = stripe()!;
  const preview = await s.invoices.createPreview({ subscription: live.id }).catch(() => null);
  const yearly = live.items.data.some((i) => i.price.recurring?.interval === "year");
  // 1 mois = la valeur d'un abonnement de base (1er utilisateur, 29 €), jamais plus que ce que le client paie.
  const monthly = preview ? Math.min(REFERRAL_MONTH_CENTS, Math.round(Math.max(0, preview.total) / (yearly ? 12 : 1))) : 0;
  if (!monthly) return { ok: false, error: "Le montant de votre abonnement n'a pas pu être calculé. Réessayez dans un instant." };
  const reserved = st.claimed
    ? await db.update(referralCredits).set({ monthsClaimed: st.claimed + st.claimable }).where(and(eq(referralCredits.userId, ctx.user.id), eq(referralCredits.monthsClaimed, st.claimed))).returning({ id: referralCredits.userId })
    : await db.insert(referralCredits).values({ userId: ctx.user.id, monthsClaimed: st.claimable }).onConflictDoNothing().returning({ id: referralCredits.userId });
  if (!reserved.length) return { ok: false, error: "Vos mois offerts viennent déjà d'être utilisés." };
  const customer = typeof live.customer === "string" ? live.customer : live.customer.id;
  try {
    await s.customers.createBalanceTransaction(customer, { amount: -monthly * st.claimable, currency: "eur", description: `Parrainage : ${st.claimable} mois offert${st.claimable > 1 ? "s" : ""}` });
  } catch {
    await db.update(referralCredits).set({ monthsClaimed: st.claimed }).where(eq(referralCredits.userId, ctx.user.id));
    return { ok: false, error: "Le crédit n'a pas pu être ajouté. Réessayez dans un instant." };
  }
  await log(ctx, "billing.referral", `${st.claimable} mois offerts par parrainage`);
  revalidatePath("/app/parrainage");
  revalidatePath("/app/reglages/abonnement");
  const euros = new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format((monthly * st.claimable) / 100);
  return { ok: true, message: `${st.claimable} mois offert${st.claimable > 1 ? "s" : ""} : ${euros} seront déduits de vos prochaines factures.` };
}


