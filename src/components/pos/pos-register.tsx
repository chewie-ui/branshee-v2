"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Banknote, Check, ChevronDown, CreditCard, Delete, Minus, Plus, Printer, ScanLine, Search, ShoppingBasket, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { BarcodeScanner, canScan } from "@/components/stock/barcode-scanner";
import { PickMenu } from "@/components/todos/pick-menu";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { VAT_RATES, cartTotals, changeDue, parseEuros, quickCash, type PayMethod } from "@/lib/stock";
import { sell } from "@/server/actions/pos";
import type { ProductView } from "@/server/stock";

type Line = { key: string; productId: string | null; name: string; qty: number; unitCents: number; vatRate: number; trackStock?: boolean; stock?: number };
export type PosService = { id: string; name: string; priceCents: number };
type Step = "shop" | "ticket" | "pay" | "cash" | "card" | "done";
export const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const BIG = "flex min-h-16 w-full items-center gap-4 rounded-2xl border-2 border-border px-5 text-left text-lg font-semibold transition-colors duration-150 hover:border-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Encaisser, une chose à la fois : choisir, puis payer (espèces ou carte), puis le ticket.
 * Rien n'est enregistré avant la confirmation du paiement. Sur ordinateur et tablette, le ticket reste à droite ;
 * sur téléphone, il prend tout l'écran.
 */
export function PosRegister({ products, services, vatPayer }: { products: ProductView[]; services: PosService[]; vatPayer: boolean }) {
  const t = useT();
  const router = useRouter();
  const hasItems = products.length + services.length > 0;
  const [step, setStep] = useState<Step>("shop");
  const [lines, setLines] = useState<Line[]>([]);
  const [tab, setTab] = useState<"items" | "amount">(hasItems ? "items" : "amount");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [discount, setDiscount] = useState("");
  const [withDiscount, setWithDiscount] = useState(false);
  const [given, setGiven] = useState("");
  const [scan, setScan] = useState(false);
  const [scannable, setScannable] = useState(false);
  const [done, setDone] = useState<{ id: string; number: string; change: number | null; total: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => { setScannable(canScan()); }, []); // eslint-disable-line react-hooks/set-state-in-effect

  const SERVICES = t("Prestations");
  const cats = useMemo(() => [...(services.length ? [SERVICES] : []), ...new Set(products.map((p) => p.category || t("Produits")))], [products, services.length, SERVICES, t]);
  const flat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ql = flat(q.trim());
  const shownServices = services.filter((s) => (!cat || cat === SERVICES) && (!ql || flat(s.name).includes(ql)));
  const shownProducts = products.filter((p) => (!cat || (p.category || t("Produits")) === cat) && (!ql || flat(p.name).includes(ql) || p.barcode === q.trim()));
  const discountCents = withDiscount && discount.trim() ? parseEuros(discount) : 0;
  const tv = cartTotals(lines, discountCents ?? 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const givenCents = given.trim() ? parseEuros(given) : null;
  const change = givenCents !== null ? changeDue(tv.total, givenCents) : null;

  const fresh = useCallback(() => { setMsg(null); setDone(null); setStep((s) => (s === "shop" || s === "ticket" ? s : "shop")); }, []);
  const put = useCallback((l: Omit<Line, "qty">) => {
    fresh();
    setLines((ls) => (ls.some((x) => x.key === l.key) ? ls.map((x) => (x.key === l.key ? { ...x, qty: Math.min(999, x.qty + 1) } : x)) : [...ls, { ...l, qty: 1 }]));
  }, [fresh]);
  const addProduct = useCallback((p: ProductView) => put({ key: p.id, productId: p.id, name: p.name, unitCents: p.priceCents, vatRate: p.vatRate, trackStock: p.trackStock, stock: p.stockQty }), [put]);
  const onCode = useCallback((code: string) => {
    setScan(false);
    const p = products.find((x) => x.barcode === code);
    if (p) addProduct(p); else setMsg(t("Aucun produit ne porte le code {code}.", { code }));
  }, [products, addProduct, t]);
  const setQty = (key: string, qty: number) => { const next = qty <= 0 ? lines.filter((l) => l.key !== key) : lines.map((l) => (l.key === key ? { ...l, qty: Math.min(999, qty) } : l)); setLines(next); if (!next.length) empty(); };
  const empty = () => { setLines([]); setDiscount(""); setWithDiscount(false); setGiven(""); setMsg(null); setStep("shop"); };

  const checkout = (method: PayMethod) =>
    start(async () => {
      setMsg(null);
      const total = tv.total;
      const r = await sell({ lines: lines.map((l) => (l.productId ? { productId: l.productId, qty: l.qty } : { productId: null, qty: l.qty, name: l.name, unitCents: l.unitCents, vatRate: l.vatRate })), discountCents: discountCents ?? 0, method, cashGivenCents: method === "cash" ? givenCents : null }).catch(() => ({ ok: false as const, error: "Pas de connexion : la vente n'est pas confirmée. Vérifiez vos tickets avant de recommencer." }));
      if (!r.ok) return setMsg(r.error);
      empty();
      setDone({ id: r.id!, number: r.number!, change: r.change ?? null, total });
      setStep("done");
      router.refresh();
    });

  const tile = "flex h-full min-h-28 w-full flex-col justify-between gap-2 rounded-[22px] bg-surface p-4 text-left transition-[background-color,transform] duration-150 hover:bg-accent-soft active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const chip = (on: boolean) => cn("min-h-11 rounded-full border px-4 text-base font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");
  const inCart = (key: string) => lines.find((l) => l.key === key)?.qty;
  const badge = (k: string) => { const n = inCart(k); return n ? <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground tabular-nums">{n}</span> : null; };
  const stepBack = (to: Step) => <button type="button" disabled={pending} onClick={() => { setMsg(null); setStep(to); }} className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-base font-medium text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeft className="size-5" aria-hidden="true" />{t("Retour")}</button>;
  const totalLine = <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="text-lg text-muted">{t("À payer")}</span><span className="text-4xl font-bold tracking-tight tabular-nums">{eur(tv.total)}</span></p>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      {/* Choisir */}
      <section aria-label={t("Choisir")} className={cn("min-w-0 space-y-4", step !== "shop" && "max-lg:hidden")}>
        {hasItems ? (
          <div className="grid grid-cols-2 gap-1 rounded-full bg-surface p-1" role="group" aria-label={t("Choisir")}>
            {([["items", "Mes articles"], ["amount", "Autre montant"]] as const).map(([id, l]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={cn("min-h-12 rounded-full px-3 text-base font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent", tab === id ? "bg-accent-soft text-accent-soft-foreground" : "text-muted hover:text-text")}>{t(l)}</button>)}
          </div>
        ) : null}

        {tab === "amount" ? <AmountPad vatPayer={vatPayer} onAdd={(l) => { put(l); }} hint={!hasItems} /> : (
          <>
            {products.length + services.length > 8 || scannable ? (
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
                  <Input ref={search} id="pos-q" type="search" value={q} aria-label={t("Rechercher un article ou lire son code-barres")} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    // Lecteur de code-barres : il écrit le code puis « Entrée ».
                    const p = products.find((x) => x.barcode && x.barcode === q.trim()) ?? (shownProducts.length === 1 && !shownServices.length ? shownProducts[0] : null);
                    if (p) { addProduct(p); setQ(""); }
                  }} placeholder={t("Nom ou code-barres")} className="h-12 pl-12 text-base" />
                </div>
                {scannable ? <Button variant="secondary" className="h-12" icon={<ScanLine className="size-5" aria-hidden="true" />} onClick={() => setScan(true)}>{t("Scanner")}</Button> : null}
              </div>
            ) : null}
            {cats.length > 1 ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label={t("Catégories")}>
                <button type="button" aria-pressed={!cat} onClick={() => setCat(null)} className={chip(!cat)}>{t("Tout")}</button>
                {cats.map((c) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)} className={chip(cat === c)}>{c}</button>)}
              </div>
            ) : null}
            {shownServices.length + shownProducts.length ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {shownServices.map((s) => (
                  <li key={s.id}><button type="button" onClick={() => put({ key: `service-${s.id}`, productId: null, name: s.name.slice(0, 120), unitCents: s.priceCents, vatRate: 21 })} className={tile}>
                    <span className="flex items-start justify-between gap-2"><span className="min-w-0 text-base font-semibold break-words hyphens-auto">{s.name}</span>{badge(`service-${s.id}`)}</span>
                    <span className="text-lg font-bold tabular-nums">{eur(s.priceCents)}</span>
                  </button></li>
                ))}
                {shownProducts.map((p) => {
                  const out = p.trackStock && p.stockQty <= 0;
                  return (
                    <li key={p.id}><button type="button" disabled={out} onClick={() => addProduct(p)} className={cn(tile, "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface")}>
                      {p.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.photoUrl} alt="" className="h-20 w-full rounded-xl object-cover" loading="lazy" />
                      ) : null}
                      <span className="flex items-start justify-between gap-2"><span className="min-w-0 text-base font-semibold break-words hyphens-auto">{p.name}</span>{badge(p.id)}</span>
                      <span className="flex flex-wrap items-baseline justify-between gap-x-2"><span className="text-lg font-bold tabular-nums">{eur(p.priceCents)}</span>{p.trackStock ? <span className={cn("text-sm tabular-nums", out ? "font-semibold text-danger" : "text-muted")}>{out ? t("Épuisé") : t("{n} en stock", { n: p.stockQty })}</span> : null}</span>
                    </button></li>
                  );
                })}
              </ul>
            ) : <Card className="p-8 text-center text-base text-muted">{t("Aucun article ne correspond.")}</Card>}
          </>
        )}
        {msg && step === "shop" ? <p className="rounded-2xl bg-danger-soft px-5 py-3 text-base text-danger" role="alert">{t(msg)}</p> : null}
        {lines.length ? (
          <div className="sticky bottom-0 z-20 pb-2 lg:hidden">
            <Button onClick={() => setStep("ticket")} className="h-14 w-full justify-between px-5 text-lg shadow-xl"><span>{t(count > 1 ? "{n} articles" : "{n} article", { n: count })}</span><span className="tabular-nums">{t("Continuer")}, {eur(tv.total)}</span></Button>
          </div>
        ) : null}
      </section>

      {/* Ticket et paiement */}
      <Card className={cn("space-y-4 p-5 lg:sticky lg:top-4", step === "shop" && "max-lg:hidden")}>
        {step === "done" && done ? (
          <div className="space-y-4 text-center" role="status">
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-8" aria-hidden="true" /></span>
            <div><p className="text-xl font-semibold">{t("Vente enregistrée")}</p><p className="text-base text-muted">{t("Ticket {numero}", { numero: done.number })}, {eur(done.total)}</p></div>
            {done.change ? <div className="rounded-2xl bg-warning-soft p-4 text-warning"><p className="text-base font-medium">{t("Monnaie à rendre")}</p><p className="text-4xl font-bold tracking-tight tabular-nums">{eur(done.change)}</p></div> : null}
            <Button className="h-14 w-full text-lg" onClick={() => { setDone(null); setStep("shop"); search.current?.focus(); }}>{t("Nouvelle vente")}</Button>
            <a href={`/imprimer/ticket/${done.id}`} target="_blank" rel="noopener" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border-strong text-base font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><Printer className="size-5" aria-hidden="true" />{t("Imprimer le ticket")}</a>
          </div>
        ) : step === "pay" ? (
          <>
            {stepBack("ticket")}
            {totalLine}
            <h2 className="text-lg font-semibold">{t("Comment votre client paie-t-il ?")}</h2>
            <div className="space-y-3">
              <button type="button" className={BIG} onClick={() => setStep("card")}><CreditCard className="size-7 text-accent" aria-hidden="true" />{t("Par carte")}</button>
              <button type="button" className={BIG} onClick={() => { setGiven(""); setStep("cash"); }}><Banknote className="size-7 text-accent" aria-hidden="true" />{t("En espèces")}</button>
            </div>
          </>
        ) : step === "card" ? (
          <>
            {stepBack("pay")}
            {totalLine}
            <p className="text-base">{t("Saisissez ce montant sur votre terminal de paiement. Quand le terminal affiche que le paiement est accepté, confirmez ici.")}</p>
            <p className="text-sm text-muted">{t("Skydev n'est pas relié à votre terminal : il note seulement la vente.")}</p>
            <Button className="h-14 w-full text-lg" loading={pending} onClick={() => checkout("card")}>{t("Le paiement est accepté")}</Button>
          </>
        ) : step === "cash" ? (
          <>
            {stepBack("pay")}
            {totalLine}
            <Field label={t("Montant reçu, en euros (facultatif)")} htmlFor="pos-given"><Input id="pos-given" inputMode="decimal" value={given} onChange={(e) => setGiven(e.target.value)} placeholder="0,00" className="h-14 text-xl tabular-nums" /></Field>
            <div className="flex flex-wrap gap-2">{quickCash(tv.total).map((v) => <button key={v} type="button" aria-pressed={givenCents === v} onClick={() => setGiven((v / 100).toFixed(2).replace(".", ","))} className={cn(chip(givenCents === v), "tabular-nums")}>{v === tv.total ? t("Compte juste") : eur(v)}</button>)}</div>
            {given.trim() ? <div className={cn("rounded-2xl p-4", change === null ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")} aria-live="polite">{change === null ? <p className="text-base font-semibold">{t("Ce montant ne suffit pas.")}</p> : <><p className="text-base font-medium">{t("Monnaie à rendre")}</p><p className="text-4xl font-bold tracking-tight tabular-nums">{eur(change)}</p></>}</div> : null}
            <Button className="h-14 w-full text-lg" loading={pending} disabled={!!given.trim() && change === null} onClick={() => checkout("cash")}>{t("J'ai reçu l'argent")}</Button>
          </>
        ) : (
          <>
            {step === "ticket" ? <div className="lg:hidden">{stepBack("shop")}</div> : null}
            <h2 className="text-lg font-semibold">{t("Ce que votre client paie")}</h2>
            {lines.length === 0 ? <div className="py-8 text-center text-muted"><ShoppingBasket className="mx-auto size-10" aria-hidden="true" /><p className="mt-3 text-base">{t(tab === "amount" ? "Saisissez un montant pour commencer." : "Touchez un article pour l'ajouter.")}</p></div> : (
              <>
                <ul className="divide-y divide-border">
                  {lines.map((l) => (
                    <li key={l.key} className="space-y-2 py-3">
                      <p className="flex items-start justify-between gap-3 text-base font-semibold"><span className="min-w-0 break-words">{l.name}</span><span className="shrink-0 tabular-nums">{eur(l.qty * l.unitCents)}</span></p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-full border border-border-strong">
                          <button type="button" onClick={() => setQty(l.key, l.qty - 1)} className="flex size-11 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-muted" aria-label={t("Retirer un {nom}", { nom: l.name })}>{l.qty === 1 ? <Trash2 className="size-5" aria-hidden="true" /> : <Minus className="size-5" aria-hidden="true" />}</button>
                          <span className="min-w-8 text-center text-base font-bold tabular-nums">{l.qty}</span>
                          <button type="button" onClick={() => setQty(l.key, l.qty + 1)} className="flex size-11 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-muted" aria-label={t("Ajouter un {nom}", { nom: l.name })}><Plus className="size-5" aria-hidden="true" /></button>
                        </span>
                        {vatPayer && !l.productId ? (
                          <PickMenu align="right" label={`${t("Taux de TVA")} ${l.vatRate} %`} title={t("Taux de TVA")} value={String(l.vatRate)} options={VAT_RATES.map((r) => ({ id: String(r), label: `${r} %` }))} onPick={(id) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, vatRate: Number(id) } : x)))} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm text-muted transition-colors duration-150 hover:bg-surface-muted">{t("TVA")} {l.vatRate} %<ChevronDown className="size-4" aria-hidden="true" /></PickMenu>
                        ) : null}
                      </div>
                      {l.trackStock && l.stock !== undefined && l.qty > l.stock ? <p className="text-sm text-danger">{t("Il en reste {n} en stock.", { n: l.stock })}</p> : null}
                    </li>
                  ))}
                </ul>
                {withDiscount ? (
                  <Field label={t("Remise, en euros")} htmlFor="pos-disc"><Input id="pos-disc" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0,00" className="h-12" autoFocus /></Field>
                ) : null}
                {discountCents === null || (discountCents ?? 0) > tv.gross ? <p className="text-sm text-danger" role="alert">{t(discountCents === null ? "Ce montant n'est pas valide. Exemple : 50 ou 12,50." : "La remise dépasse le montant à payer.")}</p> : null}
                {totalLine}
                {vatPayer ? <p className="text-right text-sm text-muted">{t("TVA comprise : {montant}", { montant: eur(tv.vat) })}</p> : null}
                <Button className="h-14 w-full text-lg" disabled={discountCents === null || (discountCents ?? 0) > tv.gross || tv.total <= 0} onClick={() => { setMsg(null); setStep("pay"); }}>{t("Encaisser")}</Button>
                <div className="flex flex-wrap justify-between gap-2">
                  <button type="button" onClick={() => { setWithDiscount(!withDiscount); setDiscount(""); }} className="min-h-11 rounded-full px-3 text-base font-medium text-accent transition-colors duration-150 hover:bg-accent-soft">{t(withDiscount ? "Retirer la remise" : "Faire une remise")}</button>
                  <button type="button" onClick={empty} className="min-h-11 rounded-full px-3 text-base font-medium text-muted transition-colors duration-150 hover:text-danger">{t("Tout effacer")}</button>
                </div>
              </>
            )}
          </>
        )}
        {msg && step !== "shop" ? <p className="rounded-2xl bg-danger-soft px-5 py-3 text-base text-danger" role="alert">{t(msg)}</p> : null}
      </Card>
      {scan ? <BarcodeScanner onCode={onCode} onClose={() => setScan(false)} /> : null}
    </div>
  );
}

/** Pavé de touches : un montant, sans rien préparer à l'avance. Le clavier de l'ordinateur marche aussi. */
function AmountPad({ vatPayer, hint, onAdd }: { vatPayer: boolean; hint: boolean; onAdd: (l: Omit<Line, "qty">) => void }) {
  const t = useT();
  const [v, setV] = useState("");
  const [name, setName] = useState("");
  const [vat, setVat] = useState(21);
  const n = useRef(0);
  const cents = v ? parseEuros(v.replace(/,$/, "")) : null;
  // Chiffres, une virgule, deux décimales au plus.
  const type = (next: string) => { const s = next.replace(".", ","); if (/^\d{0,6}(,\d{0,2})?$/.test(s)) setV(s === "," ? "0," : s); };
  const key = "flex min-h-16 items-center justify-center rounded-2xl bg-surface-muted text-2xl font-semibold tabular-nums transition-[background-color,transform] duration-100 hover:bg-accent-soft active:scale-95 motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  const add = () => { if (!cents) return; n.current += 1; onAdd({ key: `libre-${n.current}-${Date.now()}`, productId: null, name: name.trim() || t("Divers"), unitCents: cents, vatRate: vat }); setV(""); setName(""); };
  return (
    <Card className="p-5">
      <form className="mx-auto max-w-md space-y-4" onSubmit={(e) => { e.preventDefault(); add(); }} noValidate>
        <label htmlFor="pad-amount" className="block text-center text-base text-muted">{t("Montant à encaisser")}</label>
        {/* Sur téléphone, les touches ci-dessous remplacent le clavier. */}
        <div className="flex items-baseline justify-center gap-2 text-5xl font-bold tracking-tight tabular-nums"><input id="pad-amount" inputMode="none" autoComplete="off" value={v} onChange={(e) => type(e.target.value)} placeholder="0" style={{ width: `${Math.max(1, v.length)}ch` }} className="bg-transparent text-right outline-none placeholder:text-muted" /><span aria-hidden="true">€</span></div>
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0"].map((k) => <button key={k} type="button" className={key} aria-label={k === "," ? t("Virgule") : k} onClick={() => type(v + k)}>{k}</button>)}
          <button type="button" className={key} aria-label={t("Effacer le dernier chiffre")} onClick={() => setV(v.slice(0, -1))}><Delete className="size-7" aria-hidden="true" /></button>
        </div>
        <Field label={t("Pour quoi ? (facultatif)")} htmlFor="pad-name"><Input id="pad-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={t("Ex. : réparation")} className="h-12" /></Field>
        {vatPayer ? (
          <div><p className="mb-1.5 text-sm font-medium">{t("Taux de TVA")}</p><div className="flex flex-wrap gap-2" role="group" aria-label={t("Taux de TVA")}>{VAT_RATES.map((r) => <button key={r} type="button" aria-pressed={vat === r} onClick={() => setVat(r)} className={cn("min-h-11 flex-1 rounded-full border px-3 text-base font-medium tabular-nums transition-colors duration-150", vat === r ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted")}>{r} %</button>)}</div></div>
        ) : null}
        <Button type="submit" className="h-14 w-full text-lg" disabled={!cents}>{t("Ajouter")}</Button>
      </form>
      {hint ? <p className="mx-auto mt-5 max-w-md text-center text-base text-muted">{t("Vous vendez souvent les mêmes articles ?")} <Link href="/app/stock" className="font-medium text-accent underline-offset-4 hover:underline">{t("Ajoutez vos produits")}</Link> {t("pour les encaisser en les touchant.")}</p> : null}
    </Card>
  );
}
