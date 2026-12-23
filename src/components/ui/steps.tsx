"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

/** Avancement d'un parcours. Une étape déjà atteinte se rouvre d'un clic ; les suivantes attendent leur tour. */
export function Steps({ labels, current, reached, onGo, label }: { labels: string[]; current: number; reached: number; onGo: (i: number) => void; label: string }) {
  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(min-content, 1fr))` }} aria-label={label}>
      {labels.map((l, i) => (
        <li key={l} aria-current={i === current ? "step" : undefined}>
          <button type="button" disabled={i > reached} onClick={() => onGo(i)} className={cn("block min-h-11 w-full rounded-lg text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent enabled:cursor-pointer enabled:hover:text-text", i === current ? "font-semibold text-text" : "text-muted")}>
            <span className={cn("block h-1.5 rounded-full transition-colors", i <= current ? "bg-accent" : "bg-border")} aria-hidden="true" />
            <span className="mt-2 flex items-center gap-1 text-sm">{i < current ? <Check className="hidden size-4 shrink-0 text-accent sm:block" aria-hidden="true" /> : null}{l}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
