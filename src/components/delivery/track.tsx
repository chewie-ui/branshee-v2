"use client";

import { useEffect, useState } from "react";
import { Bike, Check, ChefHat, Phone, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { fill } from "@/i18n/public-pages";
import type { DeliveryTexts } from "@/i18n/delivery";
import { cn } from "@/lib/cn";
import type { DeliveryStage } from "@/lib/delivery";

export type TrackProps = { track: string; shop: string; slug: string; phone: string | null; number: number; mode: "delivery" | "pickup"; stage: DeliveryStage; eta: string | null; lines: { text: string; cents: number }[]; feeCents: number; totalCents: number; address: string | null; pay: "cash" | "card"; paid: boolean; tz: string; lang: string; intl: string; tx: DeliveryTexts };

/** Suivi de la commande par le client, actualisé automatiquement. */
export function DeliveryTrack(p: TrackProps) {
  const { tx } = p;
  const [live, setLive] = useState({ stage: p.stage, eta: p.eta });
  const over = live.stage === "served" || live.stage === "cancelled";
  useEffect(() => {
    if (over) return;
    const tick = async () => {
      if (document.hidden) return;
      try { const r = await fetch(`/api/commande/${p.track}`, { cache: "no-store" }); if (r.ok) { const j = await r.json(); setLive({ stage: j.stage, eta: j.eta }); } } catch {}
    };
    const id = setInterval(tick, 8000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [p.track, over]);
  const eur = (c: number) => new Intl.NumberFormat(p.intl, { style: "currency", currency: "EUR" }).format(c / 100);
  const home = p.mode === "delivery";
  const k = tx.track;
  const title = { new: k.new, preparing: k.preparing, ready: home ? k.readyD : k.readyP, out: k.out, served: home ? k.servedD : k.servedP, cancelled: k.cancelled }[live.stage];
  const at = home ? { new: 0, preparing: 1, ready: 1, out: 2, served: 3, cancelled: -1 }[live.stage] : { new: 0, preparing: 1, ready: 2, out: 2, served: 3, cancelled: -1 }[live.stage];
  const time = live.eta ? new Intl.DateTimeFormat(p.intl, { timeZone: p.tz, hour: "2-digit", minute: "2-digit" }).format(new Date(live.eta)) : null;
  const Icon = live.stage === "cancelled" ? X : live.stage === "out" ? Bike : live.stage === "preparing" ? ChefHat : Check;
  return (
    <main data-look="sky" data-shop className="min-h-dvh bg-background px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="rounded-[28px] bg-surface p-6 text-center sm:p-10" aria-live="polite">
          <span className={cn("mx-auto flex size-20 items-center justify-center rounded-full", live.stage === "cancelled" ? "bg-danger-soft text-danger" : live.stage === "served" ? "bg-success-soft text-success" : "bg-accent-soft text-accent")}><Icon className="size-10" aria-hidden="true" /></span>
          <p className="mt-5 text-lg text-muted">{p.shop} · {fill(k.title, { n: p.number })}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-balance sm:text-4xl">{title}</h1>
          <p className="mt-3 text-xl font-medium">{live.stage === "cancelled" ? k.cancelledText : over ? null : time ? fill(home ? k.expected : k.ready, { t: time }) : k.newText}</p>
          {at >= 0 ? <ol className="mt-8 grid grid-cols-4 gap-2" aria-label={k.progress}>{(home ? k.steps : k.stepsP).split("|").map((s, i) => <li key={s} aria-current={i === at ? "step" : undefined} className="space-y-2"><span className={cn("block h-2 rounded-full transition-colors duration-500", i <= at ? "bg-accent" : "bg-border")} /><span className={cn("block text-[15px] leading-tight sm:text-base", i <= at ? "font-semibold" : "text-muted")}>{s}</span></li>)}</ol> : null}
          {p.phone && !over ? <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="mt-8 inline-flex min-h-14 items-center gap-2.5 rounded-full bg-surface-muted px-7 py-3 text-lg font-semibold transition-colors hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><Phone className="size-5 shrink-0" aria-hidden="true" />{fill(k.call, { n: p.shop })}</a> : null}
        </section>
        <section className="rounded-[28px] bg-surface p-6 text-lg sm:p-8">
          <h2 className="text-xl font-bold tracking-tight">{tx.yourOrder}</h2>
          <ul className="mt-3 divide-y divide-border">{p.lines.map((l, i) => <li key={i} className="flex justify-between gap-4 py-3"><span className="min-w-0 break-words">{l.text}</span><span className="shrink-0 tabular-nums">{eur(l.cents)}</span></li>)}{home ? <li className="flex justify-between gap-4 py-3 text-muted"><span>{tx.fee}</span><span className="tabular-nums">{p.feeCents ? eur(p.feeCents) : tx.freeFee}</span></li> : null}</ul>
          <p className="flex justify-between gap-4 border-t border-border pt-4 text-xl font-bold"><span>{tx.total}</span><span className="tabular-nums">{eur(p.totalCents)}</span></p>
          {live.stage !== "cancelled" ? <p className="mt-2 text-muted">{p.paid ? k.paid : fill(k.pay, { when: home ? tx.atDoor : tx.atShop, how: p.pay === "card" ? tx.card.toLowerCase() : tx.cash.toLowerCase() })}</p> : null}
          {p.address ? <p className="mt-4 border-t border-border pt-4">{home ? p.address : fill(tx.collectAt, { a: p.address })}</p> : null}
        </section>
        <div className="flex flex-wrap items-center justify-between gap-4"><a href={`/livraison/${p.slug}?lang=${p.lang}`} className="inline-flex min-h-12 items-center rounded-full bg-surface px-6 text-base font-semibold transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">{k.again}</a><Brand brand="skydev" /></div>
      </div>
    </main>
  );
}
