import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeliveryTrack } from "@/components/delivery/track";
import { intlLocale } from "@/i18n";
import { deliveryLang, deliveryTexts } from "@/i18n/delivery";
import { resolvePublicLocale } from "@/i18n/server";
import { fullAddress, stageOf } from "@/lib/delivery";
import { trackedDelivery } from "@/server/delivery";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Suivi de commande" }, robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function TrackPage({ params, searchParams }: { params: Promise<{ track: string }>; searchParams: Promise<{ lang?: string }> }) {
  const [{ track }, { lang }] = await Promise.all([params, searchParams]);
  const r = await trackedDelivery(track);
  if (!r) notFound();
  const { o, d } = r;
  const locale = deliveryLang(await resolvePublicLocale(lang ?? d.locale));
  const recent = Date.now() - o.createdAt.getTime() < 48 * 3600_000; // eslint-disable-line react-hooks/purity -- page rendue à chaque visite
  const home = d.mode === "delivery";
  const address = home ? (recent && d.street ? fullAddress({ street: d.street, postalCode: d.postalCode ?? "", city: d.city ?? "" }) : null) : r.address && r.city ? fullAddress({ street: r.address, postalCode: r.postalCode ?? "", city: r.city }) : null;
  return (
    <DeliveryTrack
      track={track} shop={r.shop} slug={r.slug} phone={r.phone} number={o.number} mode={home ? "delivery" : "pickup"} stage={stageOf(o.status, d.outAt)} eta={(d.etaAt ?? d.wantedAt)?.toISOString() ?? null}
      lines={o.lines.map((l) => ({ text: `${l.qty} × ${l.name}${l.note ? ` (${l.note})` : ""}`, cents: l.qty * l.priceCents }))} feeCents={d.feeCents} totalCents={o.totalCents} address={address} pay={d.pay === "card" ? "card" : "cash"} paid={!!o.paidAt}
      tz={r.timezone || "Europe/Brussels"} lang={locale} intl={intlLocale(locale)} tx={deliveryTexts(locale)}
    />
  );
}
