"use server";

import { TZDate } from "@date-fns/tz";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db } from "@/db";
import { activityLogs, businessPlans, businesses, notificationSettings, sessions, users } from "@/db/schema";
import { requireSuperadmin } from "@/server/admin";
import { billableUsers, isSkydevItemPrice, lockedProPrice, planFromStripePrice, skydevPriceForBusiness, syncSubscription } from "@/server/billing";
import { MAX_USERS } from "@/lib/skydev-plans";
import { stripe } from "@/server/payments";
import { adminSubInfo } from "@/server/admin-billing";
import { suspectWhere } from "@/server/suspect-accounts";
import { sendStripeDocument } from "@/server/peppol";

type Result = { ok: boolean; error?: string; message?: string };

/** Met en pause (ou réactive) la réservation en ligne d'un établissement. */
export async function setBusinessPaused(businessId: string, paused: boolean): Promise<Result> {
  const admin = await requireSuperadmin();
  const id = z.uuid().parse(businessId);
  const [b] = await db.update(businesses).set({ pausedAt: paused ? new Date() : null }).where(eq(businesses.id, id)).returning({ id: businesses.id });
  if (!b) return { ok: false, error: "Établissement introuvable." };
  await db.insert(activityLogs).values({ businessId: id, userId: admin.id, actorName: "Équipe Branshee", action: paused ? "admin.pause" : "admin.resume", description: paused ? "Réservation en ligne mise en pause par Branshee" : "Réservation en ligne réactivée par Branshee" });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const grantSchema = z.object({
  plan: z.enum(["free", "pro", "pro_plus"]),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
});

/** Forfait offert à un établissement jusqu'à une date (vide = retirer l'accès offert). */
export async function grantPlan(businessId: string, input: { plan: string; until: string }): Promise<Result> {
  await requireSuperadmin();
  const id = z.uuid().parse(businessId);
  const parsed = grantSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Forfait ou date invalide." };
  const { plan, until } = parsed.data;
  // Fin de journée à Bruxelles (sinon la date affichée glisse au lendemain).
  const [y, m, d] = until.split("-").map(Number) as [number, number, number];
  const grantedUntil = until ? new Date(new TZDate(y, m - 1, d, 23, 59, 59, "Europe/Brussels").getTime()) : null;
  if (grantedUntil && grantedUntil < new Date()) return { ok: false, error: "Choisissez une date dans le futur." };
  const [b] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, id));
  if (!b) return { ok: false, error: "Établissement introuvable." };
  const [cur] = await db.select().from(businessPlans).where(eq(businessPlans.businessId, id));
  if (cur?.stripeSubscriptionId && ["active", "trialing", "past_due"].includes(cur.status)) return { ok: false, error: "Cet établissement a un abonnement Stripe actif : gérez-le depuis Stripe." };
  const values = grantedUntil ? { plan, grantedUntil, status: "active" as const, stripeSubscriptionId: null, isTrial: false } : { plan: "free" as const, grantedUntil: null, isTrial: false };
  await db.insert(businessPlans).values({ businessId: id, ...values }).onConflictDoUpdate({ target: businessPlans.businessId, set: values });
  // Forfait payant offert à un établissement gratuit : rappels SMS allumés, comme après un paiement.
  if (grantedUntil && (!cur || cur.plan === "free")) {
    await db.insert(notificationSettings).values({ businessId: id, smsReminders: true }).onConflictDoUpdate({ target: notificationSettings.businessId, set: { smsReminders: true } });
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: grantedUntil ? "Forfait offert enregistré." : "Accès offert retiré." };
}

/**
 * Tarif garanti à vie du forfait Pro mensuel (ex. 19 € promis aux premières clientes).
 * Appliqué à leur prochain paiement ; si elles sont déjà abonnées en Pro, leur abonnement passe tout de suite à ce prix.
 */
export async function setLockedPrice(businessId: string, euros: number | null): Promise<Result> {
  const admin = await requireSuperadmin();
  const id = z.uuid().parse(businessId);
  const cents = euros == null ? null : Math.round(Number(euros) * 100);
  if (cents != null && (!Number.isFinite(cents) || cents < 100 || cents > 100000)) return { ok: false, error: "Indiquez un prix entre 1 € et 1 000 €." };
  const [b] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, id));
  if (!b) return { ok: false, error: "Établissement introuvable." };
  await db.insert(businessPlans).values({ businessId: id, lockedPriceCents: cents }).onConflictDoUpdate({ target: businessPlans.businessId, set: { lockedPriceCents: cents } });
  let applied = "";
  const [cur] = await db.select().from(businessPlans).where(eq(businessPlans.businessId, id));
  const s = stripe();
  if (cents && s && cur?.stripeSubscriptionId && ["active", "trialing", "past_due"].includes(cur.status) && cur.plan === "pro") {
    const sub = await s.subscriptions.retrieve(cur.stripeSubscriptionId).catch(() => null);
    const item = sub?.items.data.find((i) => planFromStripePrice(i.price)?.plan === "pro");
    const price = await lockedProPrice(cents);
    if (sub && item && price && item.price.id !== price) {
      const updated = await s.subscriptions.update(sub.id, { items: [{ id: item.id, price }], proration_behavior: "none" });
      await syncSubscription(updated);
      applied = " L'abonnement en cours est passé à ce prix dès la prochaine facture.";
    }
  }
  const label = cents ? `${(cents / 100).toFixed(2).replace(".", ",")} €` : "";
  await db.insert(activityLogs).values({ businessId: id, userId: admin.id, actorName: "Équipe Branshee", action: "admin.locked-price", description: cents ? `Tarif Pro garanti à vie : ${label}/mois TVAC` : "Tarif garanti à vie retiré" });
  revalidatePath("/admin", "layout");
  return { ok: true, message: cents ? `Tarif garanti enregistré : ${label}/mois TVAC, à vie.${applied}` : "Tarif garanti retiré : le prix normal s'appliquera aux prochains abonnements (un abonnement en cours garde son prix)." };
}

/**
 * Skydev : utilisateurs offerts et prix par utilisateur d'un établissement.
 * - `offered` : utilisateurs offerts en plus du titulaire (qui paie 1 utilisateur) ; avec un accès offert,
 *   il peut ajouter au moins ce nombre de personnes à son équipe.
 * - `first` / `extra` : prix TVAC par mois du 1er utilisateur facturé et de chacun en plus (null = prix public dégressif).
 * Un abonnement en cours passe tout de suite au nouveau nombre d'utilisateurs (au prorata) et au nouveau prix
 * dès la prochaine facture.
 */
export async function setUserPricing(businessId: string, input: { offered: number; first: number | null; extra: number | null }): Promise<Result> {
  const admin = await requireSuperadmin();
  const id = z.uuid().parse(businessId);
  const offered = Math.round(Number(input.offered) || 0);
  if (offered < 0 || offered > MAX_USERS) return { ok: false, error: `Indiquez entre 0 et ${MAX_USERS} utilisateurs offerts.` };
  const toCents = (v: number | null) => (v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100));
  const first = toCents(input.first);
  const extra = first == null ? null : toCents(input.extra);
  for (const c of [first, extra]) if (c != null && (c < 0 || c > 100000)) return { ok: false, error: "Indiquez un prix entre 0 € et 1 000 € par utilisateur." };
  if (input.extra != null && first == null) return { ok: false, error: "Indiquez d'abord le prix du 1er utilisateur." };
  const [b] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, id));
  if (!b) return { ok: false, error: "Établissement introuvable." };
  const set = { offeredUsers: offered, userPriceCents: first, extraUserPriceCents: extra === first ? null : extra };
  await db.insert(businessPlans).values({ businessId: id, ...set }).onConflictDoUpdate({ target: businessPlans.businessId, set });

  // Abonnement Skydev en cours : prix et nombre d'utilisateurs mis à jour.
  let applied = "";
  const [cur] = await db.select().from(businessPlans).where(eq(businessPlans.businessId, id));
  const s = stripe();
  if (s && cur?.stripeSubscriptionId && ["active", "trialing", "past_due"].includes(cur.status)) {
    const sub = await s.subscriptions.retrieve(cur.stripeSubscriptionId).catch(() => null);
    const item = sub?.items.data.find((i) => isSkydevItemPrice(i.price));
    if (sub && item) {
      const interval = item.price.recurring?.interval === "year" ? "year" : "month";
      const price = await skydevPriceForBusiness(id, interval);
      const quantity = await billableUsers(id);
      if (price && (price !== item.price.id || quantity !== item.quantity)) {
        // Prix : dès la prochaine facture (pas de rattrapage) ; nombre d'utilisateurs : au prorata.
        const updated = await s.subscriptions.update(sub.id, { items: [{ id: item.id, price, quantity }], proration_behavior: price !== item.price.id ? "none" : "create_prorations" });
        await syncSubscription(updated);
        applied = " L'abonnement en cours est mis à jour.";
      }
    }
  }
  const eurs = (c: number | null) => (c == null ? "" : `${(c / 100).toFixed(2).replace(".", ",")} €`);
  const priceText = first == null ? "prix public dégressif" : extra != null && extra !== first ? `${eurs(first)} le 1er utilisateur, puis ${eurs(extra)} par utilisateur` : `${eurs(first)} par utilisateur`;
  const description = `Utilisateurs offerts : ${offered} · ${priceText} (TVAC / mois)`;
  await db.insert(activityLogs).values({ businessId: id, userId: admin.id, actorName: "Équipe Skydev", action: "admin.user-pricing", description });
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  return { ok: true, message: `Enregistré. ${description}.${applied}` };
}

/** Désactive un compte (connexion impossible, sessions fermées) ou le réactive. */
export async function setUserDisabled(userId: string, disabled: boolean): Promise<Result> {
  const admin = await requireSuperadmin();
  const id = z.uuid().parse(userId);
  if (id === admin.id) return { ok: false, error: "Vous ne pouvez pas désactiver votre propre compte." };
  const [u] = await db.update(users).set({ disabledAt: disabled ? new Date() : null }).where(eq(users.id, id)).returning({ id: users.id });
  if (!u) return { ok: false, error: "Utilisateur introuvable." };
  if (disabled) await db.delete(sessions).where(eq(sessions.userId, id));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Annule l'abonnement d'un établissement (tout de suite ou à l'échéance), avec ou sans remboursement.
 * Remboursement = NOTE DE CRÉDIT sur la dernière facture payée (une facture payée ne s'efface pas) :
 * Stripe l'envoie au client par e-mail, rembourse sa carte (ou note un remboursement par virement si la facture
 * avait été payée hors carte), et elle apparaît dans ses Factures et cartes.
 */
export async function adminCancelSubscription(
  businessId: string,
  input: { when: "now" | "period_end" | "refund_only"; refund: "none" | "full" | "partial"; amount?: number; reason?: string },
): Promise<Result> {
  const admin = await requireSuperadmin();
  const id = z.uuid().parse(businessId);
  const s = stripe();
  if (!s) return { ok: false, error: "Stripe n'est pas configuré." };
  if (!["now", "period_end", "refund_only"].includes(input.when) || !["none", "full", "partial"].includes(input.refund)) return { ok: false, error: "Choix invalide." };
  if (input.when === "refund_only" && input.refund === "none") return { ok: false, error: "Rien à faire : choisissez une annulation ou un remboursement." };
  const info = await adminSubInfo(id);
  if (!info.subscription) return { ok: false, error: "Aucun abonnement Stripe pour cet établissement." };
  const reason = String(input.reason ?? "").trim().slice(0, 300);

  // 1. Remboursement (note de crédit), avant l'annulation : si ça échoue, rien n'est annulé.
  let refundText = "";
  if (input.refund !== "none") {
    const last = info.lastPaid;
    if (!last || last.refundableCents <= 0) return { ok: false, error: "Aucune facture payée à rembourser sur cet abonnement." };
    const cents = input.refund === "full" ? last.refundableCents : Math.round(Number(input.amount) * 100);
    if (!Number.isFinite(cents) || cents <= 0 || cents > last.refundableCents) return { ok: false, error: `Indiquez un montant entre 0,01 € et ${(last.refundableCents / 100).toFixed(2).replace(".", ",")} €.` };
    try {
      const cn = await s.creditNotes.create({
        invoice: last.id,
        amount: cents,
        ...(last.outOfBand ? { out_of_band_amount: cents } : { refund_amount: cents }),
        reason: "order_change",
        memo: reason || (input.when === "refund_only" ? "Remboursement" : "Annulation de l'abonnement et remboursement"),
        email_type: "credit_note",
        metadata: { businessId: id, by: "admin" },
      });
      refundText = ` Note de crédit ${cn.number} de ${(cents / 100).toFixed(2).replace(".", ",")} € sur la facture ${last.number ?? ""}${last.outOfBand ? " (payée hors carte : remboursez le client par virement)" : ", remboursée sur sa carte"}.`;
    } catch (e) {
      console.error("[admin] note de crédit :", e);
      return { ok: false, error: `Le remboursement a échoué chez Stripe : ${e instanceof Error ? e.message : "erreur"}. Rien n'a été annulé.` };
    }
  }

  // 2. Annulation.
  let cancelText = "";
  if (input.when !== "refund_only") {
    const sub =
      input.when === "now"
        ? await s.subscriptions.cancel(info.subscription.id, { prorate: false, invoice_now: false, cancellation_details: { comment: reason || "Annulé par l'équipe Skydev" } })
        : await s.subscriptions.update(info.subscription.id, { cancel_at_period_end: true, cancellation_details: { comment: reason || "Annulé par l'équipe Skydev" } });
    await syncSubscription(sub);
    cancelText = input.when === "now" ? " Abonnement annulé tout de suite." : " Abonnement annulé à l'échéance (il garde l'accès jusque-là).";
  }

  const description = `Abonnement :${cancelText}${refundText}${reason ? ` Motif : ${reason}` : ""}`.trim();
  await db.insert(activityLogs).values({ businessId: id, userId: admin.id, actorName: "Équipe Skydev", action: "admin.subscription-cancel", description });
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  return { ok: true, message: `C'est fait.${cancelText}${refundText}` };
}

/** Note qu'une facture (ou note de crédit) a été envoyée par Peppol, ou retire cette note. */
export async function markPeppolSent(docId: string, sent: boolean): Promise<Result> {
  const admin = await requireSuperadmin();
  const s = stripe();
  if (!s) return { ok: false, error: "Stripe n'est pas configuré." };
  const value = sent ? new Date().toISOString() : "";
  if (/^in_[A-Za-z0-9]+$/.test(docId)) await s.invoices.update(docId, { metadata: { peppol_sent: value } });
  else if (/^cn_[A-Za-z0-9]+$/.test(docId)) await s.creditNotes.update(docId, { metadata: { peppol_sent: value } });
  else return { ok: false, error: "Document introuvable." };
  console.info(`[admin] ${admin.email} · ${docId} : ${sent ? "envoyé par Peppol" : "envoi Peppol annulé"}`);
  revalidatePath("/admin/factures");
  return { ok: true, message: sent ? "Noté comme envoyé par Peppol." : "Remis dans « à envoyer »." };
}

/** Envoie maintenant par Peppol (ou réessaie) une facture / note de crédit Stripe. */
export async function sendPeppolNow(docId: string): Promise<Result> {
  const admin = await requireSuperadmin();
  if (!/^(in|cn)_[A-Za-z0-9]+$/.test(docId)) return { ok: false, error: "Document introuvable." };
  const r = await sendStripeDocument(docId, { force: true });
  console.info(`[admin] ${admin.email} · ${docId} : Peppol ${r.status}`);
  revalidatePath("/admin/factures");
  if (r.status === "sent" || r.status === "delivered") return { ok: true, message: r.reason ?? "Envoyée par Peppol." };
  if (r.status === "disabled") return { ok: false, error: "Peppol n'est pas encore branché (clé Peppyrus manquante)." };
  return { ok: false, error: r.reason ?? "Envoi impossible." };
}

/** Supprime les faux comptes de robots (liste recalculée ici : seuls ceux qui remplissent encore tous les critères partent). */
export async function deleteSuspectAccounts(ids: string[]): Promise<Result> {
  const admin = await requireSuperadmin();
  const list = z.array(z.uuid()).max(500).safeParse(ids);
  if (!list.success || !list.data.length) return { ok: false, error: "Aucun compte à supprimer." };
  const gone = await db.delete(users).where(and(inArray(users.id, list.data), suspectWhere)).returning({ id: users.id });
  console.info(`[admin] ${admin.email} : ${gone.length} faux comptes supprimés`);
  revalidatePath("/admin/utilisateurs");
  return { ok: true, message: `${gone.length} faux compte${gone.length > 1 ? "s" : ""} supprimé${gone.length > 1 ? "s" : ""}.` };
}
