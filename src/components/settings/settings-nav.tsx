"use client";

import Link from "next/link";
import { ArrowLeft, CreditCard, Globe, History, Palette, ReceiptText, Sparkles, Store, type LucideIcon } from "lucide-react";
import { useSpacePath } from "@/lib/use-space-path";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";

export const SETTINGS_SECTIONS = [
  { href: "/app/reglages/etablissement", label: "Établissement", ready: true },
  { href: "/app/reglages/reservation", label: "Règles de réservation", ready: true },
  { href: "/app/reglages/notifications", label: "Notifications", ready: true },
  { href: "/app/reglages/sms", label: "WhatsApp", ready: true },
  { href: "/app/reglages/paiements", label: "Paiements", ready: true },
  { href: "/app/reglages/integrations", label: "Intégrations", ready: true },
  { href: "/app/reglages/abonnement", label: "Abonnement", ready: true },
  { href: "/app/reglages/factures", label: "Factures et cartes", ready: true },
  { href: "/app/reglages/personnalisation", label: "Personnalisation", ready: true },
  { href: "/app/reglages/journal", label: "Journal d'activité", ready: true },
];

/** Barre latérale de Skydev, sur grand écran : une icône par rubrique, comme dans les applications. */
const ICONS: Record<string, LucideIcon> = { etablissement: Store, "site-connecte": Globe, assistant: Sparkles, abonnement: CreditCard, factures: ReceiptText, personnalisation: Palette, journal: History };

/** Téléphone : la rubrique ouverte est amenée au milieu de la barre. */
const showTab = (el: HTMLElement | null) => {
  const bar = el?.parentElement;
  if (el && bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.offsetWidth) / 2;
};

/** hide : sections masquées (Skydev : les réglages propres à une application sont dans l'application, ex. RDV › Réglages). */
/** allow : sections que ce membre peut ouvrir (calculé côté serveur selon son grade) ; absent = toutes. */
export function SettingsNav({ extra = [], hide = [], allow }: { extra?: { href: string; label: string }[]; hide?: string[]; allow?: string[] }) {
  const t = useT();
  const pathname = useSpacePath();
  const sections = [...SETTINGS_SECTIONS.slice(0, -4), ...extra.map((e) => ({ ...e, ready: true })), ...SETTINGS_SECTIONS.slice(-4)].filter((s) => !hide.includes(s.href) && (!allow || allow.includes(s.href) || extra.some((e) => e.href === s.href)));
  // Une seule rubrique : un onglet tout seul n'aide personne.
  if (sections.length < 2) return null;
  return (
    <nav aria-label={t("Sections des réglages")} className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:px-0 sky:[scrollbar-width:none] sky:lg:gap-0.5 sky:lg:rounded-[22px] sky:lg:bg-surface sky:lg:p-3">
      <Link href="/app" className="mb-3 hidden min-h-10 items-center gap-3 rounded-xl px-3 text-base text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sky:lg:flex"><ArrowLeft className="size-5 shrink-0" aria-hidden="true" />{t("Mes applications")}</Link>
      {sections.map((s) => {
        const on = pathname === s.href, Icon = ICONS[s.href.split("/").at(-1)!];
        return s.ready ? (
          <Link
            key={s.href}
            href={s.href}
            ref={on ? showTab : undefined}
            aria-current={on ? "page" : undefined}
            className={cn("rounded-lg px-3 py-2 text-sm sky:lg:gap-3 sky:lg:rounded-xl font-medium whitespace-nowrap transition-colors sky:flex sky:min-h-11 sky:items-center sky:text-base sky:max-lg:rounded-full sky:max-lg:px-4 sky:lg:min-h-10", on ? "bg-surface text-text shadow-sm ring-1 ring-border sky:shadow-none sky:ring-0 sky:max-lg:bg-text sky:max-lg:text-background sky:lg:bg-surface-muted sky:lg:font-semibold" : "text-muted hover:bg-surface hover:text-text sky:max-lg:bg-surface sky:lg:hover:bg-surface-muted")}
          >
            {Icon ? <Icon className={cn("hidden size-5 shrink-0 sky:lg:block", on && "text-accent")} strokeWidth={1.75} aria-hidden="true" /> : null}
            {t(s.label)}
          </Link>
        ) : (
          <span key={s.href} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap text-muted" aria-disabled="true">
            {t(s.label)}
            <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium">{t("Bientôt")}</span>
          </span>
        );
      })}
    </nav>
  );
}
