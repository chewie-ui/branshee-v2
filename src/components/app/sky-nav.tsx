"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, House, Menu, Plus, Search, X, Settings } from "lucide-react";
import { openSwitcher } from "@/components/app/app-switcher";
import type { RecordNavData } from "@/components/app/record-nav";
import { SkySearch } from "@/components/app/sky-search";
import { useT } from "@/components/app-locale";
import { NAV_ICONS } from "@/components/app/nav-icons";
import { SkyBusinessMenu } from "@/components/app/sky-business-menu";
import { AppTile } from "@/components/apps/app-tile";
import { Brand } from "@/components/brand";
import { Avatar } from "@/components/ui/avatar";
import type { AppIcon as AppIconName } from "@/lib/apps";
import { cn } from "@/lib/cn";
import type { NavItem } from "@/lib/navigation";

/** Ce qu'on peut créer d'un clic, selon les applications et les droits de la personne. */
export type CreateItem = { app: string; icon: AppIconName; label: string; href: string };
type Biz = { id: string; name: string; businessType: string | null; alerts?: number };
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
      <div className="relative max-h-[85dvh] w-full overflow-y-auto rounded-t-[28px] bg-surface p-4 pb-[max(1rem,var(--bottom-edge))] shadow-2xl sm:max-w-md sm:rounded-[28px] sm:p-5">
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

const CreateButton = ({ className }: { className?: string }) => {
  const t = useT();
  return (
    <button type="button" onClick={openCreate} className={cn("inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-5 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover", FOCUS, className)}>
      <Plus className="size-5" aria-hidden="true" />{t("Créer")}
    </button>
  );
};

/** Largeur commune à la barre du haut et à toutes les pages, au centre : leurs bords tombent toujours l'un sous l'autre. */
export const SKY_WIDTH = "mx-auto w-full max-w-[88rem] px-4 sm:px-6 lg:px-8";

/**
 * Barre du haut, la même partout sur ordinateur : logo, entreprise, recherche, « Créer », compte.
 * Téléphone : seulement sur l'accueil et les réglages (dans une application, c'est SkyPhoneNav).
 */
export function SkyTopBar({ business, businesses, user, create, apps, setup = false, back, inApp = false }: { business: Biz; businesses: Biz[]; user: User; create: CreateItem[]; apps: ComponentProps<typeof SkySearch>["apps"]; setup?: boolean; back?: string | null; inApp?: boolean }) {
  const t = useT();
  const others = businesses.reduce((n, b) => n + (b.id === business.id ? 0 : (b.alerts ?? 0)), 0);
  return (
    <header className={cn("edge-top sticky top-0 z-30 bg-background print:hidden", inApp && "max-lg:hidden")}>
      <div className={cn(SKY_WIDTH, "flex h-16 items-center gap-4 lg:h-20")}>
        {back ? <Link href={back} className={cn("-ml-2 flex h-11 items-center gap-2 rounded-full pr-3 pl-2 text-base font-medium lg:hidden", FOCUS)}><ArrowLeft className="size-6" aria-hidden="true" />{t("Retour")}</Link> : null}
        <div className={cn("flex min-w-0 shrink-0 items-center gap-4 lg:max-w-72", businesses.length > 1 ? "xl:min-w-60" : "lg:min-w-60")}>
          <Link href="/app" className={cn("flex h-11 shrink-0 items-center rounded-lg", back && "max-lg:hidden", FOCUS)} aria-label={`Skydev, ${t("Accueil").toLowerCase()}`}><Brand brand="skydev" small /></Link>
          {businesses.length > 1 ? null : <span className="hidden min-w-0 truncate text-base text-muted lg:block">{business.name}</span>}
        </div>
        {businesses.length > 1 ? <div className="hidden max-w-80 shrink-0 lg:block"><SkyBusinessMenu current={business} all={businesses} floating /></div> : null}
        {setup ? <span className="flex-1" /> : <SkySearch apps={apps} create={create} />}
        {create.length && !setup ? <CreateButton className="hidden lg:inline-flex" /> : null}
        {/* Menu et réglages : la roue dentée dit ce qu'il y a derrière ; au survol, le bouton s'allume et la roue tourne. */}
        <Link href="/app/menu" className={cn("group flex h-12 shrink-0 items-center gap-2.5 rounded-full bg-surface p-1 pr-3.5 text-muted transition-[color,box-shadow] duration-150 hover:text-accent hover:shadow-md hover:ring-2 hover:ring-accent active:ring-accent-hover max-lg:ml-auto", FOCUS)} aria-label={t("Menu et réglages")} title={t("Menu et réglages")}>
          <span className="relative"><Avatar name={user.name} src={user.avatarUrl} size="md" className="size-10 text-sm" />{others ? <span className="absolute -top-1 -right-1 size-3.5 rounded-full bg-red-600 ring-2 ring-surface lg:hidden" aria-label={t("{n} en attente dans vos autres entreprises", { n: others })} /> : null}</span>
          <Settings className="size-5 transition-transform duration-300 group-hover:rotate-90 motion-reduce:transition-none motion-reduce:group-hover:rotate-0" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}

export type SkyNavGroup = { label: string | null; items: NavItem[] };
type OpenApp = { id: string; name: string; icon: AppIconName; href: string };

/** Ordinateur : les pages de l'application ouverte, dans une carte comme celles de la page. */
export function SkySidebar({ app, groups, extra = [], activeHref, badges, record = null }: { record?: RecordNavData | null; app: OpenApp; groups: SkyNavGroup[]; extra?: { href: string; label: string; icon: NavItem["icon"]; external?: boolean }[]; activeHref?: string; badges: Record<string, number> }) {
  const t = useT();
  const row = "flex min-h-10 items-center gap-3 rounded-xl px-3 text-base transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
  return (
    <aside className="sticky top-[calc(5rem+var(--top-edge))] hidden max-h-[calc(100dvh-6.5rem)] self-start overflow-y-auto rounded-[22px] bg-surface p-3 lg:block print:hidden">
      <Link href="/app" className={cn(row, "text-muted hover:bg-surface-muted hover:text-text")}><ArrowLeft className="size-5 shrink-0" aria-hidden="true" />{t("Mes applications")}</Link>
      <Link href={app.href} className="mt-1 mb-3 flex items-center gap-3 rounded-xl px-2 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"><AppTile id={app.id} icon={app.icon} size="sm" /><span className="min-w-0 leading-tight text-lg font-semibold tracking-tight">{app.name}</span></Link>
      <nav aria-label={app.name}>
        {groups.map((g) => (
          <div key={g.label ?? "pages"} className="mt-3 first:mt-0">
            {g.label ? <p className="mb-1 px-3 text-sm font-medium text-muted">{t(g.label)}</p> : null}
            <ul className="space-y-0.5">
              {g.items.map((n) => {
                const on = n.href === activeHref && !record, Icon = NAV_ICONS[n.icon], b = badges[n.href];
                return (
                  <li key={n.href}>
                    <Link href={n.href} aria-current={on ? "page" : undefined} className={cn(row, on ? "bg-surface-muted font-semibold text-text" : "font-medium text-muted hover:bg-surface-muted hover:text-text")}>
                      <Icon className={cn("size-5 shrink-0", on && "text-accent")} strokeWidth={1.75} aria-hidden="true" /><span className="min-w-0 py-1.5 leading-tight">{t(n.label)}</span>
                      {b ? <span className="ml-auto flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 text-sm font-bold text-white" aria-label={t("{n} en attente", { n: b })}>{b}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {record ? (
          <div data-tour="customer-tabs" className="mt-3 border-t border-border pt-3">
            {record.groups.map((g, k) => (
              <div key={g.label ?? k} className="mt-3 first:mt-0">
                {g.label ? <p className={cn("mb-1 px-3", k ? "text-sm font-medium text-muted" : "text-base font-semibold break-words")}>{g.label}</p> : null}
                <ul className="space-y-0.5">
                  {g.items.map((n) => {
                    const on = n.key === record.active, Icon = NAV_ICONS[n.icon];
                    return <li key={n.key}><Link href={n.href} prefetch={false} aria-current={on ? "page" : undefined} className={cn(row, on ? "bg-surface-muted font-semibold text-text" : "font-medium text-muted hover:bg-surface-muted hover:text-text")}><Icon className={cn("size-5 shrink-0", on && "text-accent")} strokeWidth={1.75} aria-hidden="true" /><span className="min-w-0 py-1.5 leading-tight">{n.label}</span></Link></li>;
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : null}
      </nav>
      {extra.length ? (
        <ul className="mt-3 space-y-0.5 border-t border-border pt-3">
          {extra.map((x) => { const Icon = NAV_ICONS[x.icon]; const c = cn(row, "font-medium text-muted hover:bg-surface-muted hover:text-text"); return <li key={x.href}>{x.external ? <a href={x.href} target="_blank" rel="noopener" className={c}><Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" /><span className="min-w-0 py-1.5 leading-tight">{x.label}</span></a> : <Link href={x.href} className={c}><Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" /><span className="min-w-0 py-1.5 leading-tight">{x.label}</span></Link>}</li>; })}
        </ul>
      ) : null}
    </aside>
  );
}

/** Téléphone, dans une application : son nom, puis ses pages à faire glisser. */
export function SkyPhoneNav({ app, items, activeHref, badges, record = null }: { record?: RecordNavData | null; app: OpenApp; items: NavItem[]; activeHref?: string; badges: Record<string, number> }) {
  const t = useT();
  const row = useRef<HTMLElement>(null);
  // La page ouverte est toujours visible dans la rangée.
  useEffect(() => { const el = row.current, a = el?.querySelector<HTMLElement>("[aria-current=page]"); if (el && a) el.scrollLeft = a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2; }, [activeHref, record?.active]);
  return (
    <div data-app-nav className="edge-top sticky top-0 z-30 bg-background lg:hidden print:hidden">
      <div className="flex h-16 items-center gap-3 px-3">
        <Link href={record?.back.href ?? "/app"} className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", FOCUS)} aria-label={record?.back.label ?? t("Mes applications")}><ArrowLeft className="size-6" aria-hidden="true" /></Link>
        {record ? <p className="flex min-w-0 items-center gap-3 text-lg leading-tight font-semibold tracking-tight"><Avatar name={record.name} size="md" /><span className="min-w-0 break-words">{record.name}</span></p> : <Link href={app.href} className={cn("flex min-w-0 items-center gap-3 rounded-xl", FOCUS)}><AppTile id={app.id} icon={app.icon} size="sm" /><span className="min-w-0 text-lg leading-tight font-semibold tracking-tight">{app.name}</span></Link>}
      </div>
      {/* Fiche ouverte : ses rubriques remplacent les pages de l'application ; la flèche ramène à la liste. */}
      {record ? (
        <nav ref={row} data-tour="customer-tabs" aria-label={record.name} className="relative flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {record.groups.flatMap((g) => g.items).map((n) => { const on = n.key === record.active; return <Link key={n.key} href={n.href} prefetch={false} aria-current={on ? "page" : undefined} className={cn("flex h-11 shrink-0 items-center rounded-full px-4 text-base font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", on ? "bg-text text-background" : "bg-surface text-muted")}>{n.label}</Link>; })}
        </nav>
      ) : items.length > 1 ? (
        <nav ref={row} aria-label={app.name} className="relative flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((n) => {
            const on = n.href === activeHref, b = badges[n.href];
            return <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={cn("flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-base font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", on ? "bg-text text-background" : "bg-surface text-muted")}>{t(n.label)}{b ? <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 text-sm font-bold text-white" aria-label={t("{n} en attente", { n: b })}>{b}</span> : null}</Link>;
          })}
        </nav>
      ) : null}
    </div>
  );
}

/** Téléphone et tablette : quatre boutons toujours au même endroit, dans une barre qui flotte au-dessus de la page. */
export function SkyBottomBar({ pathname, canCreate, menuAlerts = 0 }: { pathname: string; canCreate: boolean; menuAlerts?: number }) {
  const t = useT();
  const count = canCreate ? 4 : 3;
  const at = pathname === "/app" ? 0 : pathname === "/app/menu" ? count - 1 : -1;
  const item = (on: boolean) => cn(
    "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[13px] font-medium transition-[background-color,transform] duration-200 select-none active:scale-95 active:bg-text/8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
    on ? "font-semibold text-text" : "text-muted",
  );
  return (
    <nav data-bottombar aria-label={t("Navigation principale")} className="pointer-events-none fixed inset-x-0 bottom-0 z-40 h-(--bottombar) px-4 pt-2 lg:hidden print:hidden">
      <div className="pointer-events-auto relative mx-auto flex max-w-md gap-1 rounded-full border border-border bg-surface/85 p-1 shadow-[0_6px_28px_rgb(0_0_0/0.14)] backdrop-blur-xl">
        {/* La bulle de la page ouverte glisse d'un bouton à l'autre. */}
        <span aria-hidden="true" className={cn("absolute inset-y-1 left-1 rounded-full bg-text/8 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none", at < 0 && "opacity-0")} style={{ width: `calc((100% - ${(count + 1) * 0.25}rem) / ${count})`, transform: `translateX(calc(${Math.max(0, at)} * (100% + 0.25rem)))` }} />
        <Link href="/app" aria-current={pathname === "/app" ? "page" : undefined} className={item(pathname === "/app")}><House className="size-6" aria-hidden="true" />{t("Accueil")}</Link>
        <button type="button" onClick={openSwitcher} className={item(false)}><Search className="size-6" aria-hidden="true" />{t("Chercher")}</button>
        {canCreate ? <button type="button" onClick={openCreate} className={item(false)}><Plus className="size-6" aria-hidden="true" />{t("Créer")}</button> : null}
        <Link href="/app/menu" aria-current={pathname === "/app/menu" ? "page" : undefined} className={item(pathname === "/app/menu")}><span className="relative"><Menu className="size-6" aria-hidden="true" />{menuAlerts ? <span className="absolute -top-1.5 -right-2.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold text-white ring-2 ring-surface" aria-label={t("{n} en attente dans vos autres entreprises", { n: menuAlerts })}>{menuAlerts > 99 ? "99+" : menuAlerts}</span> : null}</span>{t("Menu")}</Link>
      </div>
    </nav>
  );
}
