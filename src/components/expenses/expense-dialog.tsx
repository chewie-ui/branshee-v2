"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Copy, Files, FileText, Loader2, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Steps } from "@/components/ui/steps";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import type { ExpenseRow } from "@/components/expenses/expenses-board";
import { cn } from "@/lib/cn";
import { isOssVat, vatNumberOk } from "@/lib/expense-check";
import { EXPENSE_CATEGORIES, vatFromGross, vatShare } from "@/lib/expenses";
import { FX_CURRENCIES, parseAmount } from "@/lib/fx";
import { deleteExpense, quoteEuro, readExpenseDraft, saveExpense } from "@/server/actions/expenses";
import { useT } from "@/components/app-locale";

const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const comma = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const cents = (v: string) => Math.round((parseAmount(v) ?? 0) * 100);
const PROOF = 0, AMOUNT = 1, DETAILS = 2;

/** Une dépense en trois écrans : le justificatif (lu automatiquement), le montant, puis à qui et pour quoi. */
export function ExpenseDialog({ row, copy = false, franchise, today, scan, onClose, onDone, onDuplicate }: { row: ExpenseRow | null; copy?: boolean; franchise: boolean; today: string; scan: boolean; onClose: () => void; onDone: (text: string) => void; onDuplicate: (r: ExpenseRow) => void }) {
  const t = useT();
  const editing = !!row && !copy;
  const [step, setStep] = useState(editing ? AMOUNT : PROOF);
  const [reached, setReached] = useState(editing ? DETAILS : PROOF);
  const title = useRef<HTMLHeadingElement>(null);
  // Une pièce enregistrée en devise se rouvre dans sa devise, avec son montant d'origine : celui du justificatif.
  const orig = row?.currency ? { currency: row.currency, amount: row.originalAmountCents ?? row.amountCents, vat: row.originalVatCents ?? row.vatCents } : null;
  const [v, setV] = useState({
    amount: row ? comma(orig?.amount ?? row.amountCents) : "",
    vat: row ? comma(orig?.vat ?? row.vatCents) : "",
    currency: orig?.currency ?? "EUR",
    date: copy ? today : (row?.date ?? today),
    supplier: row?.supplier ?? "",
    category: row?.category ?? "",
    description: row?.description ?? "",
    supplierVat: row?.supplierVat ?? "",
    number: copy ? "" : (row?.invoiceNumber ?? ""),
    rc: row?.reverseCharge ?? "",
    rcRate: String(row?.reverseRate ?? 21),
  });
  const [rate, setRate] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Questions posées par la vérification du serveur, et le fait qu'on les ait vues.
  const [checks, setChecks] = useState<{ field: string; message: string }[]>([]);
  const set = (patch: Partial<typeof v>) => { setError(null); setChecks([]); setV((o) => ({ ...o, ...patch })); };
  const [quote, setQuote] = useState<{ cents: number; rate: number; rateDate: string } | { error: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [picked, setPicked] = useState<{ name: string; url: string; image: boolean } | null>(null);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [removeProof, setRemoveProof] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => { title.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Conversion en direct : l'équivalent en euros et le taux retenu s'affichent avant d'enregistrer.
  useEffect(() => {
    const needed = v.currency !== "EUR" && cents(v.amount) > 0;
    let alive = true;
    const id = setTimeout(async () => {
      if (!needed) return alive ? setQuote(null) : undefined;
      const r = await quoteEuro(v.amount, v.currency, v.date).catch(() => ({ ok: false as const, error: t("Conversion impossible pour le moment.") }));
      if (alive) setQuote(r.ok ? { cents: r.cents, rate: r.rate, rateDate: r.rateDate } : { error: r.error });
    }, needed ? 400 : 0);
    return () => { alive = false; clearTimeout(id); };
  }, [v.amount, v.currency, v.date, t]);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  const stored = !!row?.hasProof && !picked && !removeProof && !copy;
  const storedUrl = row ? `/app/depenses/${row.id}/justificatif` : "";
  const preview = picked ?? (stored ? { url: storedUrl, image: !row?.proofType?.includes("pdf"), name: row?.proofName ?? "" } : null);

  const go = (i: number) => { setError(null); setStep(i); setReached((r) => Math.max(r, i)); };
  /** Joindre une pièce, c'est aussi la faire lire. La lecture remplit les cases vides, jamais ce qui a été tapé. */
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setFile(f);
    setPicked({ name: f.name, url: URL.createObjectURL(f), image: f.type.startsWith("image/") });
    setRemoveProof(false);
    setNote(null);
    if (!scan) return go(AMOUNT);
    const fd = new FormData();
    fd.set("proof", f);
    setReading(true);
    void readExpenseDraft(fd)
      .catch(() => ({ ok: false as const, error: t("La lecture n'a pas abouti : complétez les champs à la main.") }))
      .then((r) => {
        setReading(false);
        setNote(r.ok ? t("Lu sur le justificatif. Comparez avec la pièce.") : r.error);
        if (r.ok)
          setV((o) => {
            const blank = !parseAmount(o.amount);
            return {
              ...o,
              amount: blank && r.amount ? r.amount : o.amount,
              currency: blank && r.currency ? r.currency : o.currency,
              date: r.date && o.date === today ? r.date : o.date,
              vat: !franchise && !o.vat.trim() && r.vat ? r.vat : o.vat,
              supplier: o.supplier.trim() || (r.supplier ?? ""),
              category: o.category || (r.category ?? ""),
              supplierVat: o.supplierVat.trim() || (r.supplierVat ?? ""),
              number: o.number.trim() || (r.number ?? ""),
            };
          });
        setStep((s) => (s === PROOF ? AMOUNT : s));
        setReached((x) => Math.max(x, AMOUNT));
      });
  };

  const gross = cents(v.amount);
  const vatCents = franchise ? 0 : cents(v.vat);
  const setAmount = (amount: string) => set({ amount, ...(rate !== null ? { vat: comma(vatFromGross(cents(amount), rate)) } : {}) });
  const pickRate = (r: number) => { setRate(r); set({ vat: comma(r ? vatFromGross(gross, r) : 0) }); };
  const foreignVat = isOssVat(v.supplierVat) || (/^(?!BE)[A-Z]{2}\d*/i.test(v.supplierVat.trim()) && v.supplierVat.trim().length > 4);
  // Facture sans TVA : si le vendeur est étranger, la TVA belge est à déclarer par l'acheteur.
  const askForeign = vatCents === 0 && (foreignVat || v.currency !== "EUR" || !!v.rc || !franchise);
  const isRc = ["eu", "eu_goods", "non_eu"].includes(v.rc);

  const problem = (s: number): string | null => {
    if (s === AMOUNT) {
      if (!v.date) return t("Indiquez la date du ticket.");
      if (gross <= 0) return t("Indiquez le montant payé.");
      if (!franchise && !v.vat.trim()) return t("Choisissez le taux de TVA, ou « Sans TVA ».");
      if (vatCents > gross) return t("La TVA ne peut pas dépasser le montant payé.");
      if (v.currency !== "EUR" && quote && "error" in quote) return quote.error;
    }
    if (s === DETAILS) {
      if (!v.supplier.trim()) return t("Indiquez le fournisseur.");
      if (!v.category) return t("Choisissez une catégorie.");
      if (!vatNumberOk(v.supplierVat)) return t("Le n° de TVA du fournisseur n'est pas valable. Corrigez-le, ou laissez la case vide.");
      if (vatCents === 0 && foreignVat && !v.rc) return t("Fournisseur étranger sans TVA : indiquez ce que vous avez acheté.");
    }
    return null;
  };
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (step === PROOF) return go(AMOUNT);
    for (const s of step === DETAILS ? [AMOUNT, DETAILS] : [step]) { const p = problem(s); if (p) { setStep(s); return setError(p); } }
    if (step !== DETAILS) return go(step + 1);
    const fd = new FormData();
    if (editing) fd.set("id", row!.id);
    if (row && copy) fd.set("copyOf", row.id);
    if (file) fd.set("proof", file);
    if (removeProof) fd.set("removeProof", "1");
    if (checks.length) fd.set("confirmed", "1");
    for (const [k, x] of Object.entries({ date: v.date, amount: (gross / 100).toFixed(2), vat: (vatCents / 100).toFixed(2), currency: v.currency, supplier: v.supplier, category: v.category, description: v.description, supplierVat: v.supplierVat, invoiceNumber: v.number, reverseCharge: askForeign ? v.rc : "", reverseRate: v.rcRate })) fd.set(k, x);
    start(async () => {
      setError(null);
      const r = await saveExpense(fd).catch(() => ({ ok: false as const, error: t("Envoi impossible. Vérifiez votre connexion et réessayez.") }));
      if (r.ok) return onDone(r.message ?? t("Enregistré."));
      // Questions de cohérence : on les montre, et le même bouton enregistre quand même au coup suivant.
      if ("confirm" in r) return setChecks(r.confirm);
      setError(r.error);
    });
  };

  const chip = (on: boolean) => cn("h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40", on ? "border-accent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");
  const shownRate = rate ?? (v.vat.trim() && gross ? [21, 12, 6].find((x) => Math.abs(vatFromGross(gross, x) - vatCents) <= 1) ?? (vatCents === 0 ? 0 : null) : null);
  const share = v.category ? vatShare(v.category) : 1;
  const TITLES = [t("Le ticket ou la facture"), t("Combien ?"), t("À qui, et pour quoi ?")];
  const wide = !!preview && step !== PROOF;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="exp-title">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <form onSubmit={submit} className={cn("relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface shadow-xl sm:rounded-[28px]", wide ? "sm:max-w-4xl" : "sm:max-w-lg")} noValidate>
        <header className="px-5 pt-4 sm:px-7 sm:pt-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-muted">{copy ? t("Copie de la dépense") : row ? t("Modifier la dépense") : t("Nouvelle dépense")}</p>
            <button type="button" onClick={onClose} aria-label={t("Fermer")} className="-mr-2 flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><X className="size-5" aria-hidden="true" /></button>
          </div>
          <Steps labels={[t("Justificatif"), t("Montant"), t("Détails")]} current={step} reached={reached} onGo={go} label={t("Étapes")} />
        </header>

        <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7", wide && "sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] sm:gap-7")}>
          {wide ? (
            <a href={preview!.url} target="_blank" rel="noopener" className="mb-5 block self-start overflow-hidden rounded-2xl bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent sm:mb-0" aria-label={t("Ouvrir le justificatif en grand")}>
              {preview!.image ? (
                // next/image ne sait pas optimiser un fichier local ni une route privée : on affiche l'image telle quelle.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview!.url} alt={t("Aperçu du justificatif")} className="max-h-36 w-full object-contain sm:max-h-[26rem]" />
              ) : (
                <>
                  <span className="flex items-center gap-3 p-4 text-sm font-medium sm:hidden"><FileText className="size-5 text-muted" aria-hidden="true" />{t("Ouvrir le PDF")}</span>
                  <iframe src={preview!.url} title={t("Aperçu du justificatif")} tabIndex={-1} className="pointer-events-none hidden h-[26rem] w-full bg-white sm:block" />
                </>
              )}
            </a>
          ) : null}

          <div className="min-w-0 space-y-5">
            <h2 id="exp-title" ref={title} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">{TITLES[step]}</h2>
            {note && step !== PROOF ? <p className="-mt-2 text-sm text-muted" role="status">{note}</p> : null}

            {step === PROOF ? (
              <>
                <label className={cn("flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border-strong p-5 text-center transition-colors hover:border-accent hover:bg-accent-soft/40 has-focus-visible:outline-2 has-focus-visible:outline-accent", reading && "pointer-events-none")}>
                  {reading ? <Loader2 className="size-9 animate-spin text-accent" aria-hidden="true" /> : <Upload className="size-9 text-accent" strokeWidth={1.75} aria-hidden="true" />}
                  <span className="text-lg font-semibold" role={reading ? "status" : undefined}>{reading ? t("Lecture du justificatif…") : preview ? t("Remplacer le justificatif") : t("Photo du ticket ou PDF")}</span>
                  <span className="max-w-full text-sm break-words text-muted">{preview ? preview.name : scan ? t("Les cases sont remplies automatiquement.") : t("10 Mo maximum.")}</span>
                  <input id="ex-file" type="file" accept="image/*,application/pdf" className="sr-only" onChange={onPick} disabled={reading} />
                </label>
                {stored ? (
                  <div className="flex flex-wrap gap-2">
                    <a href={storedUrl} target="_blank" rel="noopener" className="inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium text-accent hover:bg-surface-muted">{t("Ouvrir")}</a>
                    <Button type="button" variant="ghost" className="text-danger" onClick={() => setRemoveProof(true)}>{t("Retirer")}</Button>
                  </div>
                ) : null}
                {/* Le champ vit dans la page (pieces-inbox) : les pièces y sont lues deux fois et contrôlées une par une. */}
                {!row && scan && !picked ? <label htmlFor="pieces-file" onClick={() => setTimeout(onClose, 300)} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-surface-muted px-4 text-sm font-medium transition-colors hover:bg-accent-soft hover:text-accent-soft-foreground"><Files className="size-5" aria-hidden="true" />{t("Plusieurs tickets à la fois")}</label> : null}
                {preview ? null : <p className="text-sm text-muted">{t("La loi demande une preuve pour chaque frais. Vous pouvez l'ajouter plus tard.")}</p>}
              </>
            ) : null}

            {step === AMOUNT ? (
              <>
                <Field label={t("Montant payé, TVA comprise")} htmlFor="ex-amount">
                  <div className="flex gap-2">
                    <Input id="ex-amount" inputMode="decimal" value={v.amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" className="min-w-0 flex-1 text-lg font-semibold tabular-nums" />
                    <div className="w-28 shrink-0"><Select aria-label={t("Devise")} value={v.currency} onChange={(e) => set({ currency: e.target.value })}>{FX_CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
                  </div>
                </Field>
                {v.currency !== "EUR" ? (
                  <p className="-mt-2 text-sm" role="status">
                    {quote && "cents" in quote ? <><span className="font-semibold">{t("Soit")} {eur(quote.cents)}</span><span className="text-muted"> · {t("taux BCE du")} {new Date(quote.rateDate).toLocaleDateString("fr-BE")}</span></> : quote ? <span className="text-danger">{quote.error}</span> : gross ? <span className="text-muted">{t("Conversion en cours…")}</span> : null}
                  </p>
                ) : null}
                {franchise ? null : (
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">{t("TVA sur le ticket")}</legend>
                    <div className="flex flex-wrap gap-2">
                      {[21, 12, 6].map((x) => <button key={x} type="button" disabled={!gross} aria-pressed={shownRate === x} onClick={() => pickRate(x)} className={chip(shownRate === x)}>{x} %</button>)}
                      <button type="button" aria-pressed={shownRate === 0} onClick={() => pickRate(0)} className={chip(shownRate === 0)}>{t("Sans TVA")}</button>
                    </div>
                    <div className="mt-3 max-w-48"><Field label={t("Montant de la TVA")} htmlFor="ex-vat"><Input id="ex-vat" inputMode="decimal" className="tabular-nums" value={v.vat} onChange={(e) => { setRate(null); set({ vat: e.target.value }); }} placeholder="0,00" /></Field></div>
                  </fieldset>
                )}
                <div className="max-w-48"><Field label={t("Date du ticket")} htmlFor="ex-date"><Input id="ex-date" type="date" value={v.date} onChange={(e) => set({ date: e.target.value })} /></Field></div>
              </>
            ) : null}

            {step === DETAILS ? (
              <>
                <Field label={t("Fournisseur")} htmlFor="ex-supplier"><Input id="ex-supplier" value={v.supplier} onChange={(e) => set({ supplier: e.target.value })} maxLength={120} placeholder={t("Ex. : Proximus, Brico…")} /></Field>
                <Field label={t("Catégorie")} htmlFor="ex-cat" hint={!franchise && share < 1 ? (share === 0 ? t("TVA non déductible pour cette catégorie (loi belge).") : t("TVA déductible à 50 % au plus (véhicule).")) : undefined}>
                  <Select id="ex-cat" value={v.category} onChange={(e) => set({ category: e.target.value })}><option value="">{t("Choisir…")}</option>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
                </Field>
                {askForeign ? (
                  <div className={cn("grid gap-3", isRc && "sm:grid-cols-[1fr_6.5rem]")}>
                    <Field label={t("Fournisseur étranger ?")} htmlFor="ex-rc" hint={isRc ? t("La TVA belge s'ajoute à votre déclaration.") : undefined}>
                      <Select id="ex-rc" value={v.rc} onChange={(e) => set({ rc: e.target.value })}>
                        <option value="">{foreignVat ? t("Choisir…") : t("Non")}</option>
                        <option value="eu">{t("Oui, un service d'une entreprise de l'UE")}</option>
                        <option value="eu_goods">{t("Oui, des biens d'une entreprise de l'UE")}</option>
                        <option value="non_eu">{t("Oui, un service d'une entreprise hors UE")}</option>
                        {foreignVat ? <option value="none">{t("Pas de TVA, c'est normal (exonéré…)")}</option> : null}
                      </Select>
                    </Field>
                    {isRc ? <Field label={t("Taux belge")} htmlFor="ex-rcrate"><Select id="ex-rcrate" value={v.rcRate} onChange={(e) => set({ rcRate: e.target.value })}>{[21, 12, 6].map((x) => <option key={x} value={x}>{x} %</option>)}</Select></Field> : null}
                  </div>
                ) : null}
                <details className="group" open={!!(v.supplierVat || v.number || v.description) || undefined}>
                  <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-medium text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">{t("N° de facture, TVA du fournisseur, note")}</summary>
                  <div className="mt-2 grid gap-4 sm:grid-cols-2">
                    <Field label={t("N° de la facture")} htmlFor="ex-number"><Input id="ex-number" value={v.number} onChange={(e) => set({ number: e.target.value })} maxLength={60} /></Field>
                    <Field label={t("TVA du fournisseur")} htmlFor="ex-svat"><Input id="ex-svat" value={v.supplierVat} onChange={(e) => set({ supplierVat: e.target.value })} placeholder="BE0…" maxLength={30} /></Field>
                    <Field label={t("Note")} htmlFor="ex-desc" className="sm:col-span-2"><Input id="ex-desc" value={v.description} onChange={(e) => set({ description: e.target.value })} maxLength={300} /></Field>
                  </div>
                </details>
                {checks.length ? (
                  <div className="rounded-2xl bg-warning-soft p-4" role="alert">
                    <p className="font-semibold">{checks.length > 1 ? t("Quelques points à vérifier") : t("Une chose à vérifier")}</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{checks.map((c) => <li key={c.field + c.message}>{c.message}</li>)}</ul>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-border px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-7 sm:py-5">
          {error ? <p className="mb-1 w-full rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">{error}</p> : null}
          {step > PROOF && !editing ? <Button type="button" variant="ghost" icon={<ArrowLeft className="size-4" aria-hidden="true" />} onClick={() => go(step - 1)} disabled={pending}>{t("Retour")}</Button> : null}
          {editing ? (
            <>
              <Button type="button" variant="ghost" className="px-3 text-danger" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setConfirm(true)} disabled={pending}>{t("Supprimer")}</Button>
              <Button type="button" variant="ghost" className="px-3" icon={<Copy className="size-4" aria-hidden="true" />} onClick={() => onDuplicate(row!)} disabled={pending}>{t("Dupliquer")}</Button>
            </>
          ) : null}
          <Button type="submit" className="ml-auto min-w-36" loading={pending} variant={step === PROOF && !preview ? "secondary" : "primary"}>
            {step === DETAILS ? (checks.length ? t("Enregistrer quand même") : t("Enregistrer")) : step === PROOF && !preview ? t("Continuer sans") : t("Continuer")}
            {step === DETAILS ? null : <ArrowRight className="size-4" aria-hidden="true" />}
          </Button>
        </footer>
      </form>
      <ConfirmDialog open={confirm} title={t("Supprimer cette dépense ?")} confirmLabel={t("Supprimer")} danger loading={pending} onCancel={() => setConfirm(false)} onConfirm={() => row && start(async () => { const r = await deleteExpense(row.id); if (!r.ok) { setConfirm(false); return setError(r.error); } onDone(r.message ?? t("Supprimé.")); })}>
        {t("La dépense et son justificatif sont supprimés définitivement.")}
      </ConfirmDialog>
    </div>
  );
}
