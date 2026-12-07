"use client";

import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";
import { createOwnPage, type OwnPageState } from "@/server/actions/own-page";

/** Deux questions, un gros bouton : pensé pour quelqu'un qui n'est pas à l'aise avec l'informatique. */
export function OwnPageForm({ trades, needs }: { trades: { key: string; label: string }[]; needs: { key: string; label: string; hint: string }[] }) {
  const [state, action, pending] = useActionState<OwnPageState, FormData>(createOwnPage, undefined);
  const [t] = useState(() => Date.now());
  const field = "mt-2 block h-14 w-full rounded-xl border border-border-strong bg-surface px-4 text-lg text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="t" value={t} />
      <div className="absolute -left-[9999px]" aria-hidden="true"><label>Site web<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div>
        <label htmlFor="own-name" className="text-lg font-semibold">1. Votre nom, ou le nom de votre activité</label>
        <input id="own-name" name="name" required maxLength={60} defaultValue={state?.values?.name} autoComplete="organization" placeholder="Exemple : Salon Marie" className={field} />
      </div>
      <fieldset>
        <legend className="text-lg font-semibold">2. Ce que vous voulez faire</legend>
        <p className="mt-1 text-base text-muted">Cochez tout ce qui vous intéresse, autant que vous voulez.</p>
        <div className="mt-3 grid gap-2">
          {needs.map((n) => (
            <label key={n.key} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-border-strong bg-surface px-4 py-3 transition-colors duration-150 hover:border-accent has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent">
              <input type="checkbox" name="need" value={n.key} defaultChecked={state?.values?.needs.includes(n.key)} className="size-5 shrink-0 accent-[var(--color-accent)]" />
              <span><span className="block text-lg font-medium leading-tight">{n.label}</span><span className="block text-base text-muted">{n.hint}</span></span>
            </label>
          ))}
        </div>
        <label htmlFor="own-wish" className="mt-4 block text-base font-medium">Autre chose ? Écrivez-le ici (facultatif)</label>
        <input id="own-wish" name="wish" maxLength={200} defaultValue={state?.values?.wish} autoComplete="off" placeholder="Exemple : des bons cadeaux, un planning de cours…" className={field} />
      </fieldset>
      <div>
        <label htmlFor="own-trade" className="text-lg font-semibold">3. Votre métier</label>
        <select id="own-trade" name="trade" required defaultValue={state?.values?.trade ?? ""} className={field}>
          <option value="" disabled>Choisissez dans la liste</option>
          {trades.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </div>
      {state?.error ? <p className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-base text-danger" role="alert">{state.error}</p> : null}
      <button type="submit" disabled={pending} className="inline-flex min-h-16 w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 text-xl font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-70">
        {pending ? "Création de votre page…" : <>Voir ma page<ArrowRight className="size-6" aria-hidden="true" /></>}
      </button>
    </form>
  );
}
