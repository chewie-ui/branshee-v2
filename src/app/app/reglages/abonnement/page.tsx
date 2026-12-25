import Link from "next/link";
import { ArrowRight, Gift } from "lucide-react";
import type { Metadata } from "next";
import { FeatureStatusPage } from "@/components/feature-status";
import { featureStatus } from "@/server/features";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { businessPlans, promoCodes, users } from "@/db/schema";
import { BillingPanel, ReferralCard } from "@/components/settings/billing-panel";
import { referralStatus } from "@/server/referral-status";
import { activeCampaign, billingEnabled, businessPricing, countBilledUsers, describePromo, testPayments } from "@/server/billing";
import { requireContext } from "@/server/context";
import { effectivePlan } from "@/server/plan";

import { ensureReferralCode } from "@/server/referral";
import { SkydevBillingPanel } from "@/components/settings/skydev-billing-panel";
import { listPaymentMethods } from "@/server/billing-methods";
import { businessModules } from "@/db/schema";
import { businessBrand } from "@/server/brand";
import { aiAddonStatus } from "@/server/assistant";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Abonnement · Réglages");

const NOTICES: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Merci ! Votre abonnement est actif." },
  "non-verifie": { ok: false, text: "Le paiement n'a pas pu être vérifié. Si vous avez été débité, contactez le support : votre abonnement sera activé." },
};

const referralCode = ensureReferralCode;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ paiement?: string; bloque?: string }> }) {
  const t = await appT();
  const gate = await featureStatus("subscription");
  if (gate.status !== "active") return <FeatureStatusPage status={gate.status} message={gate.message} />;
  const ctx = await requireContext();
  const canManage = ctx.can("billing.manage");
  const [current, [row], campaign, [offerRow]] = await Promise.all([
    effectivePlan(ctx.business.id),
    db.select({ interval: businessPlans.interval, lockedCents: businessPlans.lockedPriceCents }).from(businessPlans).where(eq(businessPlans.businessId, ctx.business.id)),
    activeCampaign(),
    db.select().from(promoCodes).where(and(eq(promoCodes.isDefaultOffer, true), eq(promoCodes.isActive, true), sql`(${promoCodes.expiresAt} is null or ${promoCodes.expiresAt} > now())`, sql`(${promoCodes.maxUses} is null or ${promoCodes.usedCount} < ${promoCodes.maxUses})`)).limit(1),
  ]);
  // Offre affichée = celle de la marque de l'établissement (c'est aussi elle qui fixe les prix).
  const brand = businessBrand(ctx.business);
  if (brand === "skydev") {
    const [mods, teamUsers, pricing] = await Promise.all([db.select({ key: businessModules.moduleKey }).from(businessModules).where(eq(businessModules.businessId, ctx.business.id)), countBilledUsers(ctx.business.id), businessPricing(ctx.business.id)]);
    const sp = await searchParams;
    const notice = NOTICES[sp.paiement ?? ""];
    // Carte déjà enregistrée (Réglages › Factures et cartes) : proposée pour s'abonner en un clic.
    const paidNow = current.source === "stripe" || current.source === "account";
    const savedCard = canManage && !paidNow && !ctx.impersonating ? await listPaymentMethods(ctx).then(({ methods }) => methods.find((m) => m.isDefault && !m.expired) ?? methods.find((m) => m.kind === "card" && !m.expired) ?? null).catch(() => null) : null;
    return (
      <div className="space-y-6">
        {sp.bloque && current.source === "free" ? <p className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger" role="alert"><b>{t("Votre essai gratuit est terminé.")}</b> Votre espace est en lecture seule : choisissez votre abonnement ci-dessous pour continuer à créer et modifier. Toutes vos données sont conservées.{canManage ? null : " Demandez au responsable de l'entreprise de s'abonner."}</p> : null}
        {notice ? <p className={notice.ok ? "rounded-lg bg-success-soft p-3 text-sm text-success" : "rounded-lg bg-warning-soft p-3 text-sm text-warning"} role="status">{notice.ok ? t("Merci ! Votre abonnement Skydev est actif.") : t(notice.text)}</p> : null}
        {canManage ? (
          <Link href="/app/parrainage" className="flex items-center gap-3 rounded-xl border border-accent/20 bg-accent-soft p-4 text-sm text-accent-soft-foreground transition-colors duration-150 hover:border-accent/40 focus-visible:outline-2 focus-visible:outline-accent">
            <Gift className="size-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1"><b>{t("Payez moins en invitant :")}</b> {t("1 mois offert pour chaque professionnel qui s'abonne grâce à vous.")}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : null}
        <SkydevBillingPanel
          aiTestLeft={(await aiAddonStatus(ctx.business.id)).testLeftMicro / 1_000_000}
          canManage={canManage}
          enabled={billingEnabled("skydev") || testPayments()}
          teamUsers={teamUsers}
          pricing={pricing}
          savedCard={savedCard ? { id: savedCard.id, label: savedCard.label } : null}
          current={{ plan: current.plan, source: current.source, status: current.status, periodEnd: current.periodEnd?.toISOString() ?? null, cancelAtPeriodEnd: current.cancelAtPeriodEnd, grantedUntil: current.grantedUntil?.toISOString() ?? null, isTrial: current.isTrial, extraSeats: current.extraSeats, customUrlAddon: current.customUrlAddon, interval: row?.interval ?? null, modules: mods.map((m) => m.key), billedUsers: current.billedUsers }}
        />
      </div>
    );
  }
  const offer = offerRow ? { code: offerRow.code, label: describePromo(offerRow) } : null;
  const notice = NOTICES[(await searchParams).paiement ?? ""];
  const code = canManage ? await referralCode(ctx.user.id, ctx.user.name) : "";
  const ref = canManage ? await referralStatus(ctx.user.id) : null;
  const invited = canManage ? await db.select({ name: users.fullName, createdAt: users.createdAt, paid: users.referralPaidAt }).from(users).where(eq(users.referredById, ctx.user.id)).orderBy(desc(users.createdAt)).limit(50) : [];
  const origin = (process.env.APP_URL ?? "https://branshee.com").replace(/\/$/, "");

  return (
    <div className="space-y-6">
      {notice ? <p className={notice.ok ? "rounded-lg bg-success-soft p-3 text-sm text-success" : "rounded-lg bg-warning-soft p-3 text-sm text-warning"} role="status">{t(notice.text)}</p> : null}
      <BillingPanel
        lockedCents={row?.lockedCents ?? null}
        canManage={canManage}
        offer={offer}
        enabled={billingEnabled()}
        campaign={campaign ? { endsAt: campaign.endsAt?.toISOString() ?? null, firstPeriodCents: campaign.firstPeriodCents, plan: campaign.plan } : null}
        current={{ plan: current.plan, source: current.source, status: current.status, periodEnd: current.periodEnd?.toISOString() ?? null, cancelAtPeriodEnd: current.cancelAtPeriodEnd, grantedUntil: current.grantedUntil?.toISOString() ?? null, isTrial: current.isTrial, extraSeats: current.extraSeats, customUrlAddon: current.customUrlAddon, interval: row?.interval ?? null }}
      />
      {canManage && ref ? <ReferralCard code={code} link={`${origin}/inscription?ref=${code}`} paying={ref.paying} claimable={ref.claimable} claimed={ref.claimed} invited={invited.map((f) => ({ name: f.name, createdAt: f.createdAt.toISOString(), paying: !!f.paid }))} /> : null}
    </div>
  );
}
