"use client";

import { useState } from "react";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { intlLocale } from "@/lib/i18n/app";
import { fmtValue, type Unit } from "@/lib/stats";

export type Serie = { name: string; values: number[] };
const FILL = ["bg-accent", "bg-muted/55"];

/** Graphique en barres : une ou deux séries, détail au survol (ou au toucher), et le même tableau pour les lecteurs d'écran. */
export function Bars({ title, labels, names, series, unit, className }: { title: string; /** Sous les barres. */ labels: string[]; /** Dans la bulle (date complète). */ names?: string[]; series: Serie[]; unit: Unit; className?: string }) {
  const t = useT();
  const [on, setOn] = useState<number | null>(null);
  const f = (v: number) => fmtValue(v, unit, intlLocale(t.locale));
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const n = labels.length;
  const step = Math.ceil(n / 7);
  // Des dates (« 28 déc. ») ne tiennent qu'une sur deux sur un téléphone.
  const dense = n > 12 && labels[n - 1]!.length > 4;
  const full = (i: number) => names?.[i] ?? labels[i]!;
  return (
    <figure className={cn("min-w-0", className)}>
      {series.length > 1 ? (
        <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted" aria-hidden="true">
          {series.map((s, i) => <li key={s.name} className="flex items-center gap-2"><span className={cn("size-3 rounded", FILL[i])} />{s.name}</li>)}
        </ul>
      ) : null}
      <div className="relative" aria-hidden="true" onPointerLeave={() => setOn(null)}>
        <div className="flex h-48 border-b border-border pt-4">
          {labels.map((_, i) => (
            <div key={i} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)} className="-mt-4 flex min-w-0 flex-1 items-end justify-center gap-0.5 px-px pt-4 sm:px-0.5">
              {series.map((s, k) => (
                <div key={s.name} className={cn("min-w-0 flex-1 origin-bottom rounded-t transition-opacity duration-150 motion-safe:animate-[bar-rise_500ms_ease-out_backwards]", series.length > 1 ? "max-w-5" : "max-w-10", FILL[k], on !== null && on !== i && "opacity-35")} style={{ height: s.values[i]! > 0 ? `max(3px, ${(s.values[i]! / max) * 100}%)` : 0, animationDelay: `${Math.round((i / n) * 250)}ms` }} />
              ))}
            </div>
          ))}
        </div>
        {on !== null ? (
          <div className="pointer-events-none absolute -top-4 z-10 w-max max-w-56 rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm shadow-lg" style={{ left: `${((on + 0.5) / n) * 100}%`, transform: `translate(-${Math.round(((on + 0.5) / n) * 100)}%, -50%)` }}>
            <span className="block text-muted first-letter:uppercase">{full(on)}</span>
            {series.map((s, k) => <span key={s.name} className="flex items-center gap-2 font-semibold tabular-nums">{series.length > 1 ? <span className={cn("size-2.5 rounded-sm", FILL[k])} /> : null}{f(s.values[on]!)}{series.length > 1 ? <span className="font-normal text-muted">{s.name}</span> : null}</span>)}
          </div>
        ) : null}
        <div className="mt-2 flex text-sm text-muted">
          {labels.map((l, i) => <span key={i} className="relative h-5 min-w-0 flex-1">{(n - 1 - i) % step === 0 ? <span className={cn("absolute top-0 whitespace-nowrap", dense && ((n - 1 - i) / step) % 2 && "max-sm:hidden", n > 14 && i === n - 1 ? "right-0" : "left-1/2 -translate-x-1/2")}>{l}</span> : null}</span>)}
        </div>
      </div>
      {/* Un tableau ignore la largeur de 1 px de sr-only : il élargirait la page sur téléphone. */}
      <div className="sr-only"><table>
        <caption>{title}</caption>
        <thead><tr><th>{t("Période")}</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
        <tbody>{labels.map((_, i) => <tr key={i}><th>{full(i)}</th>{series.map((s) => <td key={s.name}>{f(s.values[i]!)}</td>)}</tr>)}</tbody>
      </table></div>
    </figure>
  );
}
