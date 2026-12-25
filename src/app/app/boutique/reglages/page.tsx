import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopSettingsForm } from "@/components/shop/shop-settings";
import { PageHeader } from "@/components/ui/page-header";
import { StripeCard } from "@/components/settings/payments-form";
import { stripeEnabled } from "@/server/payments";
import { requireContext } from "@/server/context";
import { shopRights, shopSettingsOf, stripeDestination } from "@/server/shop";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { invoiceSettings, paymentSettings } from "@/db/schema";
import { appMetadata } from "@/server/app-locale";
import { appT } from "@/server/app-locale";

export const generateMetadata = appMetadata("Réglages de la boutique");

const STRIPE: Record<string, { ok: boolean; text: string }> = {
  ok: { ok: true, text: "Compte Stripe connecté : vous pouvez recevoir des paiements en ligne." },
  incomplet: { ok: false, text: "L'inscription Stripe n'est pas terminée. Reprenez-la quand vous voulez." },
  erreur: { ok: false, text: "Stripe n'a pas pu être contacté. Réessayez dans un instant." },
  non_configure: { ok: false, text: "Le paiement en ligne n'est pas configuré sur ce serveur." },
};

export default async function ShopSettingsPage({ searchParams }: { searchParams: Promise<{ stripe?: string }> }) {
  const t = await appT();
  const ctx = await requireContext();
  if (!shopRights(ctx).manage) redirect("/app/boutique");
  const [s, dest, [legal]] = await Promise.all([shopSettingsOf(ctx.business.id), stripeDestination(ctx.business.id), db.select({ name: invoiceSettings.legalName, street: invoiceSettings.street, bce: invoiceSettings.bce, email: invoiceSettings.email }).from(invoiceSettings).where(eq(invoiceSettings.businessId, ctx.business.id))]);
  const notice = STRIPE[(await searchParams).stripe ?? ""];
  const [ps] = ctx.can("billing.manage") ? await db.select({ status: paymentSettings.stripeStatus, email: paymentSettings.stripeAccountEmail, accountId: paymentSettings.stripeAccountId }).from(paymentSettings).where(eq(paymentSettings.businessId, ctx.business.id)) : [];
  // Vendre en ligne impose d'afficher l'identité du vendeur (Code de droit économique) : nom, adresse, numéro d'entreprise, e-mail.
  const missing = !legal?.name || !legal.street || !legal.bce || !legal.email;
  const e = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
  return (
    <>
      <PageHeader title={t("Réglages de la boutique")} description={t("Retrait, livraison, moyens de paiement.")} />
      {notice ? <p className={`mb-4 rounded-lg px-4 py-3 text-sm ${notice.ok ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`} role="status">{t(notice.text)}</p> : null}
      {missing ? (
        <p className="mb-4 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning" role="status">
          {t("Obligatoire pour vendre en ligne : vos informations légales (nom de l'entreprise, adresse, numéro d'entreprise, e-mail) apparaissent sur la boutique et dans ses conditions de vente.")}{" "}
          <Link href="/app/factures/reglages" className="font-medium underline underline-offset-2">{t("Les compléter")}</Link>
        </p>
      ) : null}
      <ShopSettingsForm stripeReady={!!dest} initial={{ enabled: s.enabled, pickup: s.pickup, pickupNote: s.pickupNote ?? "", delivery: s.delivery, deliveryPrice: e(s.deliveryCents), freeFrom: e(s.freeDeliveryFromCents), deliveryNote: s.deliveryNote ?? "", payOnline: s.payOnline, payOnPickup: s.payOnPickup, payTransfer: s.payTransfer, intro: s.intro ?? "" }} />
      {ps ? <div className="mt-6"><StripeCard shop p={{ stripeConfigured: stripeEnabled(), stripe: ps }} /></div> : null}
    </>
  );
}
