"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, Check, Minus, Plus, TriangleAlert } from "lucide-react";
import { useAppLocale, useT } from "@/components/app-locale";
import { fileUrl } from "@/components/training/use-upload";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { parseQty, scaledQty, yieldText, type GuideItem, type GuideStep } from "@/lib/training";
import { markLearned } from "@/server/actions/training";

const ROUND = "flex size-12 shrink-0 items-center justify-center rounded-full border border-border-strong bg-surface transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40";

/** Quantités pour le nombre à préparer : « 12 pièces » et chaque grammage suit. */
export function Quantities({ qty, unit, items }: { qty: number | null; unit: string; items: GuideItem[] }) {
  const t = useT(), locale = useAppLocale();
  const [text, setText] = useState(qty ? String(qty).replace(".", ",") : "");
  const want = parseQty(text) || qty || 1;
  const move = (d: number) => { const step = qty && qty >= 1 ? qty : 1; setText(String(Math.max(step, Math.round((want + d * step) * 1000) / 1000)).replace(".", ",")); };
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-5 py-4">
        <h2 className="text-lg font-semibold">{t("Quantités")}</h2>
        {qty ? (
          <div className="flex items-center gap-2">
            <button type="button" className={ROUND} onClick={() => move(-1)} disabled={want <= qty} aria-label={t("Moins")}><Minus className="size-5" aria-hidden="true" /></button>
            <label className="flex items-baseline gap-2 text-lg font-semibold">
              <span className="sr-only">{t("Nombre à préparer")}</span>
              <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => setText(String(want).replace(".", ","))} onFocus={(e) => e.target.select()} className="h-12 w-20 rounded-lg border border-border-strong bg-surface text-center text-xl tabular-nums focus-visible:outline-2 focus-visible:outline-accent" />
              {yieldText(want, unit, locale).replace(/^[\d\s\u00a0\u202f.,]+/, "")}
            </label>
            <button type="button" className={ROUND} onClick={() => move(1)} aria-label={t("Plus")}><Plus className="size-5" aria-hidden="true" /></button>
          </div>
        ) : null}
      </div>
      <ul className="divide-y divide-border">
        {items.map((i, k) => <li key={k} className="flex items-baseline justify-between gap-4 px-5 py-3.5 text-lg"><span className="min-w-0 break-words">{i.name}</span><span className="shrink-0 font-semibold tabular-nums">{scaledQty(i, qty ? want / qty : 1, locale)}</span></li>)}
      </ul>
    </Card>
  );
}

export function StepList({ steps, access }: { steps: GuideStep[]; access?: string }) {
  const t = useT();
  return (
    <section>
      <h2 className="mb-4 text-lg font-semibold">{t("Étapes")}</h2>
      <ol className="space-y-6">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-base font-bold text-accent-foreground" aria-hidden="true">{i + 1}</span>
            <div className="min-w-0 flex-1 space-y-3 pt-1">
              {s.text ? <p className="text-lg leading-relaxed break-words whitespace-pre-line">{s.text}</p> : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.photo ? <img src={fileUrl(s.photo, access)} alt={t("Photo de l'étape {n}", { n: i + 1 })} loading="lazy" className="max-h-[28rem] w-full rounded-2xl bg-surface-muted object-contain" /> : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Tips({ text }: { text: string }) {
  const t = useT();
  return (
    <section className="rounded-2xl bg-warning-soft p-5 text-warning">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><TriangleAlert className="size-5" aria-hidden="true" />{t("À ne pas rater")}</h2>
      <p className="mt-2 text-lg leading-relaxed break-words whitespace-pre-line">{text}</p>
    </section>
  );
}

/** Fin de la fiche : la personne confirme, puis passe à la suivante. */
export function LearnedButton({ id, learned, next }: { id: string; learned: boolean; next: { id: string; title: string } | null }) {
  const t = useT();
  const [done, setDone] = useState(learned);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!done)
    return (
      <div>
        <Button className="h-14 w-full text-lg" loading={pending} icon={<Check className="size-6" aria-hidden="true" />} onClick={() => start(async () => { setError(null); const r = await markLearned(id).catch(() => ({ ok: false as const, error: t("Pas de connexion. Réessayez.") })); if (r.ok) setDone(true); else setError(t(r.error)); })}>{t("J'ai compris")}</Button>
        {error ? <p role="alert" className="mt-3 text-center text-danger">{error}</p> : null}
      </div>
    );
  return (
    <div className="space-y-3">
      <p role="status" className="flex items-center justify-center gap-2 rounded-2xl bg-success-soft p-4 text-lg font-semibold text-success"><Check className="size-6" aria-hidden="true" />{t("Fiche apprise")}</p>
      {next ? <Link href={`/app/formation/${next.id}`} className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-border-strong bg-surface px-5 py-3 text-lg font-medium transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><span className="min-w-0 break-words"><span className="text-muted">{t("Suivante")} : </span>{next.title}</span><ArrowRight className="size-5 shrink-0" aria-hidden="true" /></Link> : null}
    </div>
  );
}
