import { Bike } from "lucide-react";
import { LiveBoard } from "@/components/delivery/live-board";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { orderModes } from "@/server/order-modes";
import { businessPlace, deliverySettingsOf, deliveryTeam, liveDeliveries, originOf } from "@/server/delivery";

export const generateMetadata = appMetadata("Livraison");
export const dynamic = "force-dynamic";

export default async function DeliveryLivePage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "livraison" });
  const [s, orders, team, place] = await Promise.all([deliverySettingsOf(ctx.business.id), liveDeliveries(ctx.business.id), deliveryTeam(ctx.business.id), businessPlace(ctx.business.id)]);
  const canEdit = ctx.member.isOwner || ctx.can("settings.manage");
  if (!(await orderModes(ctx.business.id)).online && !orders.length)
    return (
      <>
        <PageHeader title={t("Livraison")} />
        <Card className="p-8 text-center">
          <Bike className="mx-auto size-10 text-muted" aria-hidden="true" />
          <p className="mt-3 text-lg font-semibold">{t("Vos clients commandent en ligne, sans commission")}</p>
          <p className="mx-auto mt-1 max-w-md text-base text-muted">{t("Choisissez où vous livrez, vos frais et vos heures. Vous recevez ensuite un lien et un code QR à partager.")}</p>
          {canEdit ? <ButtonLink href="/app/livraison/reglages?activer=1" className="mt-5">{t("Configurer la livraison")}</ButtonLink> : <p className="mt-4 text-base text-muted">{t("Demandez au responsable d'ouvrir la page de commande.")}</p>}
        </Card>
      </>
    );
  return (
    <>
      <PageHeader title={t("Livraison")} />
      <LiveBoard orders={orders} origin={await originOf(place, s)} zones={s.delivery ? s.zones : []} team={team.map(({ id, name }) => ({ id, name }))} paused={!!s.pausedAt} leads={{ delivery: s.leadMin, pickup: s.pickupLeadMin }} tz={ctx.business.timezone || "Europe/Brussels"} />
    </>
  );
}
