"use client";

import { useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/components/app-locale";

/** Nouveau style : la recherche seule, et les autres filtres derrière « Filtres » (ouverts d'office si l'un d'eux sert). RDV et Branshee : tous visibles. */
export function MoreFilters({ active, big = false, children }: { active: number; /** Bouton rond, à côté d'une grande recherche. */ big?: boolean; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(active > 0);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cn("hidden items-center gap-2 bg-surface font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent sky:inline-flex", big ? "h-13! cursor-pointer rounded-full! px-6 text-[17px]" : "h-10 rounded-lg border border-border-strong px-4 text-sm")}>
        <SlidersHorizontal className="size-4" aria-hidden="true" />{t("Filtres")}{active ? <span className="rounded-full bg-accent px-1.5 text-xs text-accent-foreground">{active}</span> : null}
      </button>
      <div className={cn("contents", open ? "sky:flex sky:basis-full sky:flex-wrap sky:gap-2 sky:max-sm:grid sky:max-sm:grid-cols-2 sky:max-sm:[&_select]:w-full" : "sky:hidden")}>{children}</div>
    </>
  );
}
