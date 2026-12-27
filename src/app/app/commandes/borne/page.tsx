import QRCode from "qrcode";
import { KioskPanel } from "@/components/orders/kiosk-panel";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { kioskOf, menuOf, tableOrigin } from "@/server/orders";

export const generateMetadata = appMetadata("Borne");

export default async function KioskSettingsPage() {
  const t = await appT();
  const ctx = await requireContext(undefined, { app: "commandes" });
  const canEdit = ctx.member.isOwner || ctx.can("settings.manage");
  const [k, menu] = await Promise.all([kioskOf(ctx.business.id), menuOf(ctx.business.id)]);
  const url = k.token ? `${tableOrigin()}/borne/${k.token}` : null;
  return (
    <>
      <PageHeader title={t("Borne")} description={t("Une tablette au comptoir : vos clients commandent eux-mêmes, puis paient au comptoir.")} />
      <KioskPanel url={url} qr={url ? await QRCode.toDataURL(url, { margin: 2, width: 336 }) : null} askPlace={k.askPlace} canEdit={canEdit} hasMenu={menu.items.length > 0} />
    </>
  );
}
