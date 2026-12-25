import type { Metadata } from "next";
import Link from "next/link";
import { CalendarHeart, ChevronRight, LifeBuoy, LogOut, Shield } from "lucide-react";
import { AppIcon } from "@/components/apps/app-icon";
import { SkyBusinessMenu } from "@/components/app/sky-business-menu";
import { OpenAssistance } from "@/components/app/open-assistance";
import { Avatar } from "@/components/ui/avatar";
import { makeT } from "@/lib/i18n/app";
import { LogoutForm } from "@/components/app/logout-form";
import { requireContext } from "@/server/context";
import { otherBusinessAlerts } from "@/server/other-alerts";
import { menuGroups } from "@/server/menu";
import { ensureVersion } from "@/server/ui-version";
import { BackToOld } from "@/components/version/back-to-old";

export const metadata: Metadata = { title: "Menu" };

const ROW = "flex min-h-[60px] w-full items-center gap-4 px-4 text-left text-[17px] font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5";
const LIST = "divide-y divide-border overflow-hidden rounded-[22px] bg-surface";

/** « Menu » : tout ce qui n'est pas une application, en une seule page simple. */
export default async function MenuPage() {
  const ctx = await requireContext(undefined, { allowLocked: true });
  const t = makeT(ctx.user.locale ?? "fr");
  const [ui, others] = await Promise.all([ensureVersion(), otherBusinessAlerts(ctx)]);
  const go = <ChevronRight className="ml-auto size-5 shrink-0 text-muted" aria-hidden="true" />;
  return (
    <div className="space-y-8 lg:grid lg:grid-cols-3 lg:items-start lg:gap-8 lg:space-y-0">
      <div className="flex items-center gap-4 lg:col-span-2">
        <Avatar name={ctx.user.name} src={ctx.user.avatarUrl} size="lg" className="size-16 text-xl" />
        <div className="min-w-0"><h1 className="truncate text-[28px] leading-tight font-bold tracking-[-0.03em]">{ctx.user.name}</h1><p className="truncate text-base text-muted">{ctx.user.email}</p></div>
      </div>
      <SkyBusinessMenu current={ctx.business} all={ctx.businesses.map((b) => ({ ...b, alerts: others[b.id]?.total ?? 0 }))} />
      {(await menuGroups(ctx)).map((g) => (
        <section key={g.title} aria-label={g.title}>
          <h2 className="mb-2 px-1 text-base font-semibold text-muted">{g.title}</h2>
          <ul className={LIST}>{g.items.map((i) => <li key={i.href}><Link href={i.href} className={ROW}><AppIcon icon={i.icon} className="size-6 text-muted" />{i.label}{go}</Link></li>)}</ul>
        </section>
      ))}
      <ul className={`${LIST} lg:mt-8`}>
        {ctx.user.isSuperadmin ? <li><Link href="/admin" className={ROW}><Shield className="size-6 text-muted" aria-hidden="true" />{t("Administration de la plateforme")}{go}</Link></li> : null}
        <li><OpenAssistance className={ROW}><LifeBuoy className="size-6 text-muted" aria-hidden="true" />{t("Besoin d'aide ?")}{go}</OpenAssistance></li>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace client vit sur client.skydev.be : navigation complète */}
        <li><a href="/espace-client" className={ROW}><CalendarHeart className="size-6 text-muted" aria-hidden="true" />{t("Mes rendez-vous en tant que client")}{go}</a></li>
        {ui?.canChoose ? <li><BackToOld className={ROW} /></li> : null}
        <li><LogoutForm><button type="submit" className={`${ROW} text-danger`}><LogOut className="size-6" aria-hidden="true" />{t("Se déconnecter")}</button></LogoutForm></li>
      </ul>
    </div>
  );
}
