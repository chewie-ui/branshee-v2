import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TestPaymentForm } from "@/components/settings/test-payment-form";
import { billableUsers, businessPricing, testPayments } from "@/server/billing";
import { requireContext } from "@/server/context";
import { getSellerSettings } from "@/server/invoicing";
import { teamQuote } from "@/lib/skydev-plans";
import { eur } from "@/lib/plans";

export const metadata: Metadata = { title: "Paiement simulé" };

/** Version de test sans Stripe : même parcours que le vrai paiement (coordonnées demandées ici), sans carte ni débit. */
export default async function TestPaymentPage({ searchParams }: { searchParams: Promise<{ periode?: string }> }) {
  if (!testPayments()) notFound();
  const ctx = await requireContext("billing.manage", { allowLocked: true });
  const year = (await searchParams).periode === "year";
  const [s, users, pricing] = await Promise.all([getSellerSettings(ctx.business.id), billableUsers(ctx.business.id), businessPricing(ctx.business.id)]);
  const q = teamQuote(users, { ...pricing, offered: 0 });
  return (
    <TestPaymentForm
      interval={year ? "year" : "month"}
      amount={year ? `${eur(q.yearly)} TVAC par an` : `${eur(q.monthly)} TVAC par mois`}
      initial={{ name: s.legalName || s.tradeName, street: s.street, zip: s.zip, city: s.city, vat: s.vatNumber }}
    />
  );
}
