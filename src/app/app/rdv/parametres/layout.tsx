import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { RdvSettingsTabs } from "@/components/settings/rdv-settings-tabs";
import { appT } from "@/server/app-locale";
import { requireContext } from "@/server/context";

/** Tout ce qui ne concerne que les rendez-vous (Skydev) : règles, paiements, emails, WhatsApp, Google Agenda. Les Réglages généraux gardent le commun. */
export default async function RdvSettingsLayout({ children }: { children: ReactNode }) {
  const t = await appT();
  const ctx = await requireContext();
  const manage = ctx.can("settings.manage");
  // Chaque membre ne voit que les onglets qu'il peut ouvrir (même règle que les pages).
  const allow = [...(manage ? ["/app/rdv/parametres", "/app/rdv/parametres/notifications", "/app/rdv/parametres/whatsapp"] : []), ...(ctx.can("billing.manage") ? ["/app/rdv/parametres/paiements"] : []), "/app/rdv/parametres/integrations"];
  return (
    <>
      <PageHeader title={t("Réglages")} description={t("Comment vos clients réservent, paient et sont prévenus.")} />
      <RdvSettingsTabs allow={allow} />
      <div className="mt-6">{children}</div>
    </>
  );
}
