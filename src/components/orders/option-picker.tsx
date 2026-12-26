"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { priceSelection } from "@/lib/product-options";
import type { MenuItemView } from "@/server/orders";

export type PickerTexts = { required: string; optional: string; upTo: string; add: string; close: string };

/** Taille, sauces, suppléments d'un plat. Le bouton reste éteint tant qu'un choix obligatoire manque. */
export function OptionPicker({ item, eur, tx, onAdd, onClose }: { item: MenuItemView; eur: (c: number) => string; tx: PickerTexts; onAdd: (choices: string[]) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const sel = priceSelection(item.options, picked);
  const extra = item.options.flatMap((g) => g.choices).filter((c) => picked.includes(c.id)).reduce((a, c) => a + c.priceCents, 0);
  const toggle = (g: MenuItemView["options"][number], id: string) =>
    setPicked((p) => {
      if (p.includes(id)) return p.filter((x) => x !== id);
      if (!g.multi) return [...p.filter((x) => !g.choices.some((c) => c.id === x)), id];
      return g.max && g.choices.filter((c) => p.includes(c.id)).length >= g.max ? p : [...p, id];
    });
  const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="opt-titre">
      <button type="button" tabIndex={-1} className="absolute inset-0 bg-black/40" aria-label={tx.close} onClick={onClose} />
      <div className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-xl sm:rounded-[28px]">
        <div className="flex items-start gap-4 p-5 sm:p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {item.photoUrl ? <img src={item.photoUrl} alt="" className="size-20 shrink-0 rounded-2xl object-cover" /> : null}
          <div className="min-w-0 flex-1"><h2 id="opt-titre" className="text-2xl font-bold tracking-tight break-words">{item.name}</h2>{item.description ? <p className="mt-1 text-base text-muted">{item.description}</p> : null}</div>
          <button type="button" autoFocus onClick={onClose} aria-label={tx.close} className={cn("flex size-12 shrink-0 items-center justify-center rounded-full bg-surface-muted", focus)}><X className="size-6" aria-hidden="true" /></button>
        </div>
        <div className="flex-1 space-y-7 overflow-y-auto px-5 pb-6 sm:px-6">
          {item.options.map((g) => (
            <fieldset key={g.id}>
              <legend className="text-lg font-semibold">{g.name} <span className="text-base font-normal text-muted">· {g.required ? tx.required : tx.optional}{g.multi && g.max ? ` · ${tx.upTo.replace("{n}", String(g.max))}` : ""}</span></legend>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {g.choices.map((c) => {
                  const on = picked.includes(c.id);
                  return (
                    <button key={c.id} type="button" role={g.multi ? "checkbox" : "radio"} aria-checked={on} onClick={() => toggle(g, c.id)} className={cn("flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 py-2 text-left text-lg transition-colors", focus, on ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong")}>
                      <span className={cn("flex size-7 shrink-0 items-center justify-center border-2", g.multi ? "rounded-lg" : "rounded-full", on ? "border-accent bg-accent text-accent-foreground" : "border-border-strong")} aria-hidden="true">{on ? <Check className="size-4" strokeWidth={3} /> : null}</span>
                      <span className="min-w-0 flex-1 font-medium break-words">{c.name}</span>
                      {c.priceCents ? <span className="shrink-0 text-muted tabular-nums">+ {eur(c.priceCents)}</span> : null}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="border-t border-border p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
          <button type="button" disabled={!sel} onClick={() => onAdd(picked)} className={cn("flex min-h-16 w-full items-center justify-between gap-4 rounded-full bg-accent px-7 text-xl font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-40", focus)}><span>{tx.add}</span><span className="tabular-nums">{eur(item.priceCents + extra)}</span></button>
        </div>
      </div>
    </div>
  );
}
