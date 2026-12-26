"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, CalendarDays, Dumbbell, FileText, Gift, House, LogOut, Search, Settings, ShoppingBag, UserRound, type LucideIcon } from "lucide-react";
import { SKY_WIDTH } from "@/components/app/sky-nav";
import { Brand } from "@/components/brand";
import { Avatar } from "@/components/ui/avatar";
import { NotifBadge } from "@/components/ui/notif-badge";
import type { BrandId } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { useSpacePath } from "@/lib/use-space-path";
import { logout } from "@/server/actions/auth";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
type Item = { href: string; label: string; icon: LucideIcon; also?: string[]; /** Adresse des fiches de la rubrique, si ce n'est pas la sienne. */ sheet?: string };
const HOME = "/espace-client", ACCOUNT = "/espace-client/parametres";

/**
 * Espace client : la même enveloppe que l'espace professionnel (barre en haut, menu dans une carte, barre qui flotte sur téléphone),
 * avec seulement ce dont un client a besoin.
 */
export function ClientShell({ brand, user, pro, exercises, badges, children }: { brand: BrandId; user: { name: string; email: string; avatarUrl: string | null }; /** A aussi un espace professionnel. */ pro: boolean; exercises: boolean; badges: Record<string, number>; children: ReactNode }) {
  const path = useSpacePath(HOME);
  const items: Item[] = [
    { href: HOME, label: "Accueil", icon: House },
    { href: `${HOME}/rendez-vous`, label: "Rendez-vous", icon: CalendarDays },
    ...(exercises ? [{ href: `${HOME}/exercices`, label: "Exercices", icon: Dumbbell, sheet: `${HOME}/programme` }] : []),
    { href: `${HOME}/documents`, label: "Documents et factures", icon: FileText },
    { href: `${HOME}/commandes`, label: "Commandes", icon: ShoppingBag },
    { href: `${HOME}/fidelite`, label: "Fidélité", icon: Gift, sheet: `${HOME}/carte` },
  ];
  const account: Item = { href: ACCOUNT, label: "Réglages", icon: Settings, also: [`${HOME}/personnalisation`] };
  const inside = (i: Item) => i.href !== HOME && path.startsWith(`${i.sheet ?? i.href}/`);
  const on = (i: Item) => path === i.href || inside(i) || !!i.also?.includes(path);
  const row = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-base transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
  const link = (i: Item) => (
    <li key={i.href}>
      <Link href={i.href} aria-current={on(i) ? "page" : undefined} className={cn(row, on(i) ? "bg-surface-muted font-semibold text-text" : "font-medium text-muted hover:bg-surface-muted hover:text-text")}>
        <i.icon className={cn("size-5 shrink-0", on(i) && "text-accent")} strokeWidth={1.75} aria-hidden="true" /><span className="min-w-0 py-1.5 leading-tight">{i.label}</span>
        {badges[i.href] ? <NotifBadge n={badges[i.href]!} className="ml-auto" label={`${badges[i.href]} à voir`} /> : null}
      </Link>
    </li>
  );
  const home = path === HOME;
  // Rubrique : retour à l'accueil. Fiche ouverte (un rendez-vous, une commande) : retour à sa liste.
  const back = [...items, account].find(inside)?.href ?? HOME;
  return (
    <div data-look="sky" className="min-h-dvh">
      <header className="edge-top sticky top-0 z-30 bg-background print:hidden">
        <div className={cn(SKY_WIDTH, "flex h-16 items-center gap-4 lg:h-20")}>
          {home ? null : <Link href={back} className={cn("-ml-2 flex h-11 items-center gap-2 rounded-full pr-3 pl-2 text-base font-medium lg:hidden", FOCUS)}><ArrowLeft className="size-6" aria-hidden="true" />Retour</Link>}
          <div className={cn("flex shrink-0 items-center gap-4 lg:min-w-60", !home && "max-lg:hidden")}>
            <Link href={HOME} className={cn("flex h-11 items-center rounded-lg", FOCUS)} aria-label="Espace client, accueil"><Brand brand={brand} small /></Link>
            <span className="text-base text-muted">Espace client</span>
          </div>
          <form action="/annuaire" role="search" className="relative hidden min-w-0 flex-1 lg:block">
            <Search className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input type="search" name="q" aria-label="Trouver un professionnel" placeholder="Trouver un professionnel : coiffeur, kiné, nom" className={cn("h-12 w-full rounded-full bg-surface pr-5 pl-13 text-base placeholder:text-muted", FOCUS)} />
          </form>
          <Link href={ACCOUNT} className={cn("group flex h-12 shrink-0 items-center gap-2.5 rounded-full bg-surface p-1 pr-3.5 text-muted transition-[color,box-shadow] duration-150 hover:text-accent hover:shadow-md hover:ring-2 hover:ring-accent max-lg:ml-auto", FOCUS)} aria-label="Réglages de mon compte" title={user.email}>
            <Avatar name={user.name} src={user.avatarUrl} size="md" className="size-10 text-sm" />
            <Settings className="size-5 transition-transform duration-300 group-hover:rotate-90 motion-reduce:transition-none motion-reduce:group-hover:rotate-0" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>
      </header>
      <div className={cn(SKY_WIDTH, "pt-4 pb-10 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8 lg:pt-0 lg:pb-16")}>
        <aside className="sticky top-[calc(5rem+var(--top-edge))] hidden max-h-[calc(100dvh-6.5rem)] self-start overflow-y-auto rounded-[22px] bg-surface p-3 lg:block print:hidden">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- l'espace professionnel peut vivre sur une autre adresse : navigation complète */}
          {pro ? <a href="/app" className={cn(row, "mb-3 font-medium text-muted hover:bg-surface-muted hover:text-text")}><ArrowLeft className="size-5 shrink-0" aria-hidden="true" />Espace professionnel</a> : null}
          <nav aria-label="Espace client"><ul className="space-y-0.5">{items.map(link)}</ul></nav>
          <ul className="mt-3 space-y-0.5 border-t border-border pt-3">
            {link(account)}
            <li><form action={logout}><button type="submit" className={cn(row, "font-medium text-muted hover:bg-surface-muted hover:text-text")}><LogOut className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />Se déconnecter</button></form></li>
          </ul>
        </aside>
        <main className="min-w-0 lg:pt-2">{children}</main>
      </div>
      <BottomBar path={path} />
    </div>
  );
}

/** Téléphone : quatre boutons, toujours au même endroit (même barre que l'espace professionnel). */
function BottomBar({ path }: { path: string }) {
  const items: { href: string; label: string; icon: LucideIcon; on: boolean }[] = [
    { href: HOME, label: "Accueil", icon: House, on: path === HOME },
    { href: `${HOME}/rendez-vous`, label: "Rendez-vous", icon: CalendarDays, on: path.startsWith(`${HOME}/rendez-vous`) },
    { href: "/annuaire", label: "Chercher", icon: Search, on: false },
    { href: ACCOUNT, label: "Compte", icon: UserRound, on: path === ACCOUNT || path === `${HOME}/personnalisation` },
  ];
  const at = items.findIndex((i) => i.on);
  // Pas d'animation à l'arrivée sur la page, seulement en passant d'un bouton à l'autre.
  const [ready, setReady] = useState(false);
  useEffect(() => { const f = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(f); }, []);
  return (
    <nav data-bottombar aria-label="Navigation principale" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 h-(--bottombar) px-4 pt-2 lg:hidden print:hidden">
      <div className="pointer-events-auto relative mx-auto flex max-w-md gap-1 rounded-full border border-border bg-surface/85 p-1 shadow-[0_6px_28px_rgb(0_0_0/0.14)] backdrop-blur-xl">
        <span aria-hidden="true" className={cn("absolute inset-y-1 left-1 rounded-full bg-text/8 motion-reduce:transition-none", ready && "transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]", at < 0 && "opacity-0")} style={{ width: "calc((100% - 1.25rem) / 4)", transform: `translateX(calc(${Math.max(0, at)} * (100% + 0.25rem)))` }} />
        {items.map((i) => <Link key={i.href} href={i.href} aria-current={i.on ? "page" : undefined} className={cn("relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[13px] font-medium transition-[background-color,transform] duration-200 select-none active:scale-95 active:bg-text/8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", i.on ? "font-semibold text-text" : "text-muted")}><i.icon className="size-6" aria-hidden="true" />{i.label}</Link>)}
      </div>
    </nav>
  );
}
