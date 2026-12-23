"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Download, ExternalLink, FileUp, Mic, Plus, Search, Send, Trash2, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Steps } from "@/components/ui/steps";
import { cn } from "@/lib/cn";
import { DocDescribe } from "@/components/invoicing/doc-describe";
import { NewClientForm } from "@/components/invoicing/new-client-form";
import { addDays, clientMissing, fdate, money, REVERSE_CHARGE, newLine, num, todayIso, totals, UNITS, VAT_RATES, type DocType, type SalesLine } from "@/lib/invoicing";
import { docSteps, issuedLate, stepProblem, type DocStep } from "@/lib/doc-steps";
import { issueDocument, saveCustomerBilling, saveDocument } from "@/server/actions/invoicing";
import type { CustomerOption } from "@/server/invoicing";
import { InvoiceDocument, type DocParty } from "@/components/invoicing/invoice-document";
import { A4Frame } from "@/components/invoicing/a4-frame";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { DecimalInput } from "@/components/ui/decimal-input";
import { useT } from "@/components/app-locale";

/** Hauteur de la description : assez de lignes pour tout voir (détails recopiés d'un devis), sans dépasser 14. */
const descRows = (d: string) => Math.min(14, d.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 58)), 0));
const flat = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type CatalogItem = { id: string; name: string; unit: string; price: number; vat: number; source: "catalogue" | "prestation" };
export type EditorDoc = {
  id?: string;
  docType: DocType;
  status: string;
  number: string | null;
  customerId: string | null;
  issueDate: string;
  serviceDate: string | null;
  dueDate: string | null;
  validUntil: string | null;
  notes: string;
  lines: SalesLine[];
  relatedId?: string | null;
  related?: { number: string | null; issueDate: string } | null;
  appointmentId?: string | null;
  vatOverride?: string | null;
};

const clientParty = (c: CustomerOption | undefined): DocParty | null =>
  c ? { name: c.company || c.name, contact: c.company ? c.name : "", street: c.street ?? "", zip: c.postalCode ?? "", city: c.city ?? "", country: c.country ?? "", vat: c.vatNumber ?? "", email: c.email ?? "" } : null;

/**
 * Facture, note de crédit ou devis, une question par écran : à qui, quoi, quand, puis vérification avec l'aperçu A4.
 * Les règles légales sont dites sur l'écran concerné (doc-steps) et toutes revérifiées par le serveur.
 */
export function DocumentEditor({ initial, customers: initialCustomers, catalog, seller, missing, quoteMissing = [], regimeKnown = true, clientWord, assist }: { quoteMissing?: string[]; regimeKnown?: boolean; assist?: { voice: boolean; scan?: boolean } | null; initial: EditorDoc; customers: CustomerOption[]; catalog: CatalogItem[]; seller: DocParty & { vatRegime: string; paymentDays: number }; missing: string[]; clientWord: string }) {
  const t = useT();
  const router = useRouter();
  const [doc, setDoc] = useState<EditorDoc>(initial);
  const [customers, setCustomers] = useState(initialCustomers);
  const [error, setErrorText] = useState<string | null>(null);
  const [fix, setFix] = useState<{ href: string; label: string } | null>(null);
  const setError = (text: string | null, f?: { href: string; label: string }) => { setErrorText(text); setFix(text && f ? f : null); };
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const override = seller.vatRegime === "assujetti" && doc.vatOverride ? doc.vatOverride : null;
  const fr = seller.vatRegime !== "assujetti" || !!override;
  const isQuote = doc.docType === "quote";
  const isCredit = doc.docType === "credit";
  const tv = useMemo(() => totals(doc.lines, fr ? "franchise" : "assujetti"), [doc.lines, fr]);
  const total = fr ? tv.ht : tv.ttc;
  const client = customers.find((c) => c.id === doc.customerId);
  const today = todayIso("Europe/Brussels");
  const set = (patch: Partial<EditorDoc>) => { setError(null); setDoc((d) => ({ ...d, ...patch })); };
  const setLine = (id: string, patch: Partial<SalesLine>) => { setError(null); setDoc((d) => ({ ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) })); };

  /* ── Étapes ── */
  const [steps] = useState(() => docSteps(initial.docType));
  // Client déjà connu (fiche, rendez-vous) : on commence à la suite. Brouillon rouvert : on montre d'abord l'ensemble.
  const problem = (s: DocStep, d: EditorDoc = doc, c = client) => stepProblem(s, { ...d, vatOverride: seller.vatRegime === "assujetti" ? d.vatOverride : null }, c, today);
  const [first] = useState(() => { const bad = steps.findIndex((s) => problem(s)); return doc.id ? (bad < 0 ? steps.length - 1 : bad) : bad === steps.indexOf("client") ? 0 : steps.indexOf("lines"); });
  const [at, setAt] = useState(first);
  const [reached, setReached] = useState(first);
  const step = steps[at]!;
  const title = useRef<HTMLHeadingElement>(null);
  const go = (i: number) => {
    setError(null);
    setAt(i);
    setReached((r) => Math.max(r, i));
    // Le bouton « précédent » du téléphone revient à l'étape d'avant, sans perdre la saisie.
    window.history.pushState(null, "", `#${steps[i]}`);
  };
  useEffect(() => {
    const back = () => { const i = steps.indexOf(window.location.hash.slice(1) as DocStep); setErrorText(null); setAt(i < 0 ? first : i); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [steps, first]);
  const moved = useRef(false);
  useEffect(() => { if (!moved.current) { moved.current = true; return; } title.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, [at]);
  // Le message d'un refus est toujours amené à l'écran (sous les champs, au-dessus de la barre du bas).
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) alert.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [error]);
  const next = () => { const p = problem(step); if (p) return setError(t(p)); go(at + 1); };

  /* ── Client ── */
  const [q, setQ] = useState("");
  const [newClient, setNewClient] = useState(false);
  const clientGaps = client && !isQuote ? clientMissing(client) : [];
  const found = useMemo(() => { const w = flat(q).trim(); return w ? customers.filter((c) => flat(`${c.name} ${c.company ?? ""}`).includes(w)) : customers; }, [q, customers]);
  const choose = (c: CustomerOption) => {
    set({ customerId: c.id });
    // Fiche complète : on avance tout seul. Sinon, les informations obligatoires se remplissent ici.
    if (isQuote || !clientMissing(c).length) go(steps.indexOf("lines"));
  };

  /* ── Prestations ── */
  const [open, setOpen] = useState<string | null>(() => initial.lines.find((l) => !l.desc.trim())?.id ?? (initial.lines.length === 1 ? initial.lines[0]!.id : null));
  const [more, setMore] = useState<string | null>(null);
  const addLine = () => { const l = newLine(); setError(null); setDoc((d) => ({ ...d, lines: [...d.lines.filter((x) => x.desc.trim() || num(x.price)), l] })); setOpen(l.id); };
  const removeLine = (id: string) => { setError(null); setDoc((d) => { const rest = d.lines.filter((l) => l.id !== id); return { ...d, lines: rest.length ? rest : [newLine()] }; }); };

  /* ── Import et dictée ── */
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<string | null>(null);
  useEffect(() => { if (window.location.hash === "#scanner") void Promise.resolve().then(() => setImporting(true)); }, []);

  const [options, setOptions] = useState(false);
  const dueIn = doc.dueDate ? Math.round((Date.parse(doc.dueDate) - Date.parse(doc.issueDate)) / 86400000) : null;
  const validIn = doc.validUntil ? Math.round((Date.parse(doc.validUntil) - Date.parse(doc.issueDate)) / 86400000) : null;

  const blockedBy = isQuote ? quoteMissing : missing;
  const pageTitle = isQuote ? (doc.number ? `${t("Devis")} ${doc.number}` : t("Nouveau devis")) : isCredit ? t("Note de crédit") : doc.id ? t("Brouillon de facture") : t("Nouvelle facture");
  const back = doc.id ? `/app/factures/${doc.id}` : isQuote ? "/app/factures/devis" : "/app/factures/liste";

  const payload = () => ({ id: doc.id, docType: doc.docType, customerId: doc.customerId, issueDate: doc.issueDate, serviceDate: doc.serviceDate, dueDate: doc.dueDate, validUntil: doc.validUntil, notes: doc.notes, lines: doc.lines, relatedId: doc.relatedId ?? null, appointmentId: doc.appointmentId ?? null, vatOverride: (override as "autoliquidation" | "intracom" | "intracom_biens" | "hors_ue" | null) ?? null });
  function save(then?: "issue") {
    setError(null);
    start(async () => {
      const r = await saveDocument(payload()).catch(() => ({ ok: false as const, error: t("Connexion perdue : réessayez."), fix: undefined }));
      if (!r.ok) { setConfirming(false); return setError(r.error, r.fix); }
      if (then === "issue" && r.id) {
        const i = await issueDocument(r.id).catch(() => ({ ok: false as const, error: t("Connexion perdue : réessayez."), fix: undefined }));
        if (!i.ok) {
          setConfirming(false);
          setDoc((d) => ({ ...d, id: r.id }));
          return setError(i.error, i.fix);
        }
      }
      router.push(`/app/factures/${r.id}`);
      router.refresh();
    });
  }
  // Vérification complète avant d'émettre : la première étape incomplète se rouvre, avec l'explication.
  const issue = () => {
    const bad = steps.findIndex((s) => problem(s));
    if (bad >= 0) { const p = problem(steps[bad]!); go(bad); return setError(t(p!)); }
    setError(null);
    setConfirming(true);
  };

  const LABELS: Record<DocStep, string> = { client: t("Client"), lines: t("Prestations"), dates: isQuote ? t("Validité") : t("Dates"), review: t("Vérifier") };
  const TITLES: Record<DocStep, string> = {
    client: isQuote ? t("Pour qui est ce devis ?") : t("À qui est cette facture ?"),
    lines: isCredit ? t("Que faut-il annuler ou corriger ?") : isQuote ? t("Que proposez-vous ?") : t("Qu'est-ce que vous facturez ?"),
    dates: isQuote ? t("Jusqu'à quand est-il valable ?") : isCredit ? t("Quelle date ?") : t("Quand ?"),
    review: t("Tout est juste ?"),
  };
  const chip = (on: boolean) => cn("h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent", on ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");
  const totalLine = (
    <div className="space-y-1">
      {tv.offered.map((o, k) => <div key={k} className="flex justify-between gap-3 text-sm text-muted"><span className="min-w-0 break-words">{o.label} : {t("offert")}</span><span className="shrink-0 tabular-nums">- {money(o.amt)}</span></div>)}
      {fr ? null : (
        <>
          <div className="flex justify-between text-sm text-muted"><span>{t("Total HTVA")}</span><span className="tabular-nums">{money(tv.ht)}</span></div>
          {tv.vatRows.map((v) => <div key={v.rate} className="flex justify-between text-sm text-muted"><span>{t("TVA")} {v.rate} %</span><span className="tabular-nums">{money(v.amt)}</span></div>)}
        </>
      )}
      <div className="flex items-baseline justify-between text-xl font-semibold"><span>{t("Total")}{fr ? "" : " TVAC"}</span><span className="tabular-nums">{money(total)}</span></div>
    </div>
  );

  return (
    <>
      {/* Une seule chose à l'écran : sur téléphone, les menus de l'app et la barre du bas laissent la place (globals.css, data-focus-flow). */}
      <div data-focus-flow className="mb-6 flex items-center gap-3">
        <Link href={back} aria-label={t("Quitter")} title={t("Quitter")} className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><X className="size-6" aria-hidden="true" /></Link>
        <h1 className="min-w-0 text-lg font-semibold">{pageTitle}{isCredit && doc.related?.number ? ` · ${doc.related.number}` : ""}</h1>
      </div>
      <div className={cn("mx-auto max-lg:pb-28", step === "review" ? "max-w-6xl max-lg:pb-44" : "max-w-2xl")}>
        <div className="mx-auto mb-8 max-w-2xl"><Steps labels={steps.map((s) => LABELS[s])} current={at} reached={reached} onGo={go} label={t("Étapes")} /></div>

        {blockedBy.length ? (
          <p className="mx-auto mb-6 max-w-2xl rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning" role="status">
            {isQuote ? t("Avant votre premier devis, indiquez") : t("Pour créer une facture, ajoutez d'abord")} {blockedBy.join(", ")} {t("dans les")} <Link href="/app/factures/reglages" className="font-medium underline">{t("réglages de facturation")}</Link>. {t("Ces mentions sont obligatoires.")}
          </p>
        ) : null}

        <h2 ref={title} tabIndex={-1} className={cn("mb-5 text-2xl font-bold tracking-tight outline-none", step === "review" && "xl:text-left")}>{TITLES[step]}</h2>

        {imported && (step === "client" || step === "lines") ? <p className="mb-5 rounded-xl bg-success-soft px-4 py-3 text-sm text-success" role="status">{imported}</p> : null}
        {importing && assist && !isCredit && (step === "client" || step === "lines") ? (
          <div className="mb-5">
            <DocDescribe
              quote={isQuote}
              voice={assist.voice}
              scan={!!assist.scan}
              onClose={() => setImporting(false)}
              onDraft={(d, text) => {
                const known = !doc.customerId && d.customerId ? customers.find((c) => c.id === d.customerId) : undefined;
                setDoc((o) => ({
                  ...o,
                  // Les lignes vides laissent la place ; celles déjà remplies sont gardées, les nouvelles s'ajoutent à la suite.
                  lines: [...o.lines.filter((l) => l.desc.trim() || num(l.price)), ...d.lines.map((l) => ({ ...newLine(), ...l, ...(l.free ? { free: true } : { free: undefined }) }))],
                  customerId: o.customerId ?? known?.id ?? null,
                  notes: d.notes && !o.notes.includes(d.notes) ? (o.notes ? `${o.notes}\n${d.notes}` : d.notes) : o.notes,
                  // Devis recopié d'un document existant : on reprend sa date et sa validité, modifiables ensuite.
                  ...(isQuote && d.date ? { issueDate: d.date, validUntil: d.validUntil && d.validUntil >= d.date ? d.validUntil : addDays(d.date, 30) } : {}),
                }));
                setOpen(null);
                setImporting(false);
                setImported(text);
                const who = client ?? known;
                if (step === "client" && who && (isQuote || !clientMissing(who).length)) go(steps.indexOf("lines"));
              }}
            />
          </div>
        ) : null}

        {step === "client" ? (
          <Card className="p-5">
            {newClient ? (
              <>
                <NewClientForm plain onCreated={(c) => { setCustomers((list) => [...list, c].sort((a, b) => a.name.localeCompare(b.name))); setNewClient(false); setQ(""); choose(c); }} />
                <Button variant="ghost" className="mt-3" icon={<ArrowLeft className="size-4" aria-hidden="true" />} onClick={() => setNewClient(false)}>{t("Choisir dans la liste")}</Button>
              </>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <div className="relative min-w-0 flex-[1_1_14rem]">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
                    <Input value={q} onChange={(e) => setQ(e.target.value)} className="pl-11" placeholder={t("Chercher un nom")} aria-label={t("Chercher un nom")} />
                  </div>
                  <Button variant="secondary" className="max-sm:w-full" icon={<UserPlus className="size-4" aria-hidden="true" />} onClick={() => setNewClient(true)}>{t("Nouveau")} {clientWord}</Button>
                </div>
                <ul className="-mx-2 mt-3">
                  {(client && !q ? [client, ...found.filter((c) => c.id !== client.id)] : found).slice(0, 5).map((c) => {
                    const on = c.id === doc.customerId;
                    return (
                      <li key={c.id}>
                        <button type="button" aria-pressed={on} onClick={() => choose(c)} className={cn("flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent", on ? "bg-accent-soft text-accent-soft-foreground" : "hover:bg-surface-muted")}>
                          <span className="min-w-0 flex-1"><span className="block font-medium break-words">{c.company || c.name}</span>{c.company || c.city ? <span className={cn("block text-sm break-words", !on && "text-muted")}>{[c.company ? c.name : "", c.city ?? ""].filter(Boolean).join(" · ")}</span> : null}</span>
                          {on ? <Check className="size-5 shrink-0" aria-hidden="true" /> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {!found.length ? <p className="mt-2 text-sm text-muted">{customers.length ? t("Personne à ce nom.") : t("Votre liste est vide : ajoutez une première personne.")}</p> : found.length > 5 ? <p className="mt-2 text-sm text-muted">{t("Et {n} autres : tapez le nom pour trouver.", { n: found.length - 5 })}</p> : null}
                {client && clientGaps.length ? (
                  <div className="mt-4">
                    <ClientBillingFix
                      key={client.id}
                      client={client}
                      gaps={clientGaps}
                      onSaved={(patch) => { setCustomers((list) => list.map((c) => (c.id === client.id ? { ...c, ...patch } : c))); go(steps.indexOf("lines")); }}
                    />
                  </div>
                ) : null}
              </>
            )}
          </Card>
        ) : null}

        {step === "lines" ? (
          <Card>
            <ul className="divide-y divide-border">
              {doc.lines.map((l, i) => {
                const amount = num(l.qty) * num(l.price);
                if (open !== l.id)
                  return (
                    <li key={l.id}>
                      <button type="button" onClick={() => setOpen(l.id)} aria-label={`${t("Modifier")} ${l.desc || t("la ligne")}`} className="flex min-h-16 w-full items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
                        <span className="min-w-0 flex-1"><span className="line-clamp-2 font-medium break-words">{l.desc || t("Sans description")}</span><span className="block text-sm text-muted tabular-nums">{String(num(l.qty)).replace(".", ",")} {l.unit} × {money(num(l.price))}{fr ? "" : ` · ${t("TVA")} ${l.vat} %`}{l.free ? ` · ${t("offert")}` : ""}</span></span>
                        <span className={cn("shrink-0 font-medium tabular-nums", l.free && "text-muted line-through")}>{money(amount)}</span>
                      </button>
                    </li>
                  );
                const w = flat(l.desc).trim();
                const ideas = catalog.filter((c) => flat(c.name) !== w && (!w || flat(c.name).includes(w))).slice(0, 4);
                const extra = more === l.id || !!l.free;
                return (
                  <li key={l.id} className="space-y-4 p-5">
                    <Field label={t("Description")} htmlFor={`l-desc-${l.id}`}>
                      <Textarea id={`l-desc-${l.id}`} rows={Math.max(1, descRows(l.desc))} className="min-h-12" value={l.desc} placeholder={t("Prestation ou produit")} onChange={(e) => setLine(l.id, { desc: e.target.value })} />
                    </Field>
                    {ideas.length && !num(l.price) ? (
                      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Ajouter depuis le catalogue")}>
                        {ideas.map((c) => <button key={`${c.source}:${c.id}`} type="button" onClick={() => setLine(l.id, { desc: c.name, unit: c.unit, price: c.price, vat: c.vat })} className="min-h-11 rounded-2xl bg-surface-muted px-4 py-2 text-left text-sm font-medium transition-colors hover:bg-accent-soft hover:text-accent-soft-foreground focus-visible:outline-2 focus-visible:outline-accent">{c.name} <span className="font-normal opacity-75">{money(c.price)}</span></button>)}
                      </div>
                    ) : null}
                    <div className={cn("grid gap-3", fr ? "grid-cols-[6rem_1fr]" : "grid-cols-[5rem_1fr_6.5rem]")}>
                      <Field label={t("Quantité")} htmlFor={`l-qty-${l.id}`}><DecimalInput id={`l-qty-${l.id}`} className="tabular-nums" value={num(l.qty)} onValue={(n) => setLine(l.id, { qty: Math.max(0, n) })} /></Field>
                      <Field label={fr ? t("Prix (€)") : t("Prix HTVA (€)")} htmlFor={`l-price-${l.id}`}><DecimalInput id={`l-price-${l.id}`} className="tabular-nums" placeholder="0,00" value={num(l.price)} onValue={(n) => setLine(l.id, { price: n })} /></Field>
                      {fr ? null : (
                        <Field label={t("TVA")} htmlFor={`l-vat-${l.id}`}><Select id={`l-vat-${l.id}`} value={l.vat} onChange={(e) => setLine(l.id, { vat: Number(e.target.value) })}>{VAT_RATES.map((r) => <option key={r} value={r}>{r} %</option>)}</Select></Field>
                      )}
                    </div>
                    {extra ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label={t("Unité")} htmlFor={`l-unit-${l.id}`}><Select id={`l-unit-${l.id}`} value={l.unit} onChange={(e) => setLine(l.id, { unit: e.target.value })}>{[...new Set([l.unit, ...UNITS])].map((u) => <option key={u}>{u}</option>)}</Select></Field>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 self-end text-sm"><input type="checkbox" className="size-5" checked={Boolean(l.free)} onChange={(e) => setLine(l.id, { free: e.target.checked })} /><span>{t("Offert")}<span className="block text-muted">{t("Le prix s'affiche, puis il est déduit.")}</span></span></label>
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-1">
                      {extra ? null : <Button variant="ghost" onClick={() => setMore(l.id)}>{t("Unité, offert…")}</Button>}
                      {doc.lines.length > 1 || l.desc || num(l.price) ? <Button variant="ghost" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => removeLine(l.id)}>{t("Supprimer")}</Button> : null}
                      {doc.lines.length > 1 ? <Button variant="ghost" className="ml-auto" onClick={() => setOpen(null)} aria-label={`${t("Terminer la ligne")} ${i + 1}`}>{t("OK")}</Button> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-border px-5 py-3"><Button variant="ghost" className="-ml-3" icon={<Plus className="size-4" aria-hidden="true" />} onClick={addLine}>{t("Ajouter une ligne")}</Button></div>
            <div className="border-t border-border p-5">{totalLine}</div>
          </Card>
        ) : null}

        {step === "dates" ? (
          <Card className="space-y-6 p-5">
            {isQuote ? (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">{t("Valable")}</legend>
                <div className="flex flex-wrap gap-2">{[15, 30, 60].map((n) => <button key={n} type="button" aria-pressed={validIn === n} onClick={() => set({ validUntil: addDays(doc.issueDate, n) })} className={chip(validIn === n)}>{n} {t("jours")}</button>)}</div>
                <div className="mt-3 max-w-xs"><Field label={t("Jusqu'au")} htmlFor="e-valid"><Input id="e-valid" type="date" value={doc.validUntil ?? ""} onChange={(e) => set({ validUntil: e.target.value || null })} /></Field></div>
              </fieldset>
            ) : null}
            {doc.docType === "invoice" ? (
              <>
                <div className="max-w-xs">
                  <Field label={t("Date de la prestation")} htmlFor="e-service" hint={t("Le jour du travail ou de la livraison.")}><Input id="e-service" type="date" value={doc.serviceDate ?? ""} onChange={(e) => set({ serviceDate: e.target.value || null })} /></Field>
                </div>
                {issuedLate(doc.serviceDate, doc.issueDate) ? <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning" role="status">{t("En principe, une facture se fait au plus tard le 15 du mois qui suit la prestation. Émettez-la dès maintenant.")}</p> : null}
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">{t("À payer")}</legend>
                  <div className="flex flex-wrap gap-2">{([[0, t("À réception")], [15, `15 ${t("jours")}`], [30, `30 ${t("jours")}`]] as const).map(([n, l]) => <button key={n} type="button" aria-pressed={dueIn === n} onClick={() => set({ dueDate: addDays(doc.issueDate, n) })} className={chip(dueIn === n)}>{l}</button>)}</div>
                  <div className="mt-3 max-w-xs"><Field label={t("Au plus tard le")} htmlFor="e-due"><Input id="e-due" type="date" value={doc.dueDate ?? ""} onChange={(e) => set({ dueDate: e.target.value || null })} /></Field></div>
                </fieldset>
              </>
            ) : null}
            {isCredit ? <div className="max-w-xs"><Field label={t("Date d'émission")} htmlFor="e-issue"><Input id="e-issue" type="date" max={today} value={doc.issueDate} onChange={(e) => set({ issueDate: e.target.value })} /></Field></div> : null}
            {options || override ? (
              <div className="space-y-4 border-t border-border pt-5">
                {isCredit ? null : (
                  <div className="max-w-xs">
                    <Field label={isQuote ? t("Date du devis") : t("Date d'émission")} htmlFor="e-issue">
                      {/* Le délai choisi reste le même quand la date du document change. */}
                      <Input id="e-issue" type="date" max={isQuote ? undefined : today} value={doc.issueDate} onChange={(e) => { const d = e.target.value; set({ issueDate: d, ...(d && dueIn !== null && dueIn >= 0 ? { dueDate: addDays(d, dueIn) } : {}), ...(d && validIn !== null && validIn >= 0 ? { validUntil: addDays(d, validIn) } : {}) }); }} />
                    </Field>
                  </div>
                )}
                {seller.vatRegime === "assujetti" ? (
                  <>
                    <Field label={t("TVA")} htmlFor="e-vat" hint={override === "hors_ue" ? t("Facture sans TVA belge, avec la mention légale. Gardez une preuve que le client est hors de l'UE (et, pour des biens, la preuve d'exportation).") : override ? t("Facture sans TVA, avec la mention légale. Le client doit avoir un n° de TVA valide.") : undefined}>
                      <Select id="e-vat" value={doc.vatOverride ?? ""} onChange={(e) => { setOptions(true); set({ vatOverride: e.target.value || null }); }}>
                        <option value="">{t("TVA normale (taux par ligne)")}</option>
                        {Object.entries(REVERSE_CHARGE).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
                      </Select>
                    </Field>
                    {override && client && !client.vatNumber?.trim() ? <ClientBillingFix key={`vat-${client.id}`} client={client} gaps={[t("le n° de TVA du client")]} needVat onSaved={(patch) => setCustomers((list) => list.map((c) => (c.id === client.id ? { ...c, ...patch } : c)))} /> : null}
                  </>
                ) : null}
                <Field label={t("Note sur le document")} htmlFor="e-notes" hint={t("Les mentions légales sont ajoutées automatiquement.")}>
                  <Textarea id="e-notes" rows={2} value={doc.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={t("Ex. : Merci pour votre confiance.")} />
                </Field>
              </div>
            ) : (
              <Button variant="ghost" className="-ml-3" icon={<ChevronDown className="size-4" aria-hidden="true" />} onClick={() => setOptions(true)}>{isCredit ? t("Ajouter une note") : seller.vatRegime === "assujetti" ? t("Date du document, TVA, note") : t("Date du document, note")}</Button>
            )}
          </Card>
        ) : null}

        {step === "review" ? (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
            <div className="min-w-0">
              <Card>
                <dl className="divide-y divide-border">
                  {([
                    ["client", t("Client"), client ? <><span className="font-medium">{client.company || client.name}</span>{client.street ? <span className="block text-sm text-muted">{client.street}, {client.postalCode} {client.city}</span> : null}{client.vatNumber ? <span className="block text-sm text-muted">{client.vatNumber}</span> : null}</> : "—"],
                    ["lines", t("Prestations"), <>{doc.lines.filter((l) => l.desc.trim()).slice(0, 3).map((l) => <span key={l.id} className="line-clamp-1">{l.desc}</span>)}{doc.lines.length > 3 ? <span className="block text-sm text-muted">+ {doc.lines.length - 3}</span> : null}</>],
                    ["dates", isQuote ? t("Validité") : t("Dates"), <>{doc.docType === "invoice" ? <span className="block">{t("Prestation :")} {fdate(doc.serviceDate)}</span> : null}<span className="block">{isQuote ? t("Devis du") : t("Émission :")} {fdate(doc.issueDate)}</span>{doc.docType === "invoice" ? <span className="block">{t("À payer avant le")} {fdate(doc.dueDate)}</span> : isQuote ? <span className="block">{t("Valable jusqu'au")} {fdate(doc.validUntil)}</span> : null}</>],
                  ] as [DocStep, string, React.ReactNode][]).map(([k, label, content]) => (
                    <div key={k} className="flex items-start gap-3 px-5 py-4">
                      <div className="min-w-0 flex-1"><dt className="text-sm text-muted">{label}</dt><dd className="mt-0.5 break-words">{content}</dd></div>
                      {steps.includes(k) ? <Button variant="ghost" className="-mr-3 shrink-0" aria-label={`${t("Modifier")} : ${label}`} onClick={() => go(steps.indexOf(k))}>{t("Modifier")}</Button> : null}
                    </div>
                  ))}
                </dl>
                <div className="border-t border-border p-5">
                  {totalLine}
                  <p className="mt-2 text-sm text-muted">{!regimeKnown ? t("Régime de TVA à préciser") : override ? t("Sans TVA belge, avec la mention légale") : fr ? (seller.vatRegime === "exempt" ? t("Exonéré de TVA") : t("Franchise : pas de TVA facturée")) : t("Assujetti à la TVA")} · <Link href="/app/factures/reglages?voir=tva#tva" className="font-medium text-accent hover:text-accent-hover">{t("Mon régime")}</Link></p>
                </div>
              </Card>
              <div className="mt-5 space-y-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:mt-0 max-lg:border-t max-lg:border-border max-lg:bg-surface max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {isQuote ? <Button className="w-full" loading={pending} disabled={blockedBy.length > 0} onClick={() => save()}>{t("Enregistrer le devis")}</Button> : (
                  <>
                    <Button className="w-full" icon={<Send className="size-4" aria-hidden="true" />} disabled={pending || blockedBy.length > 0} onClick={issue}>{isCredit ? t("Émettre la note de crédit") : t("Émettre la facture")}</Button>
                    <Button className="w-full" variant="secondary" disabled={pending || blockedBy.length > 0} onClick={() => save()}>{t("Enregistrer le brouillon")}</Button>
                  </>
                )}
              </div>
              <div className="mt-2">
                {doc.id ? <a href={`/app/factures/${doc.id}/pdf`} download className="flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><Download className="size-4" aria-hidden="true" />{t("PDF de la dernière version enregistrée")}</a> : null}
              </div>
            </div>
            <div className="min-w-0"><A4Frame><InvoiceDocument doc={{ ...doc, number: doc.number }} seller={override ? { ...seller, vatRegime: override } : seller} client={clientParty(client)} /></A4Frame></div>
          </div>
        ) : null}

        {error ? (
          <div ref={alert} className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
            <p className="min-w-0 flex-1">{error}</p>
            {/* Nouvel onglet : la facture en cours de saisie n'est pas encore enregistrée, on ne la fait pas perdre. */}
            {fix ? <a href={fix.href} target="_blank" rel="noopener" className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{fix.label}<ExternalLink className="size-4" aria-hidden="true" /></a> : null}
          </div>
        ) : null}
        {fix ? <p className="mt-2 text-sm text-muted">{t("Les réglages s'ouvrent dans un nouvel onglet : enregistrez-les, puis revenez ici. Rien n'est perdu.")}</p> : null}

        {assist && !isCredit && !importing && (step === "client" || step === "lines") ? (
          <Button variant="ghost" className="mt-3" icon={assist.scan ? <FileUp className="size-4" aria-hidden="true" /> : <Mic className="size-4" aria-hidden="true" />} onClick={() => { setImported(null); setImporting(true); }}>{assist.scan ? t("Importer ou dicter") : t("Dicter ou décrire")}</Button>
        ) : null}

        {step !== "review" && (at > 0 || client) ? (
          <div className="mt-5 flex items-center gap-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:border-t max-lg:border-border max-lg:bg-surface max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {at > 0 ? <Button variant="ghost" icon={<ArrowLeft className="size-4" aria-hidden="true" />} onClick={() => go(at - 1)}>{t("Retour")}</Button> : null}
            {step !== "client" || client ? <Button className="ml-auto min-w-36 max-lg:flex-1" disabled={blockedBy.length > 0} onClick={next}>{t("Continuer")}<ArrowRight className="size-4" aria-hidden="true" /></Button> : null}
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirming}
        title={isCredit ? t("Émettre la note de crédit ?") : t("Émettre la facture ?")}
        confirmLabel={t("Émettre")}
        loading={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => save("issue")}
      >
        {t("Montant :")} <b>{money(total)}</b>{client ? <> {t("pour")} <b>{client.company || client.name}</b></> : null}.
        <br />
        <br />
        {t("Une fois émise, elle reçoit son numéro définitif et ne peut plus être modifiée ni supprimée. Pour corriger une erreur, vous ferez une note de crédit.")}
      </ConfirmDialog>
    </>
  );
}

/** Fiche client incomplète : les mentions obligatoires se complètent ici même, sans quitter la facture. */
function ClientBillingFix({ client, gaps, needVat = false, onSaved }: { client: CustomerOption; gaps: string[]; needVat?: boolean; onSaved: (patch: Partial<CustomerOption>) => void }) {
  const t = useT();
  const [v, setV] = useState({ company: client.company ?? "", vatNumber: client.vatNumber ?? "", street: client.street ?? "", postalCode: client.postalCode ?? "", city: client.city ?? "", country: client.country ?? "Belgique" });
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const live = [...clientMissing({ name: client.name, ...v }), ...(needVat && !v.vatNumber.trim() ? [t("le n° de TVA du client")] : [])];
  const f = (k: keyof typeof v, label: string, extra: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={`cf-${k}`}><Input id={`cf-${k}`} value={v[k]} onChange={(e) => setV((o) => ({ ...o, [k]: e.target.value }))} {...extra} /></Field>
  );
  return (
    <div className="rounded-xl border border-warning/40 bg-warning-soft/50 p-4">
      <p className="text-sm font-medium text-warning">{t("Informations obligatoires manquantes")}</p>
      <p className="mt-0.5 text-sm text-muted">Une facture doit indiquer {gaps.join(", ")}. Complétez-les ici : elles sont enregistrées sur la fiche.</p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {f("street", t("Rue et numéro"), { autoComplete: "street-address", required: true })}
        <div className="grid min-w-0 grid-cols-[110px_minmax(0,1fr)] gap-3">
          {f("postalCode", t("Code postal"), { autoComplete: "postal-code", inputMode: "numeric", required: true })}
          {f("city", t("Ville"), { autoComplete: "address-level2", required: true })}
        </div>
        {f("company", t("Société (si c'est une entreprise)"), { autoComplete: "organization" })}
        {f("vatNumber", v.company.trim() ? t("N° de TVA ou d'entreprise") : t("N° de TVA (si entreprise)"), { placeholder: "BE0123456789" })}
      </div>
      {err ? <p className="mt-2 text-sm text-danger" role="alert">{err}</p> : null}
      <Button
        className="mt-3"
        loading={pending}
        disabled={live.length > 0}
        onClick={() => start(async () => {
          setErr(null);
          const r = await saveCustomerBilling(client.id, v);
          if (!r.ok) return setErr(r.error);
          onSaved({ company: v.company || null, vatNumber: v.vatNumber || null, street: v.street, postalCode: v.postalCode, city: v.city, country: v.country || null });
        })}
      >
        {t("Enregistrer et continuer")}
      </Button>
      {live.length ? <p className="mt-2 text-xs text-muted">Encore à remplir : {live.join(", ")}.</p> : null}
    </div>
  );
}
