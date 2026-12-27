import { ModePicker } from "@/components/orders/mode-picker";
import { PageHeader } from "@/components/ui/page-header";
import { modeAccess } from "@/components/orders/shared-pages";
import { appMetadata, appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";
import { orderModes } from "@/server/order-modes";

export const generateMetadata = appMetadata("Où commander");

/** Le responsable choisit où ses clients commandent ; le menu de l'application suit. */
export default async function WherePage() {
  const t = await appT();
  const ctx = await requireContext("settings.manage", { app: "commandes" });
  return (
    <>
      <PageHeader title={t("Où vos clients commandent-ils ?")} />
      <p className="-mt-2 mb-6 max-w-prose text-base text-muted">{t("Activez seulement ce que vous utilisez. La carte est la même partout.")}</p>
      <ModePicker modes={await orderModes(ctx.business.id)} allowed={modeAccess(ctx)} />
    </>
  );
}
