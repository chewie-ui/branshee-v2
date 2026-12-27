import QRCode from "qrcode";
import { DeliverySettingsForm } from "@/components/delivery/delivery-settings";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { businessPlace, deliverySettingsOf, originOf } from "@/server/delivery";
import { orderModes } from "@/server/order-modes";
import { menuOf, tableOrigin } from "@/server/orders";

export const generateMetadata = appMetadata("Zones et réglages");

export default async function DeliverySettingsPage({ searchParams }: { searchParams: Promise<{ activer?: string }> }) {
  const t = await appT();
  const ctx = await requireContext("settings.manage", { app: "livraison" });
  const [s, place, menu] = await Promise.all([deliverySettingsOf(ctx.business.id), businessPlace(ctx.business.id), menuOf(ctx.business.id)]);
  const { online } = await orderModes(ctx.business.id);
  const url = `${tableOrigin()}/livraison/${place.slug}`;
  return (
    <>
      <PageHeader title={t("Zones et réglages")} />
      <DeliverySettingsForm initial={{ enabled: online || (await searchParams).activer === "1", delivery: s.delivery, pickup: s.pickup, zones: s.zones, freeFromCents: s.freeFromCents, leadMin: s.leadMin, pickupLeadMin: s.pickupLeadMin, hours: s.hours, payCash: s.payCash, payCard: s.payCard }} origin={await originOf(place, s)} url={url} qr={await QRCode.toDataURL(url, { margin: 2, width: 336 })} live={online} hasMenu={menu.items.length > 0} place={place.address && place.city ? place.address : null} />
    </>
  );
}
