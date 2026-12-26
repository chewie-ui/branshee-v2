"use client";

import { useState, useTransition } from "react";
import { withdrawOrder } from "@/server/actions/order-withdrawal";

export type WithdrawTexts = { open: string; title: string; text: string; name: string; email: string; items: string; confirm: string; busy: string; back: string; retry: string; fields: string; closed: string };

/** Renoncer à une commande, en deux temps comme la loi le demande : la déclaration, puis sa confirmation. */
export function WithdrawForm({ token, initial, tx }: { token: string; initial: { name: string; email: string; items: string }; tx: WithdrawTexts }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<"retry" | "fields" | "closed" | null>(null);
  const [pending, start] = useTransition();
  const input = "mt-1 w-full rounded-2xl border border-border-strong bg-surface px-4 py-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const button = "inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60";
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={`${button} mt-5 w-full border border-border-strong hover:bg-surface-muted`}>{tx.open}</button>;
  return (
    <form
      className="mt-5 space-y-4 rounded-2xl border border-border p-5 text-base"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.currentTarget));
        setError(null);
        start(async () => { const r = await withdrawOrder(token, fd).catch(() => ({ ok: false as const, error: "retry" as const })); if (!r.ok) setError(r.error); });
      }}
    >
      <div><h2 className="text-lg font-semibold">{tx.title}</h2><p className="mt-1 text-muted">{tx.text}</p></div>
      <label className="block font-medium">{tx.name}<input name="name" required maxLength={120} defaultValue={initial.name} autoComplete="name" className={input} /></label>
      <label className="block font-medium">{tx.email}<input name="email" type="email" required maxLength={200} defaultValue={initial.email} autoComplete="email" className={input} /></label>
      <label className="block font-medium">{tx.items}<textarea name="items" rows={2} maxLength={600} defaultValue={initial.items} className={input} /></label>
      {error ? <p className="text-danger" role="alert">{tx[error]}</p> : null}
      <div className="flex flex-wrap gap-3 max-sm:*:grow">
        <button type="submit" disabled={pending} className={`${button} bg-accent text-accent-foreground hover:bg-accent-hover`}>{pending ? tx.busy : tx.confirm}</button>
        <button type="button" disabled={pending} onClick={() => setOpen(false)} className={`${button} border border-border-strong hover:bg-surface-muted`}>{tx.back}</button>
      </div>
    </form>
  );
}
