"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, House, LayoutGrid, Menu, Plus, Search, X } from "lucide-react";
import { openSwitcher } from "@/components/app/app-switcher";
import { useT } from "@/components/app-locale";
import { NAV_ICONS } from "@/components/app/nav-icons";
import { BusinessSwitcher } from "@/components/app/sidebar";
import { AppTile } from "@/components/apps/app-tile";
import { Brand } from "@/components/brand";
import { Avatar } from "@/components/ui/avatar";
import type { AppIcon as AppIconName } from "@/lib/apps";
import { cn } from "@/lib/cn";
import type { NavItem } from "@/lib/navigation";

/** Ce qu'on peut créer d'un clic, selon les apps et les droits de la personne. */
export type CreateItem = { app: string; icon: AppIconName; label: string; href: string };
type Biz = { id: string; name: string; businessType: string | null };
type User = { name: string; email: string; avatarUrl: string | null };

const openCreate = () => window.dispatchEvent(new Event("sky:create"));
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Fenêtre « Créer » : de grandes lignes, une par chose à créer. En bas de l'écran sur téléphone, au centre sur ordinateur. */
export function CreateSheet({ items }: { items: CreateItem[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const back = useRef<HTMLElement | null>(null);
  const first = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const show = () => { back.current = document.activeElement as HTMLElement | null; setOpen(true); };
    window.addEventListener("sky:create", show);
    return () => window.removeEventListener("sky:create", show);
  }, []);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); back.current?.focus?.(); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={t("Créer")}>
      <button type="button" tabIndex={-1} className="absolute inset-0 bg-black/45" onClick={() => setOpen(false)} aria-label={t("Fermer")} />
      <div className="relative max-h-[85dvh] w-full overflow-y-auto rounded-t-[28px] bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-[28px] sm:p-5">
        <div className="mb-1 flex items-center justify-between pl-2">
          <h2 className="text-xl font-semibold tracking-tight">{t("Créer")}</h2>
          <button type="button" onClick={() => setOpen(false)} className={cn("flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface-muted hover:text-text", FOCUS)} aria-label={t("Fermer")}><X className="size-6" aria-hidden="true" /></button>
        </div>
        <ul>
          {items.map((i, n) => (
            <li key={i.href}>
              <Link ref={n ? undefined : first} href={i.href} onClick={() => setOpen(false)} className={cn("flex min-h-16 items-center gap-4 rounded-2xl px-2 py-2 text-[17px] font-medium transition-colors hover:bg-surface-muted", FOCUS)}>
                <AppTile id={i.app} icon={i.icon} size="md" />{i.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}

function SearchPill({ className }: { className?: string }) {
  const t = useT();
  return (
    <button type="button" onClick={openSwitcher} className={cn("flex h-12 items-center gap-3 rounded-full bg-surface px-5 text-base text-muted transition-colors duration-150 hover:text-text", FOCUS, className)}>
      <Search className="size-5 shrink-0" aria-hidden="true" /><span className="truncate">{t("Chercher")}</span>
    </button>
  );
}

const CreateButton = ({ className }: { className?: string }) => {
  const t = useT();
  return (
    <button type="button" onClick={openCreate} className={cn("inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-5 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover", FOCUS, className)}>
      <Plus className="size-5" aria-hidden="true" />{t("Créer")}
    </button>
  );
};

/** Barre du haut de l'accueil et des réglages. Téléphone : le logo (ou un retour) et la photo, rien d'autre. */
export function SkyTopBar({ business, businesses, user, canCreate, back }: { business: Biz; businesses: Biz[]; user: User; canCreate: boolean; back?: string | null }) {
  const t = useT();
  return (
    <header className="edge-top sticky top-0 z-30 bg-background print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5 sm:px-6 lg:h-20 lg:px-8">
        {back ? <Link href={back} className={cn("-ml-2 flex h-11 items-center gap-2 rounded-full pr-3 pl-2 text-base font-medium lg:hidden", FOCUS)}><ArrowLeft className="size-6" aria-hidden="true" />{t("Retour")}</Link> : null}
        <Link href="/app" className={cn("flex h-11 shrink-0 items-center rounded-lg", back && "max-lg:hidden", FOCUS)} aria-label={`Skydev, ${t("Accueil").toLowerCase()}`}><Brand brand="skydev" small /></Link>
        {businesses.length > 1 ? <div className="hidden w-60 lg:block"><BusinessSwitcher current={business} all={businesses} brand="skydev" /></div> : <span className="hidden max-w-60 truncate text-base text-muted lg:block">{business.name}</span>}
        <SearchPill className="mx-auto hidden w-full max-w-md lg:flex" />
        {canCreate ? <CreateButton className="hidden lg:inline-flex" /> : null}
        <Link href="/app/menu" className={cn("shrink-0 rounded-full max-lg:ml-auto", FOCUS)} aria-label={t("Menu et réglages")}><Avatar name={user.name} src={user.avatarUrl} size="md" className="size-11 text-sm" /></Link>
      </div>
    </header>
  );
}

const linkCls = (active: boolean) => cn("flex min-h-12 items-center gap-3 rounded-2xl px-3.5 text-base font-medium transition-colors duration-150", FOCUS, active ? "bg-surface text-text" : "text-muted hover:bg-surface/60 hover:text-text");

/** Dans une app. Ordinateur : une colonne avec l'app ouverte et ses pages. Téléphone : son nom, puis ses pages à faire glisser. */
export function SkyAppNav({ app, activeHref, user, canCreate }: { app: { id: string; name: string; icon: AppIconName; href: string; nav: NavItem[] }; activeHref?: string; user: User; canCreate: boolean }) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  // Téléphone : la page ouverte est toujours visible dans la rangée.
  useEffect(() => { const el = row.current, a = el?.querySelector<HTMLElement>("[aria-current=page]"); if (el && a) el.scrollLeft = a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2; }, [activeHref]);
  return (
    <>
      <div className="edge-top sticky top-0 z-30 bg-background lg:hidden print:hidden">
        <div className="flex h-16 items-center gap-3 px-3">
          <Link href="/app" className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", FOCUS)} aria-label={t("Mes apps")}><ArrowLeft className="size-6" aria-hidden="true" /></Link>
          <Link href={app.href} className={cn("flex min-w-0 items-center gap-3 rounded-xl", FOCUS)}><AppTile id={app.id} icon={app.icon} size="sm" /><span className="truncate text-lg font-semibold tracking-tight">{app.name}</span></Link>
        </div>
        {app.nav.length > 1 ? (
          <nav ref={row} aria-label={app.name} className="relative flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {app.nav.map((n) => {
              const on = n.href === activeHref;
              return <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={cn("flex h-11 shrink-0 items-center rounded-full px-4 text-base font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", on ? "bg-text text-background" : "bg-surface text-muted")}>{t(n.label)}</Link>;
            })}
          </nav>
        ) : null}
      </div>
      <aside className="edge-top fixed inset-y-0 left-0 z-20 hidden w-64 flex-col gap-5 px-4 py-5 lg:flex print:hidden">
        <Link href="/app" className={cn("flex h-11 items-center rounded-lg px-2", FOCUS)} aria-label={`Skydev, ${t("Accueil").toLowerCase()}`}><Brand brand="skydev" small /></Link>
        <Link href="/app" className={linkCls(false)}><LayoutGrid className="size-5" aria-hidden="true" />{t("Mes apps")}</Link>
        <nav aria-label={app.name} className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-1">
          <Link href={app.href} className={cn("mb-3 flex items-center gap-3 rounded-2xl px-2", FOCUS)}><AppTile id={app.id} icon={app.icon} size="md" /><span className="min-w-0 truncate text-lg font-semibold tracking-tight">{app.name}</span></Link>
          <ul className="space-y-1">
            {app.nav.map((n) => {
              const on = n.href === activeHref, Icon = NAV_ICONS[n.icon];
              return <li key={n.href}><Link href={n.href} aria-current={on ? "page" : undefined} className={linkCls(on)}><Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" /><span className="truncate">{t(n.label)}</span></Link></li>;
            })}
          </ul>
        </nav>
        <div className="space-y-2">
          {canCreate ? <CreateButton className="w-full" /> : null}
          <SearchPill className="w-full" />
          <Link href="/app/menu" className={linkCls(false)}><Avatar name={user.name} src={user.avatarUrl} size="sm" /><span className="truncate">{t("Menu et réglages")}</span></Link>
        </div>
      </aside>
    </>
  );
}

/** Téléphone et tablette : quatre boutons toujours au même endroit. */
export function SkyBottomBar({ pathname, canCreate }: { pathname: string; canCreate: boolean }) {
  const t = useT();
  const item = "flex h-16 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[13px] font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
  const tone = (on: boolean) => (on ? "text-text" : "text-muted");
  return (
    <nav data-bottombar aria-label={t("Navigation principale")} className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
      <div className="mx-auto flex max-w-lg px-2">
        <Link href="/app" aria-current={pathname === "/app" ? "page" : undefined} className={cn(item, tone(pathname === "/app"))}><House className="size-6" aria-hidden="true" />{t("Accueil")}</Link>
        <button type="button" onClick={openSwitcher} className={cn(item, tone(false))}><Search className="size-6" aria-hidden="true" />{t("Chercher")}</button>
        {canCreate ? <button type="button" onClick={openCreate} className={cn(item, tone(false))}><Plus className="size-6" aria-hidden="true" />{t("Créer")}</button> : null}
        <Link href="/app/menu" aria-current={pathname === "/app/menu" ? "page" : undefined} className={cn(item, tone(pathname === "/app/menu"))}><Menu className="size-6" aria-hidden="true" />{t("Menu")}</Link>
      </div>
    </nav>
  );
}
