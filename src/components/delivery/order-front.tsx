"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bike, Check, MapPin, Minus, Plus, ShoppingBag } from "lucide-react";
import { Brand } from "@/components/brand";
import { OptionPicker } from "@/components/orders/option-picker";
import { fill } from "@/i18n/public-pages";
import type { DeliveryLang, DeliveryTexts } from "@/i18n/delivery";
import { cn } from "@/lib/cn";
import { MAX_QTY, cartKey, cartLine } from "@/lib/orders";
import { checkDeliveryAddress, placeDeliveryOrder } from "@/server/actions/delivery-order";
import type { MenuCategoryView, MenuItemView } from "@/server/orders";

type Address = { street: string; postalCode: string; city: string };
type Quote = { km: number; feeCents: number; minCents: number };
type Mode = "delivery" | "pickup";
export type FrontProps = {
  slug: string; name: string; photoUrl: string | null; phone: string | null; pickupAddress: string | null; seller: string; lang: DeliveryLang; intl: string; tx: DeliveryTexts;
  modes: Mode[]; pays: ("cash" | "card")[]; freeFromCents: number | null; paused: boolean;
  state: Record<Mode, { open: boolean; opensAt: string | null; slots: string[]; lead: number }>;
  categories: MenuCategoryView[]; items: MenuItemView[];
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const BIG = cn("inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full px-6 text-lg font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50", FOCUS);
const FIELD = "h-14 w-full rounded-2xl border border-border-strong bg-surface px-4 text-lg transition-colors placeholder:text-muted hover:border-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent/30";

/** Page de commande en ligne d'un établissement : carte, adresse, panier et coordonnées. Aucun compte à créer. */
export function OrderFront(p: FrontProps) {
  const { tx, slug } = p;
  const router = useRouter();
  const eur = (c: number) => new Intl.NumberFormat(p.intl, { style: "currency", currency: "EUR" }).format(c / 100);
  const KEY = `sky-livraison-${slug}`;
  const [cart, setCart] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<Mode>(p.modes[0] ?? "pickup");
  const [address, setAddress] = useState<Address>({ street: "", postalCode: "", city: "" });
  const [quote, setQuote] = useState<Quote | null>(null);
  const [step, setStep] = useState<"menu" | "checkout">("menu");
  const [opt, setOpt] = useState<MenuItemView | null>(null);
  const [who, setWho] = useState({ name: "", phone: "", email: "", detail: "", note: "" });
  const [slot, setSlot] = useState<string>("");
  const [pay, setPay] = useState(p.pays[0] ?? "cash");
  const [error, setError] = useState<string | null>(null);
  const [checking, check] = useTransition();
  const [sending, send] = useTransition();
  const loaded = useRef(false);

  // Panier gardé si la page est rechargée (navigateur du client seulement). Ni nom, ni adresse : le téléphone peut être partagé.
  useEffect(() => {
    try { const raw = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (raw && typeof raw === "object") setCart(raw); } catch {} // eslint-disable-line react-hooks/set-state-in-effect
    loaded.current = true;
  }, [KEY]);
  useEffect(() => { if (loaded.current) try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch {} }, [cart, KEY]);
  // Plats épuisés, horaires et pause : à jour toutes les minutes.
  useEffect(() => { const id = setInterval(() => { if (!document.hidden) router.refresh(); }, 60_000); return () => clearInterval(id); }, [router]);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  const byId = useMemo(() => new Map(p.items.map((i) => [i.id, i])), [p.items]);
  const lines = Object.entries(cart).flatMap(([key, qty]) => { const l = qty > 0 ? cartLine(key, byId) : null; return l ? [{ key, qty, ...l }] : []; });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const items = lines.reduce((a, l) => a + l.unitCents * l.qty, 0);
  const st = p.state[mode];
  const canOrder = !p.paused && p.modes.length > 0 && (st.open || st.slots.length > 0);
  const wanted = st.slots.includes(slot) ? slot : st.open ? "" : (st.slots[0] ?? "");
  const fee = mode === "delivery" && quote ? (p.freeFromCents != null && items >= p.freeFromCents ? 0 : quote.feeCents) : 0;
  const missing = mode === "delivery" && quote ? Math.max(0, quote.minCents - items) : 0;
  const add = (key: string, d: number) => setCart((c) => ({ ...c, [key]: Math.max(0, Math.min(MAX_QTY, (c[key] ?? 0) + d)) }));
  const groups = [...p.categories.map((c) => ({ id: c.id, name: c.name, items: p.items.filter((i) => i.categoryId === c.id) })), { id: "autres", name: p.categories.length ? tx.others : tx.menu, items: p.items.filter((i) => !p.categories.some((c) => c.id === i.categoryId)) }].filter((g) => g.items.length);

  const explain = (r: { code: keyof DeliveryTexts["err"]; km?: number; max?: number; min?: number }) => {
    const km = (n?: number) => new Intl.NumberFormat(p.intl, { maximumFractionDigits: 1 }).format(n ?? 0);
    return fill(tx.err[r.code] ?? tx.err.net, { km: km(r.km), max: km(r.max), n: eur(r.min ?? 0) });
  };
  const verify = () =>
    check(async () => {
      setError(null);
      const r = await checkDeliveryAddress(slug, address).catch(() => ({ ok: false as const, code: "net" as const }));
      if (r.ok) setQuote({ km: r.km, feeCents: r.feeCents, minCents: r.minCents });
      else { setQuote(null); setError(explain(r)); }
    });
  const order = () =>
    send(async () => {
      setError(null);
      const r = await placeDeliveryOrder({ slug, mode, lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, choices: l.choices })), address: mode === "delivery" ? address : null, detail: who.detail, name: who.name, phone: who.phone, email: who.email, note: who.note, slot: wanted || null, pay, locale: p.lang }).catch(() => ({ ok: false as const, code: "net" as const }));
      if (!r.ok) { setError(explain(r)); if (["dish", "slot", "closed", "paused"].includes(r.code)) router.refresh(); return; }
      try { localStorage.removeItem(KEY); } catch {}
      loaded.current = false;
      router.push(`/livraison/suivi/${r.track}?lang=${p.lang}`);
    });

  const stepper = (key: string, n: number, name: string) => (
    <span className="inline-flex shrink-0 items-center rounded-full bg-surface-muted">
      <button type="button" onClick={() => add(key, -1)} className={cn("flex size-12 items-center justify-center rounded-full transition-colors hover:bg-border", FOCUS)} aria-label={`${tx.minus} ${name}`}><Minus className="size-5" aria-hidden="true" /></button>
      <span className="w-7 text-center text-lg font-bold tabular-nums" aria-live="polite">{n}</span>
      <button type="button" onClick={() => add(key, 1)} disabled={n >= MAX_QTY} className={cn("flex size-12 items-center justify-center rounded-full transition-colors hover:bg-border disabled:opacity-40", FOCUS)} aria-label={`${tx.plus} ${name}`}><Plus className="size-5" aria-hidden="true" /></button>
    </span>
  );
  const alert = error ? <p className="rounded-2xl bg-danger-soft px-5 py-4 text-base text-danger" role="alert">{error}</p> : null;
  const box = (title: string, children: ReactNode) => <section className="rounded-[28px] bg-surface p-5 sm:p-7"><h2 className="mb-4 text-xl font-bold tracking-tight">{title}</h2>{children}</section>;

  const modeSwitch = p.modes.length > 1 ? (
    <div className="grid grid-cols-2 gap-1.5 rounded-full bg-surface p-1.5" role="group" aria-label={`${tx.delivery} / ${tx.pickup}`}>
      {p.modes.map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError(null); }} className={cn("inline-flex min-h-13 items-center justify-center gap-2.5 rounded-full px-4 text-lg font-semibold transition-colors", FOCUS, mode === m ? "bg-accent text-accent-foreground" : "hover:bg-surface-muted")}>{m === "delivery" ? <Bike className="size-5" aria-hidden="true" /> : <ShoppingBag className="size-5" aria-hidden="true" />}{m === "delivery" ? tx.delivery : tx.pickup}</button>)}
    </div>
  ) : null;

  const where = mode === "pickup" ? (
    p.pickupAddress ? <p className="flex items-start gap-3 rounded-[28px] bg-surface p-5 text-lg"><MapPin className="mt-0.5 size-6 shrink-0 text-accent" aria-hidden="true" />{fill(tx.collectAt, { a: p.pickupAddress })}</p> : null
  ) : quote ? (
    <div className="flex flex-wrap items-center gap-4 rounded-[28px] bg-surface p-5" role="status">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-6" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 basis-52"><p className="text-lg font-semibold">{tx.ok}</p><p className="text-base text-muted">{address.street}, {address.postalCode} {address.city}</p><p className="text-base text-muted">{fill(tx.okLine, { fee: quote.feeCents ? eur(quote.feeCents) : tx.freeFee, min: eur(quote.minCents) })}{p.freeFromCents != null && quote.feeCents ? ` · ${fill(tx.freeFrom, { n: eur(p.freeFromCents) })}` : ""}</p></div>
      <button type="button" onClick={() => setQuote(null)} className={cn("min-h-12 rounded-full bg-surface-muted px-5 text-base font-medium transition-colors hover:bg-border", FOCUS)}>{tx.change}</button>
    </div>
  ) : (
    <form className="rounded-[28px] bg-surface p-5 sm:p-7" onSubmit={(e) => { e.preventDefault(); verify(); }}>
      <h2 className="mb-4 text-xl font-bold tracking-tight">{tx.whereTitle}</h2>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1.4fr]">
        <input required className={FIELD} autoComplete="address-line1" aria-label={tx.street} placeholder={tx.street} value={address.street} maxLength={120} onChange={(e) => setAddress({ ...address, street: e.target.value })} />
        <input required className={FIELD} autoComplete="postal-code" inputMode="numeric" aria-label={tx.zip} placeholder={tx.zip} value={address.postalCode} maxLength={10} onChange={(e) => setAddress({ ...address, postalCode: e.target.value })} />
        <input required className={FIELD} autoComplete="address-level2" aria-label={tx.city} placeholder={tx.city} value={address.city} maxLength={80} onChange={(e) => setAddress({ ...address, city: e.target.value })} />
      </div>
      <button type="submit" disabled={checking} className={cn(BIG, "mt-4 w-full bg-text text-background hover:opacity-85 sm:w-auto")}><MapPin className="size-5" aria-hidden="true" />{checking ? tx.checking : tx.check}</button>
      {step === "menu" && error ? <div className="mt-4">{alert}</div> : null}
    </form>
  );

  const summary = (
    <>
      <ul className="divide-y divide-border">
        {lines.map((l) => (
          <li key={l.key} className="flex items-center gap-4 py-3.5">
            <span className="min-w-0 flex-1 text-lg font-medium break-words">{l.item.name}{l.label ? <span className="block text-base font-normal text-muted">{l.label}</span> : null}<span className="block text-base font-semibold tabular-nums">{eur(l.unitCents * l.qty)}</span></span>
            {stepper(l.key, l.qty, l.item.name)}
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1.5 border-t border-border pt-4 text-lg">
        {mode === "delivery" && quote ? <><div className="flex justify-between"><dt className="text-muted">{tx.items}</dt><dd className="tabular-nums">{eur(items)}</dd></div><div className="flex justify-between"><dt className="text-muted">{tx.fee}</dt><dd className="tabular-nums">{fee ? eur(fee) : tx.freeFee}</dd></div></> : null}
        <div className="flex justify-between text-xl font-bold"><dt>{tx.total}</dt><dd className="tabular-nums">{eur(items + fee)}</dd></div>
      </dl>
      {missing ? <p className="mt-4 rounded-2xl bg-warning-soft px-4 py-3 text-base text-warning">{fill(tx.missing, { n: eur(missing) })}</p> : null}
    </>
  );

  const status = p.paused ? tx.pausedTitle : st.open ? `${tx.open} · ${fill(tx.about, { n: st.lead })}` : st.opensAt ? `${tx.closed} · ${fill(tx.opensAt, { t: st.opensAt })}` : tx.closed;
  const head = (
    <header className="flex flex-wrap items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.photoUrl ? <img src={p.photoUrl} alt="" className="size-16 rounded-[20px] object-cover sm:size-20" /> : null}
      <div className="min-w-0 flex-1 basis-52"><h1 className="text-3xl font-bold tracking-tight break-words sm:text-4xl">{p.name}</h1><p className="mt-1 flex items-center gap-2 text-lg text-muted"><span className={cn("size-2.5 shrink-0 rounded-full", st.open && !p.paused ? "bg-success" : "bg-muted")} aria-hidden="true" />{status}</p></div>
      <nav className="flex gap-1" aria-label="Langue">{(["fr", "nl", "en"] as const).map((l) => <a key={l} href={`/livraison/${slug}?lang=${l}`} aria-current={p.lang === l ? "true" : undefined} lang={l} className={cn("flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-base font-medium uppercase transition-colors", FOCUS, p.lang === l ? "bg-text text-background" : "hover:bg-surface")}>{l}</a>)}</nav>
    </header>
  );
  const foot = <footer className="flex flex-wrap items-center justify-between gap-4 pt-6 text-base text-muted"><p className="max-w-prose">{fill(tx.soldBy, { n: p.seller })} · <a href={`/livraison/${slug}/conditions`} className="underline hover:text-text">{tx.termsLink}</a></p><Brand brand="skydev" /></footer>;

  if (step === "checkout" && count)
    return (
      <div data-look="sky" data-shop className="min-h-dvh bg-background">
        <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
          <button type="button" onClick={() => { setStep("menu"); setError(null); }} className={cn(BIG, "bg-surface hover:bg-surface-muted")}><ArrowLeft className="size-5" aria-hidden="true" />{tx.back}</button>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <div className="space-y-5">{modeSwitch}{where}{box(tx.yourOrder, summary)}</div>
            <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (mode === "delivery" && !quote) setError(tx.err.address); else order(); }}>
              {box(tx.you, <div className="space-y-3">
                <input required minLength={2} maxLength={60} className={FIELD} autoComplete="name" aria-label={tx.name} placeholder={tx.name} value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} />
                <input required type="tel" maxLength={30} className={FIELD} autoComplete="tel" aria-label={tx.phone} placeholder={tx.phone} value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} />
                <div><input required type="email" maxLength={200} className={FIELD} autoComplete="email" aria-label={tx.email} aria-describedby="lv-mail" placeholder={tx.email} value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} /><p id="lv-mail" className="mt-1.5 px-1 text-base text-muted">{tx.emailHint}</p></div>
                {mode === "delivery" ? <input maxLength={200} className={FIELD} aria-label={tx.detail} placeholder={tx.detail} value={who.detail} onChange={(e) => setWho({ ...who, detail: e.target.value })} /> : null}
                <textarea rows={2} maxLength={300} className={cn(FIELD, "h-auto py-3.5")} aria-label={tx.note} placeholder={tx.note} value={who.note} onChange={(e) => setWho({ ...who, note: e.target.value })} />
              </div>)}
              {box(tx.when, <select className={FIELD} aria-label={tx.when} value={wanted} onChange={(e) => setSlot(e.target.value)}>{st.open ? <option value="">{tx.asap}</option> : null}{st.slots.map((s) => <option key={s} value={s}>{s}</option>)}</select>)}
              {box(tx.pay, <div className="grid gap-3 sm:grid-cols-2">{p.pays.map((k) => <label key={k} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-4 text-lg font-medium transition-shadow has-focus-visible:outline-2 has-focus-visible:outline-accent", pay === k ? "bg-accent-soft ring-2 ring-accent" : "bg-surface-muted hover:ring-1 hover:ring-border-strong")}><input type="radio" name="pay" className="size-5" checked={pay === k} onChange={() => setPay(k)} /><span>{tx[k]} <span className="font-normal text-muted">{mode === "delivery" ? tx.atDoor : tx.atShop}</span></span></label>)}</div>)}
              {alert}
              {!canOrder ? <p className="rounded-2xl bg-warning-soft px-5 py-4 text-base text-warning">{p.paused ? tx.pausedText : tx.closedText}</p> : null}
              <button type="submit" disabled={sending || !canOrder || missing > 0 || (mode === "delivery" && !quote)} className={cn(BIG, "min-h-16 w-full bg-accent py-3 text-accent-foreground hover:bg-accent-hover")}>{sending ? tx.sending : `${tx.order} · ${eur(items + fee)}`}</button>
              <p className="text-center text-base text-muted">{tx.terms} <a href={`/livraison/${slug}/conditions`} target="_blank" rel="noopener" className="underline hover:text-text">{tx.termsLink}</a>.</p>
            </form>
          </div>
          {foot}
        </div>
      </div>
    );

  return (
    <div data-look="sky" data-shop className="min-h-dvh bg-background pb-28 lg:pb-0">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {head}
        {p.paused || !st.open ? <p className="rounded-2xl bg-warning-soft px-5 py-4 text-lg text-warning" role="status">{p.paused ? tx.pausedText : st.slots.length ? tx.laterText : tx.closedText}</p> : null}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-6">
            {modeSwitch}
            {p.modes.length ? where : null}
            {groups.length > 1 ? <nav aria-label={tx.sections} className="flex gap-2 overflow-x-auto pb-1">{groups.map((g) => <a key={g.id} href={`#r-${g.id}`} className={cn("inline-flex min-h-12 shrink-0 items-center rounded-full bg-surface px-5 text-base font-medium transition-colors hover:bg-surface-muted", FOCUS)}>{g.name}</a>)}</nav> : null}
            {!groups.length ? <p className="rounded-[28px] bg-surface p-8 text-center text-lg text-muted">{tx.empty}</p> : null}
            {groups.map((g) => (
              <section key={g.id} id={`r-${g.id}`} aria-labelledby={`h-${g.id}`} className="scroll-mt-4">
                <h2 id={`h-${g.id}`} className="mb-3 text-2xl font-bold tracking-tight">{g.name}</h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {g.items.map((it) => {
                    const n = lines.filter((l) => l.item.id === it.id).reduce((a, l) => a + l.qty, 0);
                    return (
                      <li key={it.id} className={cn("flex flex-col rounded-[24px] bg-surface p-4 transition-shadow", n ? "ring-2 ring-accent" : "")}>
                        <div className="flex flex-1 gap-4">
                          <div className="min-w-0 flex-1"><p className="text-lg font-semibold break-words">{it.name}</p>{it.description ? <p className="mt-0.5 text-base text-muted">{it.description}</p> : null}{it.tags ? <p className="mt-1 text-base text-muted">{it.tags}</p> : null}</div>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {it.photoUrl ? <img src={it.photoUrl} alt="" loading="lazy" className="size-24 shrink-0 rounded-[18px] object-cover" /> : null}
                        </div>
                        <div className="mt-3 flex min-h-12 items-center justify-between gap-3"><span className="text-lg font-bold tabular-nums">{eur(it.priceCents)}</span>{n && !it.options.length ? stepper(it.id, n, it.name) : <button type="button" onClick={() => (it.options.length ? setOpt(it) : add(it.id, 1))} className={cn("inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-5 text-base font-semibold text-accent-foreground transition-colors hover:bg-accent-hover", FOCUS)} aria-label={`${tx.add} ${it.name}`}><Plus className="size-5" aria-hidden="true" />{tx.add}{n ? ` (${n})` : ""}</button>}</div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          {count ? <aside className="sticky top-6 hidden max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-[28px] bg-surface p-6 lg:block"><h2 className="text-xl font-bold tracking-tight">{tx.yourOrder}</h2>{summary}<button type="button" onClick={() => { setStep("checkout"); setError(null); }} className={cn(BIG, "mt-5 w-full bg-accent text-accent-foreground hover:bg-accent-hover")}>{tx.go}</button></aside> : null}
        </div>
        {foot}
      </div>
      {count ? <div className="fixed inset-x-0 bottom-0 z-20 bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden"><button type="button" onClick={() => { setStep("checkout"); setError(null); }} className={cn(BIG, "min-h-16 w-full justify-between bg-accent text-accent-foreground hover:bg-accent-hover")}><span className="flex items-center gap-2.5"><ShoppingBag className="size-6" aria-hidden="true" />{tx.cart} ({count})</span><span className="tabular-nums">{eur(items)}</span></button></div> : null}
      {opt ? <OptionPicker key={opt.id} item={opt} eur={eur} tx={{ required: tx.required, optional: tx.optional, upTo: tx.upTo, add: tx.add, close: tx.close }} onClose={() => setOpt(null)} onAdd={(c) => { add(cartKey(opt.id, c), 1); setOpt(null); }} /> : null}
    </div>
  );
}
