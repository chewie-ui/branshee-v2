"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { usePersonalization } from "@/components/app/personalization";
import { useSpacePath } from "@/lib/use-space-path";
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { activeNavHref, appForPath, type AppIcon as AppIconName, type AppNavItem } from "@/lib/apps";
import { CreateSheet, SKY_WIDTH, SkyBottomBar, SkyPhoneNav, SkySidebar, SkyTopBar, type CreateItem, type SkyNavGroup } from "@/components/app/sky-nav";
import { cn } from "@/lib/cn";
import { useTouchGuard } from "@/lib/use-touch-guard";
import { useRecordNav } from "@/components/app/record-nav";
import { SectionTabs } from "@/components/app/section-tabs";
import type { NavItem } from "@/lib/navigation";
import { useT } from "@/components/app-locale";
import { BusinessAlerts } from "@/components/app/business-alerts";
import { backFrom, nextTrail } from "@/lib/trail";

export type ShellApp = { id: string; name: string; icon: AppIconName; href: string; nav: AppNavItem[]; match?: string[]; pinned?: boolean; fav?: boolean };
type Biz = { id: string; name: string; businessType: string | null };

/** Menu de RDV : ses groupes d'origine, dans le même ordre. */
export type RdvSidebar = { groups: { label: string | null; items: NavItem[] }[]; footer: NavItem[] };

const starts = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

/** Pages rangées par sous-catégorie, dans l'ordre du menu. Une sous-catégorie seule n'a pas besoin de titre. */
function byGroup(pages: (NavItem & { group?: string })[]): SkyNavGroup[] {
  const labels = [...new Set(pages.map((p) => p.group ?? null))];
  return labels.map((label) => ({ label: labels.length > 1 ? label : null, items: pages.filter((p) => (p.group ?? null) === label) }));
}

/** Téléphone et tablette : la page ouverte arrive en douceur au lieu de remplacer l'autre d'un coup. */
function usePageMotion(pathname: string) {
  const last = useRef(pathname);
  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    const main = document.querySelector<HTMLElement>('[data-look="sky"] main');
    if (!main?.animate || document.documentElement.dataset.motion === "reduce" || window.matchMedia("(min-width: 1024px), (prefers-reduced-motion: reduce)").matches) return;
    // Une barre collée à l'écran suivrait le déplacement de la page : dans ce cas, fondu seul.
    const shift = main.querySelector('[class*="fixed"]') ? {} : { transform: "translateY(12px)" };
    main.animate([{ opacity: 0, ...shift }, {}], { duration: 260, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
  }, [pathname]);
}

/**
 * Espace professionnel Skydev. Accueil et réglages : une barre en haut. Dans une application : ses pages dans une colonne (ordinateur)
 * ou une rangée (téléphone), et quatre boutons en bas du téléphone. RDV a la même enveloppe, avec son menu d'origine :
 * mêmes entrées, même ordre (des professionnels s'en servent tous les jours).
 */
/** Retour, sur ordinateur (sur téléphone il est dans la barre du haut). */
const BACK = "hidden min-h-11 items-center gap-2 rounded-full px-3 text-base font-medium text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent print:hidden";

export function SkydevShell(props: ComponentProps<typeof Shell>) {
  return <BusinessAlerts several={props.businesses.length > 1} current={props.business.id}><Shell {...props} /></BusinessAlerts>;
}

function Shell({ apps, rdv, business, businesses, user, badges, pageHref, create, children }: { create: CreateItem[]; pageHref?: string | null; apps: ShellApp[]; rdv: RdvSidebar; business: Biz; businesses: Biz[]; user: { name: string; email: string; avatarUrl: string | null }; badges: Record<string, number>; children: ReactNode }) {
  const pathname = useSpacePath();
  const t = useT();
  const prefs = usePersonalization()?.prefs;
  // « Retour » mène à l'écran d'avant, pas toujours au Menu.
  const [trail, setTrail] = useState<string[]>(() => nextTrail([], pathname));
  const walked = nextTrail(trail, pathname);
  if (walked !== trail && walked.join() !== trail.join()) setTrail(walked);
  usePageMotion(pathname);
  useTouchGuard();
  const found = pathname === "/app" ? null : appForPath(apps, pathname);
  // L'application RDV garde l'interface Branshee : ses liens (Patients, Équipe, Site web…) restent dans RDV
  // quand on les ouvre depuis RDV, au lieu de basculer vers l'application correspondante.
  const [last, setLast] = useState<string | null>(found?.id ?? null);
  const inRdvSidebar = [...rdv.groups.flatMap((g) => g.items), ...rdv.footer].some((i) => i.href !== "/app" && starts(pathname, i.href));
  const app = last === "rdv" && found?.id !== "rdv" && inRdvSidebar ? (apps.find((a) => a.id === "rdv") ?? found) : found;
  if ((app?.id ?? null) !== last) setLast(app?.id ?? null);

  // RDV : même menu, même ordre qu'avant (Quotidien, Organisation), puis les applications épinglées si la personne le demande (Réglages › Personnalisation).
  const isRdv = app?.id === "rdv";
  const pages: NavItem[] = app ? app.nav.map((n) => ({ ...n, label: n.soon ? `${n.label} · ${t("bientôt")}` : n.label })) : [];
  const groups: SkyNavGroup[] = isRdv ? rdv.groups.map((g) => ({ ...g, items: g.items.filter((i) => i.href !== "/app") })).filter((g) => g.items.length) : byGroup(pages);
  // Fiche ouverte : ses rubriques sous son nom. Le premier groupe de l'application reste au-dessus (Agenda, liste…), le reste laisse la place.
  const record = useRecordNav();
  const items = groups.flatMap((g) => g.items);
  const shortcuts = isRdv && prefs?.shortcuts ? apps.filter((a) => a.fav && a.id !== "rdv").map((a) => ({ href: a.href, label: a.name, icon: a.icon })) : [];
  if (shortcuts.length && !record) groups.push({ label: t("Raccourcis"), items: shortcuts });
  const activeHref = !app ? undefined : isRdv ? items.filter((i) => starts(pathname, i.href)).sort((x, y) => y.href.length - x.href.length)[0]?.href : (activeNavHref(app.nav, pathname) ?? undefined);
  const section = activeHref && !isRdv ? app?.nav.find((n) => n.href === activeHref) : undefined;
  const tabs = section?.tabs && section.tabs.length > 1 ? section.tabs : null;

  // Accueil et pages hors app (questionnaire de départ, compte, aide, parrainage) : pleine largeur, barre en haut
  // au lieu de la barre latérale.
  // Les réglages et l'administration (équipe, compte, aide) ne sont pas des applications : même barre en haut que l'accueil.
  const adminPage = ["/app/reglages", "/app/equipe", "/app/compte", "/app/aide", "/app/parrainage", "/app/demarrer", "/app/apps", "/app/menu", "/app/ma-page", "/app/etablissements", "/app/modules"].some((p) => starts(pathname, p));
  const canCreate = create.length > 0;
  const setup = starts(pathname, "/app/demarrer");
  const home = pathname === "/app" || !app || adminPage;
  const back = pathname === "/app" || setup ? null : pathname === "/app/menu" ? "/app" : backFrom(walked, pathname);
  // Sur ordinateur, les pages sans barre latérale ont leur bouton « Retour » en tête (Réglages : dans sa barre ; fiches : le leur).
  const ownBack = starts(pathname, "/app/reglages") || /^\/app\/(equipe\/(grades\/)?[^/]{36}|aide\/.+)$/.test(pathname);
  const top = <SkyTopBar business={business} businesses={businesses} user={user} create={create} apps={apps} setup={setup} inApp={!home} back={back} />;
  if (home)
    return (
      <div data-look="sky" className="min-h-dvh">
        {top}
        <CreateSheet items={create} />
        <main className={cn(SKY_WIDTH, "pt-4 pb-10 lg:pt-6 lg:pb-16")}>
          {back && !ownBack ? <Link href={back} className={cn(BACK, "mb-2 -ml-3 lg:inline-flex")}><ArrowLeft className="size-5" aria-hidden="true" />{t("Retour")}</Link> : null}
          {children}
        </main>
        {/* Questionnaires de départ : une seule chose à l'écran, pas de barre en bas. */}
        {setup ? null : <SkyBottomBar pathname={pathname} canCreate={canCreate} />}
      </div>
    );
  // Une application d'une seule page n'a pas besoin de menu : elle prend toute la largeur.
  const solo = items.length < 2;
  const extra = isRdv && !record
    ? [
        ...(pageHref ? [{ href: pageHref, label: t("Ma page en ligne"), icon: "globe" as const, external: true }] : []),
        { href: `/app/sur-mesure?app=${app.id}`, label: t("Une idée ?"), icon: "wand" as const },
      ]
    : [];
  return (
    <div data-look="sky" className="min-h-dvh">
      {top}
      <SkyPhoneNav app={app} items={items} activeHref={activeHref} badges={badges} record={record} />
      <CreateSheet items={create} />
      <div className={cn(SKY_WIDTH, "pt-4 pb-10 lg:pt-0 lg:pb-16", !solo && "lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8")}>
        {solo ? null : <SkySidebar app={app} groups={record ? groups.slice(0, 1) : groups} record={record} extra={extra} activeHref={activeHref} badges={badges} />}
        <main className="min-w-0 lg:pt-2">
          {/* Application sans menu : son retour en tête, sur ordinateur (la Messagerie a le sien au-dessus de ses groupes). */}
          {solo && app.id !== "messagerie" ? <Link href="/app" className={cn(BACK, "mb-2 -ml-3 lg:inline-flex")}><ArrowLeft className="size-5" aria-hidden="true" />{t("Mes applications")}</Link> : null}
          {tabs ? <SectionTabs tabs={tabs} pathname={pathname} label={section!.label} /> : null}
          {children}
        </main>
      </div>
      <SkyBottomBar pathname={pathname} canCreate={canCreate} />
    </div>
  );
}
