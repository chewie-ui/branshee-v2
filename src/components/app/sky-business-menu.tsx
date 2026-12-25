"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Plus, Settings2, UserPlus } from "lucide-react";
import { useBusinessAlerts } from "@/components/app/business-alerts";
import { NotifBadge } from "@/components/ui/notif-badge";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { switchBusiness } from "@/server/actions/business";

type Biz = { id: string; name: string; businessType: string | null };

const Initial = ({ name, active, small, round }: { name: string; active?: boolean; small?: boolean; round?: boolean }) => (
  <span className={cn("flex shrink-0 items-center justify-center font-semibold", small ? "size-8 rounded-[9px] text-sm" : "size-12 rounded-[14px] text-lg", active ? "bg-accent text-accent-foreground" : "bg-surface-muted text-text", round && "rounded-full")} aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
);

/**
 * L'entreprise ouverte, et le passage à une autre. Page « Menu » : la carte se déplie sur place, sans rien recouvrir.
 * `floating` (barre du haut) : la liste s'ouvre par-dessus la page.
 */
export function SkyBusinessMenu({ current, all, floating = false }: { current: Biz; all: Biz[]; floating?: boolean }) {
  const t = useT();
  const alerts = useBusinessAlerts();
  const badge = (n: number) => (n ? <NotifBadge n={n} label={t("{n} en attente", { n })} /> : null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), head = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); head.current?.focus(); } };
    const out = (e: PointerEvent) => { if (floating && !box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", out);
    return () => { window.removeEventListener("keydown", key); document.removeEventListener("pointerdown", out); };
  }, [open, floating]);
  const lead = cn("flex shrink-0 justify-center", floating ? "w-8" : "w-12");
  const row = "flex min-h-[60px] w-full items-center gap-4 px-4 text-left text-[17px] font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5";
  // Dans la page, l'entreprise ouverte est déjà sur la carte : on ne liste que les autres.
  const others = floating ? all : all.filter((b) => b.id !== current.id);
  const list = (
    <ul className="divide-y divide-border">
      {others.map((b) => (
        <li key={b.id}>
          <form action={switchBusiness.bind(null, b.id)}>
            <button type="submit" className={row} aria-current={b.id === current.id || undefined}>
              <span className={lead}><Initial name={b.name} small round={floating} active={b.id === current.id} /></span>
              <span className="min-w-0 flex-1 break-words">{b.name}</span>
              {badge(alerts.by[b.id] ?? 0)}
              {b.id === current.id ? <Check className="size-5 shrink-0 text-accent" aria-label={t("Actif")} /> : null}
            </button>
          </form>
        </li>
      ))}
      <li><Link href="/bienvenue?mode=creer" className={row}><span className={lead}><span className={cn("flex size-8 items-center justify-center border-2 border-dashed border-border-strong text-muted", floating ? "rounded-full" : "rounded-[9px]")}><Plus className="size-4" aria-hidden="true" /></span></span>{t("Ajouter une entreprise")}</Link></li>
      <li><Link href="/bienvenue?mode=rejoindre" className={row}><span className={cn(lead, "text-muted")}><UserPlus className="size-6" strokeWidth={1.75} aria-hidden="true" /></span>{t("Rejoindre une entreprise")}</Link></li>
      <li><Link href="/app/etablissements" className={row}><span className={cn(lead, "text-muted")}><Settings2 className="size-6" strokeWidth={1.75} aria-hidden="true" /></span>{t("Gérer mes entreprises")}</Link></li>
    </ul>
  );
  if (floating)
    return (
      <div ref={box} className="relative">
        <button ref={head} type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cn("group flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-full bg-surface pr-4 pl-2 text-left ring-accent transition-[box-shadow,scale] duration-150 hover:shadow-md hover:ring-2 active:scale-[0.98] motion-reduce:transition-none focus-visible:rounded-full! focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", open && "ring-2")}>
          <span className="shrink-0 transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100"><Initial name={current.name} active small round /></span><span className="min-w-0 flex-1 truncate text-base font-medium">{current.name}</span>
          <span className={cn("shrink-0 empty:hidden", open && "invisible")}>{badge(alerts.total)}</span>
          <ChevronDown className={cn("size-5 shrink-0 text-muted transition-[transform,color] duration-200 group-hover:text-accent", open ? "rotate-180" : "group-hover:translate-y-0.5 motion-reduce:group-hover:translate-y-0")} aria-hidden="true" />
        </button>
        {open ? <div className="animate-[win-fade_160ms_ease-out] motion-reduce:animate-none absolute top-full left-0 z-50 mt-2 max-h-[70dvh] w-80 overflow-y-auto rounded-[22px] border border-border bg-surface shadow-xl">{list}</div> : null}
      </div>
    );
  return (
    <div ref={box} className="overflow-hidden rounded-[22px] bg-surface">
      <button ref={head} type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cn("flex min-h-20 w-full items-center gap-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5", open ? "rounded-t-[22px]! rounded-b-none!" : "rounded-[22px]!")}>
        <Initial name={current.name} active />
        <span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{current.name}</span><span className="block truncate text-[15px] text-muted">{current.businessType || t("Votre entreprise")}</span></span>
        {all.length > 1 ? <span className="hidden text-base text-muted sm:block">{t("Changer")}</span> : null}
        {open ? null : badge(alerts.total)}
        <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} aria-hidden="true" />
      </button>
      {/* La hauteur s'ouvre en douceur ; repliée, la liste n'est pas atteignable au clavier. */}
      <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="min-h-0 overflow-hidden" inert={!open}><div className="border-t border-border">{list}</div></div>
      </div>
    </div>
  );
}
