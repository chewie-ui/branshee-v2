"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Minus, Plus, ShoppingBag, Utensils } from "lucide-react";
import { Brand } from "@/components/brand";
import { OptionPicker } from "@/components/orders/option-picker";
import { KioskSetup } from "@/components/timeclock/kiosk-setup";
import { cn } from "@/lib/cn";
import { MAX_QTY, cartKey, cartLine } from "@/lib/orders";
import { placeKioskOrder } from "@/server/actions/table-order";
import type { MenuCategoryView, MenuItemView } from "@/server/orders";

const TX = {
  fr: { lang: "Français", hello: "Touchez pour commander", where: "Où mangez-vous ?", here: "Sur place", away: "À emporter", all: "Notre carte", others: "Autres", empty: "La carte est vide pour l'instant.", see: "Voir ma commande", mine: "Ma commande", nothing: "Votre commande est vide.", more: "Ajouter un article", total: "Total", send: "Commander", sending: "Envoi en cours", back: "Retour", restart: "Tout annuler", thanks: "Merci !", number: "Votre numéro", pay: "Retenez ce numéro et payez au comptoir.", again: "Nouvelle commande", still: "Vous êtes toujours là ?", stillText: "Sans réponse, votre commande sera effacée.", yes: "Oui, je continue", from: "dès", required: "à choisir", optional: "facultatif", upTo: "{n} maximum", add: "Ajouter", close: "Fermer", offline: "Pas de connexion. Commandez au comptoir.", minus: "Retirer un", plus: "Ajouter un" },
  nl: { lang: "Nederlands", hello: "Raak aan om te bestellen", where: "Waar eet je?", here: "Ter plaatse", away: "Afhalen", all: "Onze kaart", others: "Andere", empty: "De kaart is momenteel leeg.", see: "Mijn bestelling bekijken", mine: "Mijn bestelling", nothing: "Je bestelling is leeg.", more: "Nog iets toevoegen", total: "Totaal", send: "Bestellen", sending: "Bezig met verzenden", back: "Terug", restart: "Alles annuleren", thanks: "Bedankt!", number: "Je nummer", pay: "Onthoud dit nummer en betaal aan de toog.", again: "Nieuwe bestelling", still: "Ben je er nog?", stillText: "Zonder antwoord wordt je bestelling gewist.", yes: "Ja, ik ga verder", from: "vanaf", required: "te kiezen", optional: "optioneel", upTo: "maximaal {n}", add: "Toevoegen", close: "Sluiten", offline: "Geen verbinding. Bestel aan de toog.", minus: "Verwijder één", plus: "Voeg toe:" },
  en: { lang: "English", hello: "Touch to order", where: "Where are you eating?", here: "Eat in", away: "Take away", all: "Our menu", others: "Other", empty: "The menu is empty for now.", see: "View my order", mine: "My order", nothing: "Your order is empty.", more: "Add another item", total: "Total", send: "Place order", sending: "Sending", back: "Back", restart: "Cancel everything", thanks: "Thank you!", number: "Your number", pay: "Remember this number and pay at the counter.", again: "New order", still: "Are you still there?", stillText: "Without an answer, your order will be cleared.", yes: "Yes, continue", from: "from", required: "choose one", optional: "optional", upTo: "up to {n}", add: "Add", close: "Close", offline: "No connection. Please order at the counter.", minus: "Remove one", plus: "Add one" },
};
type Lang = keyof typeof TX;
type Step = "start" | "place" | "menu" | "cart" | "done";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const BIG = cn("inline-flex min-h-16 items-center justify-center gap-3 rounded-full px-8 text-xl font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-50", FOCUS);
/** Une minute sans toucher l'écran : on demande, puis on repart à zéro pour le client suivant. */
const IDLE = 60_000;
const ANSWER = 15_000;

/** Borne de commande du comptoir : accueil, sur place ou à emporter, carte, panier, numéro. */
export function OrderKiosk({ token, business, askPlace, categories, items }: { token: string; business: { name: string; photoUrl: string | null }; askPlace: boolean; categories: MenuCategoryView[]; items: MenuItemView[] }) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("fr");
  const [step, setStep] = useState<Step>("start");
  const [place, setPlace] = useState<"here" | "away" | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cat, setCat] = useState<string | null>(null);
  const [opt, setOpt] = useState<MenuItemView | null>(null);
  const [number, setNumber] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idle, setIdle] = useState(false);
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const tx = TX[lang];
  const eur = (c: number) => new Intl.NumberFormat(lang === "nl" ? "nl-BE" : lang === "en" ? "en-IE" : "fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);

  const reset = useCallback(() => {
    setStep("start"); setPlace(null); setCart({}); setCat(null); setOpt(null); setNumber(null); setError(null); setIdle(false); setLang("fr");
    router.refresh();
  }, [router]);
  // Carte à jour (prix, plats épuisés) tant que personne ne commande.
  useEffect(() => {
    if (step !== "start") return;
    const id = setInterval(() => router.refresh(), 60_000);
    return () => clearInterval(id);
  }, [step, router]);
  // Client parti : la commande suivante ne doit jamais reprendre la sienne.
  useEffect(() => {
    if (step === "start" || pending) return;
    if (step === "done") { const id = setTimeout(reset, 20_000); return () => clearTimeout(id); }
    let id = setTimeout(() => setIdle(true), IDLE);
    const touch = () => { clearTimeout(id); id = setTimeout(() => setIdle(true), IDLE); };
    if (idle) { clearTimeout(id); id = setTimeout(reset, ANSWER); return () => clearTimeout(id); }
    for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, touch);
    window.addEventListener("scroll", touch, true);
    return () => { clearTimeout(id); for (const e of ["pointerdown", "keydown"]) window.removeEventListener(e, touch); window.removeEventListener("scroll", touch, true); };
  }, [step, idle, pending, reset]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const lines = Object.entries(cart).flatMap(([key, qty]) => { const l = qty > 0 ? cartLine(key, byId) : null; return l ? [{ key, qty, ...l }] : []; });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const total = lines.reduce((a, l) => a + l.unitCents * l.qty, 0);
  const add = (key: string, d: number) => setCart((c) => ({ ...c, [key]: Math.max(0, Math.min(MAX_QTY, (c[key] ?? 0) + d)) }));
  const groups = [...categories.map((c) => ({ id: c.id, name: c.name, items: items.filter((i) => i.categoryId === c.id) })), { id: "autres", name: categories.length ? tx.others : tx.all, items: items.filter((i) => !categories.some((c) => c.id === i.categoryId)) }].filter((g) => g.items.length);
  const shown = groups.find((g) => g.id === cat) ?? groups[0];

  const send = () =>
    start(async () => {
      setError(null);
      const r = await placeKioskOrder({ token, place, lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, choices: l.choices })) }).catch(() => ({ ok: false as const, error: tx.offline }));
      if (!r.ok) { setError(r.error); router.refresh(); return; }
      setNumber(r.number);
      setStep("done");
    });

  const qty = (key: string, n: number, name: string) => (
    <span className="inline-flex shrink-0 items-center rounded-full bg-surface-muted">
      <button type="button" onClick={() => add(key, -1)} className={cn("flex size-14 items-center justify-center rounded-full transition-colors hover:bg-border", FOCUS)} aria-label={`${tx.minus} ${name}`}><Minus className="size-6" aria-hidden="true" /></button>
      <span className="w-9 text-center text-xl font-bold tabular-nums" aria-live="polite">{n}</span>
      <button type="button" onClick={() => add(key, 1)} disabled={n >= MAX_QTY} className={cn("flex size-14 items-center justify-center rounded-full transition-colors hover:bg-border disabled:opacity-40", FOCUS)} aria-label={`${tx.plus} ${name}`}><Plus className="size-6" aria-hidden="true" /></button>
    </span>
  );
  const wrap = "min-h-dvh overscroll-none bg-background select-none [-webkit-touch-callout:none]";

  if (step === "start") {
    const photos = items.filter((i) => i.photoUrl).slice(0, 3);
    return (
      <div data-look="sky" data-shop className={cn(wrap, "relative flex flex-col items-center justify-center px-6 py-10 text-center")}>
        <button type="button" onClick={() => setStep(askPlace ? "place" : "menu")} className="absolute inset-0 focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-accent" aria-label={tx.hello} />
        <div className="pointer-events-none flex flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {business.photoUrl ? <img src={business.photoUrl} alt="" className="size-28 rounded-[28px] object-cover" /> : null}
          <p className="mt-5 text-3xl font-semibold tracking-tight break-words text-muted">{business.name}</p>
          <h1 className="mt-6 text-[clamp(3rem,9vw,6rem)] leading-[1.02] font-bold tracking-[-0.04em] text-balance">{tx.hello}</h1>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photos.length ? <div className="mt-10 flex justify-center gap-4">{photos.map((p) => <img key={p.id} src={p.photoUrl!} alt="" className="aspect-square w-[min(26vw,14rem)] rounded-[28px] object-cover" />)}</div> : null}
          <span className={cn(BIG, "mt-10 bg-accent px-14 text-accent-foreground")} aria-hidden="true"><Utensils className="size-7" />{tx.send}</span>
        </div>
        <div className="relative mt-10 flex flex-wrap justify-center gap-3">
          {(Object.keys(TX) as Lang[]).map((l) => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={cn("min-h-14 rounded-full px-6 text-lg font-medium transition-colors", FOCUS, lang === l ? "bg-text text-background" : "bg-surface hover:bg-surface-muted")}>{TX[l].lang}</button>)}
        </div>
        <div className="relative"><KioskSetup token={token} name="Commande" className="mt-6" /></div>
        <span className="pointer-events-none absolute bottom-5 left-6"><Brand brand="skydev" /></span>
      </div>
    );
  }

  if (step === "done")
    return (
      <div data-look="sky" data-shop className={cn(wrap, "flex flex-col items-center justify-center px-6 text-center")} role="status">
        <span className="flex size-24 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-12" strokeWidth={2.5} aria-hidden="true" /></span>
        <h1 className="mt-6 text-4xl font-bold tracking-tight">{tx.thanks}</h1>
        <p className="mt-6 text-2xl text-muted">{tx.number}</p>
        <p className="text-[clamp(8rem,30vw,16rem)] leading-none font-bold tracking-[-0.05em] tabular-nums">{number}</p>
        <p className="mt-6 max-w-lg text-2xl font-medium text-balance">{tx.pay}</p>
        <p className="mt-2 text-2xl font-bold tabular-nums">{eur(total)}</p>
        <button type="button" onClick={reset} className={cn(BIG, "mt-10 bg-surface hover:bg-surface-muted")}>{tx.again}</button>
      </div>
    );

  return (
    <div data-look="sky" data-shop className={cn(wrap, "flex h-dvh flex-col")}>
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-6">
        <button type="button" onClick={() => (step === "cart" ? setStep("menu") : step === "menu" && askPlace ? setStep("place") : reset())} className={cn("inline-flex min-h-14 items-center gap-2 rounded-full bg-surface px-5 text-lg font-medium transition-colors hover:bg-surface-muted", FOCUS)}><ArrowLeft className="size-6" aria-hidden="true" />{tx.back}</button>
        {count ? <button type="button" onClick={reset} className={cn("min-h-14 rounded-full px-5 text-lg font-medium text-muted transition-colors hover:bg-surface hover:text-text", FOCUS)}>{tx.restart}</button> : null}
      </header>

      {step === "place" ? (
        <main className="flex flex-1 flex-col items-center justify-center px-6 pb-16 text-center">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{tx.where}</h1>
          <div className="mt-10 grid w-full max-w-3xl gap-5 sm:grid-cols-2">
            {([["here", tx.here, Utensils], ["away", tx.away, ShoppingBag]] as const).map(([k, l, Icon]) => (
              <button key={k} type="button" onClick={() => { setPlace(k); setStep("menu"); }} className={cn("flex min-h-56 flex-col items-center justify-center gap-5 rounded-[28px] bg-surface p-8 text-3xl font-semibold transition-[box-shadow,transform] duration-150 hover:ring-3 hover:ring-accent active:scale-[0.98] motion-reduce:active:scale-100", FOCUS)}><Icon className="size-16 text-accent" strokeWidth={1.6} aria-hidden="true" />{l}</button>
            ))}
          </div>
        </main>
      ) : step === "menu" ? (
        <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {groups.length > 1 ? (
            <nav aria-label={tx.all} className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-3 sm:px-6 lg:w-64 lg:flex-col lg:overflow-y-auto lg:pr-0">
              {groups.map((g) => <button key={g.id} type="button" aria-current={g.id === shown?.id ? "true" : undefined} onClick={() => { setCat(g.id); list.current?.scrollTo({ top: 0 }); }} className={cn("min-h-14 shrink-0 rounded-2xl px-5 text-left text-lg font-semibold transition-colors lg:py-3", FOCUS, g.id === shown?.id ? "bg-text text-background" : "bg-surface hover:bg-surface-muted")}>{g.name}</button>)}
            </nav>
          ) : null}
          <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-6 sm:px-6">
            <h1 className="mb-4 text-3xl font-bold tracking-tight">{shown?.name ?? tx.all}</h1>
            {shown ? (
              <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
                {shown.items.map((it) => {
                  const simple = !it.options.length;
                  const n = lines.filter((l) => l.item.id === it.id).reduce((a, l) => a + l.qty, 0);
                  const min = it.priceCents + it.options.filter((g) => g.required).reduce((a, g) => a + Math.min(...g.choices.map((c) => c.priceCents)), 0);
                  return (
                    <li key={it.id}>
                      <button type="button" onClick={() => (simple ? add(it.id, 1) : setOpt(it))} className={cn("relative flex h-full w-full flex-col overflow-hidden rounded-[22px] bg-surface text-left transition-[box-shadow,transform] duration-150 hover:ring-2 hover:ring-accent active:scale-[0.98] motion-reduce:active:scale-100", n && "ring-3 ring-accent", FOCUS)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {it.photoUrl ? <img src={it.photoUrl} alt="" className="aspect-[4/3] w-full object-cover" /> : null}
                        <span className="flex flex-1 flex-col p-4">
                          <span className="text-lg leading-snug font-semibold break-words">{it.name}</span>
                          {it.description ? <span className="mt-1 text-base leading-snug text-muted">{it.description}</span> : null}
                          {it.tags ? <span className="mt-1 text-sm text-muted">{it.tags}</span> : null}
                          <span className="mt-auto flex items-center justify-between gap-2 pt-4"><span className="text-xl font-bold tabular-nums">{min > it.priceCents || it.options.some((g) => g.required && g.choices.some((c) => c.priceCents)) ? <span className="text-base font-medium text-muted">{tx.from} </span> : null}{eur(min)}</span><span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-lg font-bold text-accent-foreground">{n || <Plus className="size-6" aria-hidden="true" />}</span></span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="py-20 text-center text-xl text-muted">{tx.empty}</p>}
          </div>
        </main>
      ) : (
        <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <h1 className="mb-5 text-4xl font-bold tracking-tight">{tx.mine}</h1>
            {lines.length ? (
              <ul className="divide-y divide-border rounded-[28px] bg-surface px-5 sm:px-7">
                {lines.map((l) => (
                  <li key={l.key} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-5">
                    <div className="min-w-48 flex-1"><p className="text-xl font-semibold break-words">{l.item.name}</p>{l.label ? <p className="mt-1 text-base text-muted">{l.label}</p> : null}</div>
                    {qty(l.key, l.qty, l.item.name)}
                    <span className="w-24 text-right text-xl font-bold tabular-nums">{eur(l.unitCents * l.qty)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="rounded-[28px] bg-surface p-10 text-center text-xl text-muted">{tx.nothing}</p>}
            <button type="button" onClick={() => setStep("menu")} className={cn(BIG, "mt-5 bg-surface hover:bg-surface-muted")}><Plus className="size-6" aria-hidden="true" />{tx.more}</button>
            {error ? <p className="mt-5 rounded-2xl bg-danger-soft px-5 py-4 text-lg text-danger" role="alert">{error}</p> : null}
          </div>
        </main>
      )}

      {step !== "place" && count ? (
        <footer className="shrink-0 border-t border-border bg-surface px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <button type="button" disabled={pending} onClick={() => (step === "menu" ? setStep("cart") : send())} className={cn(BIG, "min-h-18 w-full justify-between bg-accent text-accent-foreground hover:bg-accent-hover")}>
            <span className="flex items-center gap-3">{step === "menu" ? <><ShoppingBag className="size-7" aria-hidden="true" />{tx.see} ({count})</> : pending ? tx.sending : tx.send}</span><span className="tabular-nums">{eur(total)}</span>
          </button>
        </footer>
      ) : null}

      {opt ? <OptionPicker key={opt.id} item={opt} eur={eur} tx={tx} onClose={() => setOpt(null)} onAdd={(c) => { add(cartKey(opt.id, c), 1); setOpt(null); }} /> : null}
      {idle ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-6" role="alertdialog" aria-modal="true" aria-labelledby="idle-t">
          <div className="w-full max-w-lg rounded-[28px] bg-surface p-8 text-center">
            <h2 id="idle-t" className="text-3xl font-bold tracking-tight">{tx.still}</h2>
            <p className="mt-3 text-xl text-muted">{tx.stillText}</p>
            <button type="button" autoFocus onClick={() => setIdle(false)} className={cn(BIG, "mt-8 w-full bg-accent text-accent-foreground hover:bg-accent-hover")}>{tx.yes}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
