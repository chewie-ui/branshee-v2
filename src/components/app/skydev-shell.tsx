"use client";

import { AppSwitcher } from "@/components/app/app-switcher";
import { useSpacePath } from "@/lib/use-space-path";
import { useState, type ReactNode } from "react";
import { activeNavHref, appForPath, type AppIcon as AppIconName, type AppNavItem } from "@/lib/apps";
import { Sidebar } from "@/components/app/sidebar";
import { CreateSheet, SkyAppNav, SkyBottomBar, SkyTopBar, type CreateItem } from "@/components/app/sky-nav";
import { SectionTabs } from "@/components/app/section-tabs";
import type { NavItem } from "@/lib/navigation";
import { useT } from "@/components/app-locale";

export type ShellApp = { id: string; name: string; icon: AppIconName; href: string; nav: AppNavItem[]; match?: string[]; pinned?: boolean; fav?: boolean };
type Biz = { id: string; name: string; businessType: string | null };

/** Barre latérale Branshee, gardée telle quelle dans l'app RDV. */
export type RdvSidebar = { groups: { label: string | null; items: NavItem[] }[]; footer: NavItem[] };

const starts = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

/**
 * Espace pro Skydev. Accueil et réglages : une barre en haut. Dans une app : ses pages dans une colonne (ordinateur)
 * ou une rangée (téléphone), et quatre boutons en bas du téléphone. L'app RDV garde sa barre Branshee à l'identique.
 */
export function SkydevShell({ apps, rdv, business, businesses, user, badges, pageHref, create, children }: { create: CreateItem[]; pageHref?: string | null; apps: ShellApp[]; rdv: RdvSidebar; business: Biz; businesses: Biz[]; user: { name: string; email: string; avatarUrl: string | null }; badges: Record<string, number>; children: ReactNode }) {
  const pathname = useSpacePath();
  const t = useT();
  const found = pathname === "/app" ? null : appForPath(apps, pathname);
  // L'app RDV garde l'interface Branshee : ses liens (Patients, Équipe, Site web…) restent dans RDV
  // quand on les ouvre depuis RDV, au lieu de basculer vers l'app correspondante.
  const [last, setLast] = useState<string | null>(found?.id ?? null);
  const inRdvSidebar = [...rdv.groups.flatMap((g) => g.items), ...rdv.footer].some((i) => i.href !== "/app" && starts(pathname, i.href));
  const app = last === "rdv" && found?.id !== "rdv" && inRdvSidebar ? (apps.find((a) => a.id === "rdv") ?? found) : found;
  if ((app?.id ?? null) !== last) setLast(app?.id ?? null);

  const groups: { label: string | null; items: NavItem[] }[] = [...rdv.groups];
  // Raccourcis : les apps épinglées (sauf celle ouverte), pour passer de RDV à Factures ou Clients en un clic.
  const shortcuts = app ? apps.filter((a) => a.fav && a.id !== app.id).map((a) => ({ href: a.href, label: a.name, icon: a.icon })) : [];
  if (shortcuts.length) groups.push({ label: t("Raccourcis"), items: shortcuts });
  const activeHref = app && app.id !== "rdv" ? activeNavHref(app.nav, pathname) : undefined;
  const section = activeHref ? app?.nav.find((n) => n.href === activeHref) : undefined;
  const tabs = section?.tabs && section.tabs.length > 1 ? section.tabs : null;

  // Accueil et pages hors app (questionnaire de départ, compte, aide, parrainage) : pleine largeur, barre en haut
  // au lieu de la barre latérale.
  // Les réglages et l'administration (équipe, compte, aide) ne sont pas des apps : même barre en haut que l'accueil.
  const adminPage = ["/app/reglages", "/app/equipe", "/app/compte", "/app/aide", "/app/parrainage", "/app/demarrer", "/app/apps", "/app/menu", "/app/ma-page", "/app/etablissements", "/app/modules"].some((p) => starts(pathname, p));
  const canCreate = create.length > 0;
  const common = <><AppSwitcher apps={apps} /><CreateSheet items={create} /></>;
  if (pathname === "/app" || !app || adminPage) {
    // Questionnaires de départ : une seule chose à l'écran, pas de barre en bas.
    const setup = starts(pathname, "/app/demarrer");
    return (
      <div data-look="sky" className="min-h-dvh">
        <SkyTopBar business={business} businesses={businesses} user={user} canCreate={canCreate && !setup} back={pathname === "/app" || pathname === "/app/menu" || setup ? null : "/app/menu"} />
        {common}
        <main className="mx-auto w-full max-w-6xl px-5 pt-4 pb-10 sm:px-6 lg:px-8 lg:pt-8 lg:pb-16">{children}</main>
        {setup ? null : <SkyBottomBar pathname={pathname} canCreate={canCreate} />}
      </div>
    );
  }
  // RDV est utilisé tous les jours par des pros : son menu, son ordre et ses pages ne bougent pas.
  if (app.id === "rdv")
    return (
      <div data-look="rdv" className="min-h-dvh">
        <Sidebar brand="skydev" pageHref={pageHref} groups={groups} footer={rdv.footer} business={business} businesses={businesses} user={user} pendingCount={badges["/app/demandes"] ?? 0} supportUnread={badges["/app/aide"] ?? 0} activeHref={activeHref} switcher custom={{ href: `/app/sur-mesure?app=${app.id}`, label: t("Une idée pour {app} ?", { app: app.name }) }} />
        <AppSwitcher apps={apps} />
        <main className="lg:pl-64">
          <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
        </main>
      </div>
    );
  return (
    <div data-look="sky" className="min-h-dvh">
      <SkyAppNav app={{ id: app.id, name: app.name, icon: app.icon, href: app.href, nav: app.nav.map((n) => ({ ...n, label: n.soon ? `${n.label} · ${t("bientôt")}` : n.label })) }} activeHref={activeHref ?? undefined} user={user} canCreate={canCreate} />
      {common}
      <main className="lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 pt-4 pb-10 sm:px-6 lg:px-8 lg:pt-8 lg:pb-16">
          {tabs ? <SectionTabs tabs={tabs} pathname={pathname} label={section!.label} /> : null}
          {children}
        </div>
      </main>
      <SkyBottomBar pathname={pathname} canCreate={canCreate} />
    </div>
  );
}
