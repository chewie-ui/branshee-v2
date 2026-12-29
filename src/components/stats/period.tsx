"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { PERIODS, PERIOD_COOKIE, type PeriodId } from "@/lib/stats";

const keep = (id: PeriodId) => { document.cookie = `${PERIOD_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`; };

/** Choix de la période, gardé d'une rubrique à l'autre. */
export function PeriodPicker({ value, extra = "" }: { value: PeriodId; /** Autres choix de la page à garder dans l'adresse (« &qui=… »). */ extra?: string }) {
  const t = useT();
  const path = usePathname();
  return (
    <div className="inline-flex rounded-lg bg-surface-muted p-1" role="group" aria-label={t("Période")}>
      {PERIODS.map((p) => (
        <Link key={p.id} href={`${path}?p=${p.id}${extra}`} scroll={false} prefetch={false} onClick={() => keep(p.id)} aria-current={p.id === value ? "true" : undefined} className={cn("flex h-10 flex-1 items-center justify-center rounded-md px-3 text-base font-medium whitespace-nowrap transition-colors duration-150 sm:px-4", p.id === value ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{t(p.label)}</Link>
      ))}
    </div>
  );
}
