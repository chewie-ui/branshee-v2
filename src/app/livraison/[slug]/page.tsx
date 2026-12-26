import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderFront } from "@/components/delivery/order-front";
import { intlLocale } from "@/i18n";
import { deliveryLang, deliveryTexts } from "@/i18n/delivery";
import { resolvePublicLocale } from "@/i18n/server";
import { fullAddress, openState } from "@/lib/delivery";
import { businessPlace, publicDelivery } from "@/server/delivery";
import { menuOf } from "@/server/orders";

export const dynamic = "force-dynamic";
type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const s = await publicDelivery((await params).slug);
  if (!s) return { title: { absolute: "Commande en ligne" }, robots: { index: false } };
  const title = `Commander en ligne · ${s.business.name}`;
  const what = [s.settings.delivery ? "livraison" : null, s.settings.pickup ? "à emporter" : null].filter(Boolean).join(" ou ");
  return { title: { absolute: title }, description: `La carte de ${s.business.name}, en ${what}. Commandez en ligne, sans créer de compte.`, alternates: { canonical: `/livraison/${s.business.slug}` }, openGraph: { title, ...(s.business.photoUrl ? { images: [s.business.photoUrl] } : {}) } };
}

/** Page publique de commande en ligne d'un établissement. */
export default async function DeliveryPage({ params, searchParams }: { params: Params; searchParams: Promise<{ lang?: string }> }) {
  const [{ slug }, { lang }] = await Promise.all([params, searchParams]);
  const s = await publicDelivery(slug);
  if (!s) notFound();
  const locale = deliveryLang(await resolvePublicLocale(lang));
  const [{ categories, items }, place] = await Promise.all([menuOf(s.business.id, { onlyAvailable: true }), businessPlace(s.business.id)]);
  const now = new Date();
  const st = (lead: number) => ({ ...openState(s.settings.hours, now, s.business.timezone, lead), lead });
  const modes = [s.settings.delivery ? ("delivery" as const) : null, s.settings.pickup ? ("pickup" as const) : null].filter((m) => m !== null);
  return (
    <OrderFront
      slug={slug} name={s.business.name} photoUrl={s.business.photoUrl} phone={s.business.phone} lang={locale} intl={intlLocale(locale)} tx={deliveryTexts(locale)}
      pickupAddress={place.address && place.city ? fullAddress({ street: place.address, postalCode: place.postalCode ?? "", city: place.city }) : null}
      seller={[s.seller.name, s.seller.address, s.seller.number].filter(Boolean).join(", ")}
      modes={modes} pays={[s.settings.payCash ? ("cash" as const) : null, s.settings.payCard ? ("card" as const) : null].filter((m) => m !== null)}
      freeFromCents={s.settings.freeFromCents} paused={!!s.settings.pausedAt} state={{ delivery: st(s.settings.leadMin), pickup: st(s.settings.pickupLeadMin) }} categories={categories} items={items}
    />
  );
}
