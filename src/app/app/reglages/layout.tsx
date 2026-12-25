import type { ReactNode } from "react";
import { currentBrand } from "@/server/brand";
import { requireContext } from "@/server/context";
import { assistantAllowed } from "@/server/assistant";
import { SettingsNav } from "@/components/settings/settings-nav";
import { PageHeader } from "@/components/ui/page-header";
import { appT } from "@/server/app-locale";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const t = await appT();
  const [ctx, brand] = await Promise.all([requireContext(undefined, { frame: true }), currentBrand()]);
  // Section « Assistant IA » : Skydev seulement, hors métiers de santé, pour le responsable.
  const manager = ctx.member.isOwner || ctx.can("settings.manage");
  const extra = [
    ...(brand.id === "skydev" && manager ? [{ href: "/app/reglages/site-connecte", label: t("Connecter un site") }] : []),
    ...(brand.id === "skydev" && (await assistantAllowed(ctx)) && manager ? [{ href: "/app/reglages/assistant", label: t("Assistant IA") }] : []),
  ];
  const sky = brand.id === "skydev";
  // Chaque membre ne voit que les rubriques qu'il peut ouvrir (même règle que les pages).
  const need: Record<string, boolean> = {
    "/app/reglages/etablissement": ctx.can("business.manage"),
    "/app/reglages/reservation": ctx.can("settings.manage"),
    "/app/reglages/notifications": ctx.can("settings.manage"),
    "/app/reglages/sms": ctx.can("settings.manage"),
    "/app/reglages/paiements": ctx.can("billing.manage"),
    "/app/reglages/integrations": true,
    "/app/reglages/abonnement": ctx.can("billing.manage"),
    "/app/reglages/factures": ctx.can("billing.manage"),
    "/app/reglages/personnalisation": true,
    "/app/reglages/journal": ctx.can("logs.view"),
  };
  const allow = Object.keys(need).filter((k) => need[k]);
  const head = <PageHeader title={t("Réglages")} description={sky ? t("Les réglages communs à toutes vos applications. Ceux d'une application sont dans l'application (ex. Rendez-vous › Réglages).") : t("Tous vos réglages, classés par thème.")} />;
  const nav = <SettingsNav extra={extra} allow={allow} hide={sky ? ["/app/reglages/reservation", "/app/reglages/notifications", "/app/reglages/sms", "/app/reglages/paiements", "/app/reglages/integrations"] : []} />;
  // Skydev : même barre latérale que dans les applications (largeur, place, retour en tête) ; le titre est à droite, au-dessus du contenu.
  if (sky)
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] lg:-mt-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8">
        <div className="min-w-0 lg:col-start-2 lg:pt-2">{head}</div>
        <aside className="mb-6 min-w-0 empty:hidden lg:sticky lg:top-[calc(5rem+var(--top-edge))]! lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mb-0 lg:max-h-[calc(100dvh-6.5rem)] lg:self-start lg:overflow-y-auto">{nav}</aside>
        <div className="min-w-0 lg:col-start-2">{children}</div>
      </div>
    );
  return (
    <>
      {head}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="empty:hidden lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain">
          {nav}
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </>
  );
}
