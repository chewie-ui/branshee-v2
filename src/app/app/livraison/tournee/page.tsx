import { DriverRound } from "@/components/delivery/driver-round";
import { PageHeader } from "@/components/ui/page-header";
import { routeOrder, type Point } from "@/lib/delivery";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { businessPlace, deliverySettingsOf, liveDeliveries, originOf, type DeliveryView } from "@/server/delivery";

export const generateMetadata = appMetadata("Tournée");
export const dynamic = "force-dynamic";

/** Écran du livreur : ses commandes, et celles qui sont prêtes sans livreur. */
export default async function RoundPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "livraison" });
  const [all, s, place] = await Promise.all([liveDeliveries(ctx.business.id), deliverySettingsOf(ctx.business.id), businessPlace(ctx.business.id)]);
  const origin = await originOf(place, s);
  const home = all.filter((o) => o.mode === "delivery" && ["preparing", "ready", "out"].includes(o.stage));
  const mine = home.filter((o) => o.driverId === ctx.member.id);
  const placed = mine.filter((o): o is DeliveryView & Point => o.lat != null && o.lng != null);
  const ordered = origin ? [...routeOrder(origin, placed), ...mine.filter((o) => o.lat == null)] : mine;
  return (
    <>
      <PageHeader title={t("Tournée")} />
      <DriverRound stops={ordered} free={home.filter((o) => !o.driverId && o.stage === "ready")} origin={origin} />
    </>
  );
}
