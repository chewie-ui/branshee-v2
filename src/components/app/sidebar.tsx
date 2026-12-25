"use client";

import Link from "next/link";
import { NotificationBell } from "@/components/app/personalization";
import { useSpacePath } from "@/lib/use-space-path";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarHeart, Check, ExternalLink, ChevronsUpDown, Building2, Gift, LifeBuoy, LogOut, Menu, Plus, Search, Settings, Shield, Wand2, X } from "lucide-react";
import { openSwitcher } from "@/components/app/app-switcher";
import { NAV_ICONS } from "@/components/app/nav-icons";
import { logout } from "@/server/actions/auth";
import { switchBusiness } from "@/server/actions/business";
import { cn } from "@/lib/cn";
import type { NavItem } from "@/lib/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Brand } from "@/components/brand";
import type { BrandId } from "@/lib/brand";
import { useT } from "@/components/app-locale";

const ICONS = NAV_ICONS;

type Props = {
  brand: BrandId;
  groups: { label: string | null; items: NavItem[] }[];
  footer: NavItem[];
  business: { id: string; name: string; businessType: string | null };
  businesses: { id: string; name: string; businessType: string | null }[];
  user: { name: string; email: string; avatarUrl: string | null; isSuperadmin?: boolean };
  pendingCount: number;
  supportUnread?: number;
  /** Adresse publique de l'entreprise (« Voir ma page en ligne », toujours sous la main). */
  pageHref?: string | null;
  /** Menu actif imposé (apps Skydev : le plus long début d'adresse), sinon actif par début d'adresse. */
  activeHref?: string | null;
  /** Bouton « Aller à… » (Ctrl+K) pour passer d'une application à l'autre. */
  switcher?: boolean;
  /** Lien « Sur mesure » propre à l'application ouverte (« Dans RDV, je voudrais… »). */
  custom?: { href: string; label: string } | null;
};

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(href + "/");
}

function NavLink({ item, pathname, badge, activeHref }: { item: NavItem; pathname: string; badge?: number; activeHref?: string | null }) {
  const Icon = ICONS[item.icon];
  const t = useT();
  const active = activeHref !== undefined && item.href !== "/app" ? item.href === activeHref : isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors duration-150",
        active ? "bg-surface-muted text-text" : "text-muted hover:bg-surface-muted hover:text-text",
      )}
    >
      <Icon className={cn("size-[18px] shrink-0", active ? "text-accent" : "text-muted group-hover:text-text")} strokeWidth={1.75} aria-hidden="true" />
      <span className="truncate">{t(item.label)}</span>
      {badge ? (
        <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] leading-5 font-semibold text-accent-foreground" aria-label={t("{n} en attente", { n: badge })}>
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

/** Menu « entreprise » (pro) ; current = null : on est dans l'espace client (même menu, l'espace client coché). */
export function BusinessSwitcher({ current, all, brand }: { current: Props["business"] | null; all: Props["businesses"]; brand: BrandId }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const sky = brand === "skydev";
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex w-full items-center gap-3 rounded-lg border border-border bg-surface p-2 text-left transition-colors hover:bg-surface-muted"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-sm font-semibold text-accent-foreground" aria-hidden="true">
          {current ? current.name.charAt(0).toUpperCase() : <CalendarHeart className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-text">{current ? current.name : t("Mon espace client")}</span>
          {current ? (current.businessType ? <span className="block truncate text-xs text-muted">{current.businessType}</span> : null) : <span className="block truncate text-xs text-muted">{t("Rendez-vous, fidélité, commandes")}</span>}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
      {open ? (
        <>
          <button type="button" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} aria-label={t("Fermer")} tabIndex={-1} />
          <div role="menu" className="absolute inset-x-0 top-full z-20 mt-1 rounded-lg border border-border bg-surface p-1 shadow-lg">
            {all.length ? (
              <>
                <p className="px-2 py-1.5 text-xs font-medium text-muted">{sky ? t("Vos entreprises") : t("Vos établissements")}</p>
                {all.map((b) => (
                  <form key={b.id} action={switchBusiness.bind(null, b.id)}>
                    <button type="submit" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-surface-muted">
                      <span className="min-w-0 flex-1 truncate">{b.name}</span>
                      {b.id === current?.id ? <Check className="size-4 shrink-0 text-accent" aria-label={t("Actif")} /> : null}
                    </button>
                  </form>
                ))}
                <div className="my-1 border-t border-border" />
                <Link href="/app/etablissements" role="menuitem" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-muted hover:bg-surface-muted hover:text-text">
                  <Building2 className="size-4" aria-hidden="true" />
                  {sky ? t("Mes entreprises") : t("Mes établissements")}
                </Link>
              </>
            ) : null}
            <Link href="/bienvenue?mode=creer" role="menuitem" className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-muted hover:bg-surface-muted hover:text-text">
              <Plus className="size-4" aria-hidden="true" />
              {sky ? t("Ajouter une entreprise") : t("Ajouter un établissement")}
            </Link>
            <div className="my-1 border-t border-border" />
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace client vit sur client.skydev.be : navigation complète */}
            <a href="/espace-client" role="menuitem" className={cn("flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-surface-muted", current ? "text-muted hover:text-text" : "text-text")}>
              <CalendarHeart className="size-4" aria-hidden="true" />
              <span className="flex-1">{t("Mon espace client")}</span>
              {current ? null : <Check className="size-4 shrink-0 text-accent" aria-label={t("Actif")} />}
            </a>
          </div>
        </>
      ) : null}
    </div>
  );
}

function SidebarContent({ brand, groups, footer, business, businesses, user, pendingCount, supportUnread = 0, activeHref, pathname, switcher = false, custom, drawer = false, pageHref }: Props & { pathname: string; drawer?: boolean }) {
  const t = useT();
  // Tiroir mobile : tout le contenu défile d'un bloc (sur un petit écran, le bas fixe ne laisserait presque rien au menu).
  return (
    <div className={drawer ? "flex min-h-full flex-col" : "flex h-full flex-col"}>
      <div className="space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <Link href="/app" className="flex h-9 items-center rounded-lg px-1" aria-label={t("Accueil")}>
            <Brand brand={brand} small />
          </Link>
          {!drawer && brand !== "skydev" ? <NotificationBell align="left" /> : null}
        </div>
        <BusinessSwitcher current={business} all={businesses} brand={brand} />
        {switcher ? (
          <button type="button" onClick={openSwitcher} className="flex h-10 w-full items-center gap-2 rounded-lg border border-border bg-surface-muted px-3 text-sm text-muted transition-colors hover:border-border-strong hover:text-text focus-visible:outline-2 focus-visible:outline-accent">
            <Search className="size-4" aria-hidden="true" />
            <span className="flex-1 text-left">{t("Aller à une application…")}</span>
            <kbd className="hidden rounded border border-border bg-surface px-1.5 text-[11px] lg:inline">Ctrl K</kbd>
          </button>
        ) : null}
      </div>

      <nav className={cn("flex-1 px-3 pb-3", !drawer && "overflow-y-auto")} aria-label={t("Navigation principale")}>
        {groups.map((group) => (
          <div key={group.label ?? "main"} className="mt-4 first:mt-1">
            {group.label ? <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-muted uppercase">{t(group.label)}</p> : null}
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.href}>
                  <NavLink item={item} pathname={pathname} badge={item.href === "/app/demandes" ? pendingCount : undefined} activeHref={activeHref} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        {custom ? (
          <Link href={custom.href} className="mb-2 flex items-start gap-3 rounded-lg border border-dashed border-border-strong px-2.5 py-2 text-sm transition-colors duration-150 hover:border-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <Wand2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-medium text-text">{t(custom.label)}</span>
              <span className="block text-xs text-muted">{t("Décrivez-la : nous la développerons pour vous.")}</span>
            </span>
          </Link>
        ) : null}
        <ul className="space-y-0.5">
          {footer.map((item) => (
            <li key={item.href}>
              {item.href === "/app/parrainage" ? (
                <Link href={item.href} aria-current={pathname === item.href ? "page" : undefined} className="mt-1 flex items-center gap-3 rounded-lg bg-accent-soft px-2.5 py-2 text-sm font-medium text-accent-soft-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <Gift className="size-4 shrink-0" aria-hidden="true" />
                  {t(item.label)}
                </Link>
              ) : (
                <NavLink item={item} pathname={pathname} badge={item.href === "/app/aide" ? supportUnread : undefined} />
              )}
            </li>
          ))}
        </ul>
        {pageHref ? (
          <a href={pageHref} target="_blank" rel="noopener" className="mt-1 flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent">
            <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
            {t("Voir ma page en ligne")}
          </a>
        ) : null}
        <div className="mt-2 flex items-center gap-1">
          <Link href="/app/compte" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 transition-colors hover:bg-surface-muted">
            <Avatar name={user.name} src={user.avatarUrl} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-text">{user.name}</span>
              <span className="block truncate text-xs text-muted">{user.email}</span>
            </span>
          </Link>
          {/* Sans lien vers la page publique (Branshee) : raccourci vers ses propres rendez-vous, comme client d'autres pros. */}
          {pageHref ? null : (
            // eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace client vit sur client.skydev.be : navigation complète
            <a href="/espace-client" className="flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-text" aria-label={t("Mes rendez-vous en tant que client")} title={t("Mes rendez-vous (côté client)")}>
              <CalendarHeart className="size-4" aria-hidden="true" />
            </a>
          )}
          <form action={logout}>
            <button type="submit" className="flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-text" aria-label={t("Se déconnecter")} title={t("Se déconnecter")}>
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/**
 * Accueil Skydev (lanceur d'applications) : pas de barre latérale, une barre en haut avec la marque, l'entreprise,
 * les réglages, l'aide et le compte (déconnexion comprise).
 */
export function HomeTopBar({ brand, business, businesses, user, footer, supportUnread = 0, switcher = false }: Pick<Props, "brand" | "business" | "businesses" | "user" | "footer" | "supportUnread" | "switcher">) {
  const settings = footer.find((i) => i.href === "/app/reglages");
  const help = footer.find((i) => i.href === "/app/aide");
  const invite = footer.find((i) => i.href === "/app/parrainage");
  const t = useT();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);
  const row = "flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium text-text transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const iconBtn = "relative flex size-10 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text sm:w-auto sm:gap-2 sm:px-3 sm:text-sm sm:font-medium";
  return (
    <header className="edge-top sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2 sm:h-16 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-0">
        <Link href="/app" className="flex h-10 shrink-0 items-center rounded-lg px-1" aria-label={`${brand === "skydev" ? "Skydev" : "Branshee"}, ${t("Accueil").toLowerCase()}`}>
          <Brand brand={brand} small />
        </Link>
        <div className="hidden min-w-0 sm:block sm:w-60">
          <BusinessSwitcher current={business} all={businesses} brand={brand} />
        </div>
        {/* Téléphone : juste le logo et un menu ; tout le reste (entreprise, réglages, compte…) est dedans. */}
        <button type="button" onClick={() => setMenu(true)} className="-mr-2 ml-auto flex size-11 items-center justify-center rounded-lg text-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent sm:hidden" aria-label={t("Ouvrir le menu")} aria-expanded={menu}>
          <Menu className="size-6" aria-hidden="true" />
          {supportUnread ? <span className="absolute top-2 right-2 size-2 rounded-full bg-accent" aria-hidden="true" /> : null}
        </button>
        <nav className="ml-auto hidden items-center gap-1 sm:flex" aria-label={t("Compte")}>
          {switcher ? <button type="button" onClick={openSwitcher} className={iconBtn} aria-label={t("Aller à une application (Ctrl+K)")} title={t("Aller à une application (Ctrl+K)")}><Search className="size-5 sm:size-4" aria-hidden="true" /><span className="hidden whitespace-nowrap 2xl:inline">{t("Aller à…")}</span></button> : null}
          {invite ? (
            <Link href={invite.href} className="flex h-10 items-center gap-2 rounded-lg bg-accent-soft px-3 text-sm font-medium text-accent-soft-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" aria-label={t("Parrainage : 1 mois offert par professionnel invité")}>
              <Gift className="size-4" aria-hidden="true" /><span className="hidden whitespace-nowrap sm:inline">{t("1 mois offert")}</span>
            </Link>
          ) : null}
          {user.isSuperadmin ? <Link href="/admin" className={iconBtn} aria-label={t("Administration de la plateforme")}><Shield className="size-5 sm:size-4" aria-hidden="true" /><span className="hidden lg:inline">Admin</span></Link> : null}
          {brand !== "skydev" ? <NotificationBell /> : null}
          {settings ? <Link href={settings.href} className={iconBtn} aria-label={t("Réglages")}><Settings className="size-5 sm:size-4" aria-hidden="true" /><span className="hidden sm:inline">{t("Réglages")}</span></Link> : null}
          {help ? (
            <Link href={help.href} className={iconBtn} aria-label={supportUnread ? t("Aide et support, {n} message(s) non lu(s)", { n: supportUnread }) : t("Aide et support")}>
              <LifeBuoy className="size-5 sm:size-4" aria-hidden="true" /><span className="hidden whitespace-nowrap lg:inline">{t("Aide")}</span>
              {supportUnread ? <span className="absolute top-1 right-1 size-2 rounded-full bg-accent sm:static sm:size-auto sm:px-1.5 sm:text-[11px] sm:leading-5 sm:font-semibold sm:text-accent-foreground" aria-hidden="true">{supportUnread}</span> : null}
            </Link>
          ) : null}
          <Link href="/app/compte" className="flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-surface-muted" aria-label={t("Mon compte")} title={user.email}>
            <Avatar name={user.name} src={user.avatarUrl} size="sm" />
            <span className="hidden max-w-32 truncate text-sm font-medium lg:block">{user.name}</span>
          </Link>
          <form action={logout}>
            <button type="submit" className="flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-text" aria-label={t("Se déconnecter")} title={t("Se déconnecter")}>
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </form>
        </nav>
      </div>
      {/* Portail : le header (sticky, z-30) enfermerait le menu sous le bouton Assistance. */}
      {menu ? createPortal(
        <div className="fixed inset-0 z-[80] sm:hidden" role="dialog" aria-modal="true" aria-label={t("Menu")}>
          <button type="button" className="absolute inset-0 bg-black/30" onClick={() => setMenu(false)} aria-label={t("Fermer le menu")} />
          <div className="absolute inset-y-0 right-0 flex w-80 max-w-[88vw] flex-col overflow-y-auto overscroll-contain bg-surface p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <Brand brand={brand} small />
              <button type="button" onClick={() => setMenu(false)} className="-mr-2 flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-muted" aria-label={t("Fermer le menu")}><X className="size-5" aria-hidden="true" /></button>
            </div>
            <BusinessSwitcher current={business} all={businesses} brand={brand} />
            <nav className="mt-4 flex flex-col gap-1" aria-label={t("Compte")} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setMenu(false); }}>
              {switcher ? <button type="button" onClick={() => { setMenu(false); openSwitcher(); }} className={row}><Search className="size-5 text-muted" aria-hidden="true" />{t("Aller à une application")}</button> : null}
              {settings ? <Link href={settings.href} className={row}><Settings className="size-5 text-muted" aria-hidden="true" />{t("Réglages")}</Link> : null}
              {help ? <Link href={help.href} className={row}><LifeBuoy className="size-5 text-muted" aria-hidden="true" />{t("Aide et support")}{supportUnread ? <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] leading-5 font-semibold text-accent-foreground">{supportUnread}</span> : null}</Link> : null}
              {invite ? <Link href={invite.href} className={row}><Gift className="size-5 text-accent" aria-hidden="true" />{t("1 mois offert par professionnel invité")}</Link> : null}
              {user.isSuperadmin ? <Link href="/admin" className={row}><Shield className="size-5 text-muted" aria-hidden="true" />{t("Administration de la plateforme")}</Link> : null}
            </nav>
            <div className="mt-auto border-t border-border pt-3">
              <Link href="/app/compte" onClick={() => setMenu(false)} className={row}>
                <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                <span className="min-w-0"><span className="block truncate">{user.name}</span><span className="block truncate text-xs font-normal text-muted">{t("Mon compte")}</span></span>
              </Link>
              <form action={logout}>
                <button type="submit" className={cn(row, "w-full text-danger")}><LogOut className="size-5" aria-hidden="true" />{t("Se déconnecter")}</button>
              </form>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </header>
  );
}

export function Sidebar(props: Props) {
  const pathname = useSpacePath();
  // Le tiroir mobile est lié à la page où il a été ouvert : il se ferme automatiquement en changeant de page.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const setOpen = (value: boolean) => setOpenedOn(value ? pathname : null);
  const t = useT();
  // Échap ferme le tiroir.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenedOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {/* Barre du haut — mobile uniquement */}
      <div className="edge-top sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface px-4 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} className="-ml-2 flex size-11 items-center justify-center rounded-lg text-text hover:bg-surface-muted" aria-label={t("Ouvrir le menu")}>
          <Menu className="size-5" aria-hidden="true" />
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{props.business.name}</span>
        {props.brand !== "skydev" ? <NotificationBell className="size-11" /> : null}
        {props.switcher ? <button type="button" onClick={openSwitcher} className="-mr-2 flex size-11 items-center justify-center rounded-lg text-text hover:bg-surface-muted" aria-label={t("Aller à une application")}><Search className="size-5" aria-hidden="true" /></button> : null}
      </div>

      {/* Tiroir mobile */}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={t("Menu")}>
          <button type="button" className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} aria-label={t("Fermer le menu")} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto overscroll-contain bg-surface shadow-xl">
            <button type="button" onClick={() => setOpen(false)} className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-muted" aria-label={t("Fermer le menu")}>
              <X className="size-5" aria-hidden="true" />
            </button>
            <SidebarContent {...props} pathname={pathname} drawer />
          </div>
        </div>
      ) : null}

      {/* Colonne fixe — ordinateur */}
      <aside className="edge-top fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-border bg-surface lg:block">
        <SidebarContent {...props} pathname={pathname} />
      </aside>
    </>
  );
}
