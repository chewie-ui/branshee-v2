"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Palette } from "lucide-react";
import { setDemoDesign } from "@/server/actions/demo-design";

/** Aperçu prospect : 4 designs à essayer en 1 clic, puis « Personnaliser à votre manière ». */
export function DesignPicker({ businessId, designs, current, customizeHref }: { businessId: string; designs: { key: string; name: string; swatch: [string, string] }[]; current: string | null; customizeHref: string | null }) {
  const [sel, setSel] = useState(current);
  const [pending, start] = useTransition();
  const router = useRouter();
  const pick = (key: string) => {
    setSel(key);
    start(async () => { if ((await setDemoDesign(businessId, key)).ok) router.refresh(); });
  };
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      <span className="text-xs font-semibold tracking-wide text-muted uppercase">Essayer un design</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Design de la page">
        {designs.map((d) => (
          <button key={d.key} type="button" role="radio" aria-checked={sel === d.key} disabled={pending} onClick={() => pick(d.key)} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait ${sel === d.key ? "border-text bg-text text-background" : "border-border-strong bg-surface hover:bg-surface-muted"}`}>
            <span className="relative size-4 overflow-hidden rounded-full border border-black/10" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${d.swatch[0]} 50%, ${d.swatch[1]} 50%)` }} />
            {d.name}
            {sel === d.key ? <Check className="size-3.5" aria-hidden="true" /> : null}
          </button>
        ))}
      </div>
      {customizeHref ? (
        <a href={customizeHref} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <Palette className="size-3.5" aria-hidden="true" />Personnaliser à votre manière
        </a>
      ) : null}
    </div>
  );
}
