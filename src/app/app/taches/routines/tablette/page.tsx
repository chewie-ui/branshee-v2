import QRCode from "qrcode";
import { TabletSetup } from "@/components/routines/tablet-setup";
import { PageHeader } from "@/components/ui/page-header";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { boardToken } from "@/server/routines";

export const generateMetadata = appMetadata("Tablette · Tâches");

export default async function Page() {
  const t = await appT();
  const ctx = await requireContext("settings.manage", { app: "taches" });
  const token = await boardToken(ctx.business.id);
  const url = token ? `${(process.env.SKYDEV_APP_URL ?? process.env.APP_URL ?? "https://skydev.be").replace(/\/$/, "")}/tablette/${token}` : null;
  return (
    <div className="max-w-3xl">
      <PageHeader title={t("Tablette")} />
      <TabletSetup key={token ?? "off"} url={url} qr={url ? await QRCode.toDataURL(url, { margin: 1, width: 560 }) : null} />
    </div>
  );
}
