"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Download, Loader2, Paperclip, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { cn } from "@/lib/cn";
import { EXPENSE_CATEGORIES, deductibleVat, vatFromGross } from "@/lib/expenses";
import { FX_CURRENCIES, parseAmount } from "@/lib/fx";
import { deleteExpense, quoteEuro, readExpenseDraft, saveExpense } from "@/server/actions/expenses";
import { useT } from "@/components/app-locale";

export type ExpenseRow = { id: string; date: string; supplier: string | null; category: string; description: string | null; amountCents: number; vatCents: number; proofName: string | null; proofType: string | null; hasProof: boolean; currency: string | null; originalAmountCents: number | null; originalVatCents: number | null };

const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const fdate = (d: string) => new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));

/** Dépenses de l'année : liste, totaux, répartition par catégorie, justificatifs manquants, export. */
export function ExpensesBoard({ year, years, rows, canManage, franchise, today, regimeKnown = true, openId }: { regimeKnown?: boolean; openId?: string; year: number; years: number[]; rows: ExpenseRow[]; canManage: boolean; franchise: boolean; today: string }) {
  const t = useT();
  const router = useRouter();
  const [edit, setEdit] = useState<ExpenseRow | "new" | { copy: ExpenseRow } | null>(() => (canManage && openId === "nouvelle" ? "new" : canManage && openId ? rows.find((r) => r.id === openId) ?? null : null));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const total = rows.reduce((a, r) => a + r.amountCents, 0);
  // TVA récupérable : seulement la part déductible (restaurant 0 %, véhicule 50 %…) ; le reste est une charge.
  const vat = franchise ? 0 : rows.reduce((a, r) => a + deductibleVat(r), 0);
  const missing = rows.filter((r) => !r.hasProof).length;
  const byCat = new Map<string, number>();
  for (const r of rows) byCat.set(r.category, (byCat.get(r.category) ?? 0) + r.amountCents - (franchise ? 0 : deductibleVat(r)));
  const cats = [...byCat].sort((a, b) => b[1] - a[1]);
  const max = cats[0]?.[1] ?? 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-surface-muted p-1" role="group" aria-label="Année">
          {years.map((y) => (
            <Link key={y} href={`/app/depenses?annee=${y}`} aria-current={y === year ? "page" : undefined} className={cn("h-8 rounded-md px-3 text-sm leading-8 font-medium", y === year ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text")}>{y}</Link>
          ))}
        </div>
        <div className="ml-auto flex gap-2 sky:max-sm:w-full sky:max-sm:flex-wrap sky:max-sm:[&>*]:whitespace-nowrap sky:max-sm:[&>*]:grow">
          {/* Téléchargement : lien classique (pas de navigation de l'app vers la route d'export). */}
          <a href={`/app/depenses/export?annee=${year}`} download className="inline-flex h-10 items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><Download className="size-4" aria-hidden="true" />{t("Exporter (CSV)")}</a>
          {canManage ? <Button icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => { setMsg(null); setEdit("new"); }}>{t("Nouvelle dépense")}</Button> : null}
        </div>
      </div>
      {msg ? <p className={cn("rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}

      {/* Franchise : la TVA payée n'est pas récupérable, le total TVAC est le vrai coût (pas de carte TVA à 0 €). */}
      <div className={cn("grid gap-3", franchise ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
        <Card className="p-4"><p className="text-sm text-muted">Total {year}</p><p className="mt-1 text-xl font-semibold tabular-nums">{eur(total)}</p><p className="text-xs text-muted">{rows.length} dépense{rows.length > 1 ? "s" : ""}, TVA comprise</p></Card>
        {franchise ? (
          <Card className="p-4"><p className="text-sm text-muted">{t("Votre coût réel")}</p><p className="mt-1 text-xl font-semibold tabular-nums">{eur(total)}</p><p className="text-xs text-muted">{regimeKnown ? t("En franchise, la TVA payée n'est pas récupérable : elle fait partie du coût.") : <>Votre régime de TVA n&apos;est pas encore indiqué : la TVA payée est comptée dans le coût. <Link href="/app/factures/reglages?voir=tva#tva" className="font-medium text-accent hover:underline">L&apos;indiquer</Link></>}</p></Card>
        ) : (
          <>
            <Card className="p-4"><p className="text-sm text-muted">{t("Hors TVA")}</p><p className="mt-1 text-xl font-semibold tabular-nums">{eur(total - vat)}</p><p className="text-xs text-muted">{t("Ce qui réduit votre bénéfice (TVA non récupérable comprise)")}</p></Card>
            <Card className="p-4"><p className="text-sm text-muted">{t("TVA récupérable")}</p><p className="mt-1 text-xl font-semibold tabular-nums">{eur(vat)}</p><p className="text-xs text-muted">{t("À déduire dans votre déclaration TVA (restaurant : 0 %, voiture : 50 % au plus)")}</p></Card>
          </>
        )}
      </div>
      {missing ? <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning"><Paperclip className="mr-1.5 inline size-4" aria-hidden="true" />{missing} dépense{missing > 1 ? "s" : ""} sans justificatif. Gardez une preuve pour chaque frais, votre comptable vous la demandera.</p> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card className="overflow-hidden">
          {rows.length ? (
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id}>
                  <button type="button" disabled={!canManage} onClick={() => { setMsg(null); setEdit(r); }} className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors enabled:hover:bg-surface-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-default">
                    <span className="w-14 shrink-0 text-sm text-muted tabular-nums">{fdate(r.date)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.supplier || r.category}</span>
                      <span className="block truncate text-sm text-muted">{r.description || r.category}</span>
                    </span>
                    {r.hasProof ? <Paperclip className="size-4 shrink-0 text-muted" aria-label={t("Justificatif joint")} /> : <span className="shrink-0 rounded bg-warning-soft px-1.5 text-[11px] font-semibold text-warning">{t("Sans preuve")}</span>}
                    <span className="w-24 shrink-0 text-right font-medium tabular-nums">{eur(r.amountCents)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-8 text-center">
              <p className="font-medium">Aucune dépense en {year}</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Notez chaque achat pro avec son justificatif (photo du ticket ou PDF) : c&apos;est ce qui réduit votre bénéfice imposable.</p>
              {canManage ? <Button className="mt-4" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setEdit("new")}>{t("Ajouter une dépense")}</Button> : null}
            </div>
          )}
        </Card>
        {cats.length ? (
          <Card>
            <CardHeader title={t("Par catégorie")} description={t("Hors TVA")} />
            <ul className="space-y-3 p-5">
              {cats.map(([c, v]) => (
                <li key={c}>
                  <div className="flex justify-between gap-2 text-sm"><span className="truncate">{c}</span><span className="tabular-nums">{eur(v)}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-muted"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (v / max) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      {edit ? <ExpenseDialog key={edit === "new" ? "new" : "copy" in edit ? `copy-${edit.copy.id}` : edit.id} row={edit === "new" ? null : "copy" in edit ? edit.copy : edit} copy={edit !== "new" && "copy" in edit} franchise={franchise} today={today} onClose={() => setEdit(null)} onDuplicate={(r) => setEdit({ copy: r })} onDone={(text) => { setEdit(null); setMsg({ ok: true, text }); router.refresh(); }} /> : null}
    </div>
  );
}

function ExpenseDialog({ row, copy = false, franchise, today, onClose, onDone, onDuplicate }: { row: ExpenseRow | null; copy?: boolean; franchise: boolean; today: string; onClose: () => void; onDone: (text: string) => void; onDuplicate: (r: ExpenseRow) => void }) {
  const t = useT();
  const ref = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Une pièce déjà enregistrée en devise se rouvre dans sa devise, avec son montant d'origine :
  // c'est ce que l'utilisateur reconnaît sur son justificatif.
  const orig = row && row.currency ? { currency: row.currency, amount: row.originalAmountCents ?? row.amountCents, vat: row.originalVatCents ?? row.vatCents } : null;
  const [amount, setAmount] = useState(row ? ((orig?.amount ?? row.amountCents) / 100).toFixed(2).replace(".", ",") : "");
  const [vat, setVat] = useState(row ? String((orig?.vat ?? row.vatCents) / 100) : "");
  const [currency, setCurrency] = useState(orig?.currency ?? "EUR");
  const [date, setDate] = useState(copy ? today : (row?.date ?? today));
  const [quote, setQuote] = useState<{ cents: number; rate: number; rateDate: string } | { error: string } | null>(null);
  const [picked, setPicked] = useState<{ name: string; url: string; image: boolean } | null>(null);
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState<string | null>(null);
  const [removeProof, setRemoveProof] = useState(false);
  // Questions posées par la vérification, et le fait qu'on y ait répondu.
  const [checks, setChecks] = useState<{ field: string; message: string }[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Conversion en direct : l'équivalent en euros et le taux retenu s'affichent avant d'enregistrer.
  useEffect(() => {
    const n = parseAmount(amount);
    const needed = currency !== "EUR" && n !== null && n > 0;
    let alive = true;
    // Un court délai laisse finir la frappe avant d'interroger les taux.
    const id = setTimeout(async () => {
      if (!needed) return alive ? setQuote(null) : undefined;
      const r = await quoteEuro(amount, currency, date).catch(() => ({ ok: false as const, error: t("Conversion impossible pour le moment.") }));
      if (alive) setQuote(r.ok ? { cents: r.cents, rate: r.rate, rateDate: r.rateDate } : { error: r.error });
    }, needed ? 400 : 0);
    return () => { alive = false; clearTimeout(id); };
  }, [amount, currency, date, t]);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  // Ce qu'on montre : le fichier qu'on vient de choisir, sinon celui déjà enregistré.
  const stored = !!row?.hasProof && !picked && !removeProof && !copy;
  const storedUrl = row ? `/app/depenses/${row.id}/justificatif` : "";
  const preview = picked ?? (stored ? { url: storedUrl, image: !row?.proofType?.includes("pdf"), name: row?.proofName ?? "" } : null);

  /**
   * Joindre une pièce, c'est aussi la faire lire : l'IA remplit ce qui est encore vide.
   * On ne remplace jamais ce qui a été tapé — la lecture propose, l'utilisateur garde la main.
   */
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (picked) URL.revokeObjectURL(picked.url);
    setPicked(f ? { name: f.name, url: URL.createObjectURL(f), image: f.type.startsWith("image/") } : null);
    setRemoveProof(false);
    setReadNote(null);
    if (!f) return;
    const fd = new FormData();
    fd.set("proof", f);
    setReading(true);
    void readExpenseDraft(fd)
      .catch(() => ({ ok: false as const, error: t("La lecture n'a pas abouti : complétez les champs à la main.") }))
      .then((r) => {
        setReading(false);
        if (!r.ok) return setReadNote(r.error);
        // La lecture arrive après coup : on relit les champs tels qu'ils sont à cet instant.
        const current = (sel: string) => ref.current?.querySelector<HTMLInputElement>(sel)?.value ?? "";
        const filled: string[] = [];
        if (r.currency && r.currency !== "EUR") { setCurrency(r.currency); filled.push(t("devise")); }
        if (r.date) { setDate(r.date); filled.push("date"); }
        if (r.amount && !parseAmount(current("#ex-amount"))) { setAmount(r.amount); filled.push(t("montant")); }
        if (r.vat && !franchise && !parseAmount(current("#ex-vat"))) { setVat(r.vat); filled.push("TVA"); }
        if (r.supplier) {
          const input = ref.current?.querySelector<HTMLInputElement>("#ex-supplier");
          if (input && !input.value.trim()) { input.value = r.supplier; filled.push(t("fournisseur")); }
        }
        if (r.category) {
          const select = ref.current?.querySelector<HTMLSelectElement>("#ex-cat");
          if (select) { select.value = r.category; filled.push(t("catégorie")); }
        }
        setReadNote(filled.length ? `${t("Lu sur le justificatif :")} ${filled.join(", ")}. ${t("Vérifiez avant d'enregistrer.")}` : t("Rien n'a pu être lu : complétez les champs à la main."));
      });
  };

  const gross = Math.round((Number(amount.replace(",", ".")) || 0) * 100);
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("amount", amount.replace(",", "."));
    fd.set("vat", franchise ? "0" : vat.replace(",", ".") || "0");
    fd.set("currency", currency);
    if (removeProof) fd.set("removeProof", "1");
    if (confirmed) fd.set("confirmed", "1");
    start(async () => {
      setError(null);
      setChecks([]);
      const r = await saveExpense(fd).catch(() => ({ ok: false as const, error: t("Envoi impossible. Vérifiez votre connexion et réessayez.") }));
      if (!r.ok) {
        // Questions de cohérence : on les montre, et le même bouton enregistre quand même au coup suivant.
        if ("confirm" in r) { setChecks(r.confirm); setConfirmed(true); return; }
        return setError(r.error);
      }
      onDone(r.message ?? t("Enregistré."));
    });
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="exp-title">
      <button type="button" className="absolute inset-0 bg-black/30" aria-label={t("Fermer")} tabIndex={-1} onClick={onClose} />
      <form ref={ref} onSubmit={submit} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-6 shadow-xl sm:rounded-2xl" noValidate>
        <h2 id="exp-title" className="text-lg font-semibold">{copy ? t("Copie de la dépense") : row ? t("Modifier la dépense") : t("Nouvelle dépense")}</h2>
        {copy ? <p className="mt-1 text-sm text-muted">{t("Mêmes infos que l'originale : changez la date et ajoutez la nouvelle facture.")}</p> : null}
        {row && !copy ? <input type="hidden" name="id" value={row.id} /> : null}
        {row && copy ? <input type="hidden" name="copyOf" value={row.id} /> : null}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Date" htmlFor="ex-date"><Input id="ex-date" name="date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setConfirmed(false); setChecks([]); }} required /></Field>
          <Field label={t("Montant payé (TVAC)")} htmlFor="ex-amount">
            <div className="flex gap-2">
              <Input id="ex-amount" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setConfirmed(false); setChecks([]); }} placeholder="0,00" className="min-w-0 flex-1" required />
              <Select aria-label={t("Devise")} value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-24 shrink-0">
                {FX_CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </div>
          </Field>
          {currency !== "EUR" ? (
            <p className="text-sm sm:col-span-2" role="status">
              {quote && "cents" in quote ? (
                <>
                  <span className="font-semibold">{t("Soit")} {eur(quote.cents)}</span>
                  <span className="text-muted"> · {t("taux BCE du")} {new Date(quote.rateDate).toLocaleDateString("fr-BE")} : 1 € = {quote.rate} {currency}</span>
                </>
              ) : quote && "error" in quote ? (
                <span className="text-danger">{quote.error}</span>
              ) : (
                <span className="text-muted">{t("Conversion en cours…")}</span>
              )}
            </p>
          ) : null}
          <Field label={t("Fournisseur")} htmlFor="ex-supplier"><Input id="ex-supplier" name="supplier" defaultValue={row?.supplier ?? ""} maxLength={120} placeholder={t("Ex. : Proximus, Brico…")} /></Field>
          <Field label={t("Catégorie")} htmlFor="ex-cat">
            <Select id="ex-cat" name="category" defaultValue={row?.category ?? EXPENSE_CATEGORIES[0]}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
          {!franchise ? (
            <div className="sm:col-span-2">
              <Field label={t("Dont TVA")} htmlFor="ex-vat"><Input id="ex-vat" inputMode="decimal" value={vat} onChange={(e) => { setVat(e.target.value); setConfirmed(false); setChecks([]); }} placeholder="0,00" /></Field>
              <div className="mt-2 flex flex-wrap gap-2">
                {[21, 12, 6].map((rate) => (
                  <button key={rate} type="button" disabled={!gross} onClick={() => setVat((vatFromGross(gross, rate) / 100).toFixed(2).replace(".", ","))} className="rounded-full border border-border px-3 py-1 text-xs hover:border-accent hover:text-accent disabled:opacity-40">TVA {rate} %</button>
                ))}
                <button type="button" onClick={() => setVat("0")} className="rounded-full border border-border px-3 py-1 text-xs hover:border-accent hover:text-accent">{t("Sans TVA")}</button>
              </div>
            </div>
          ) : null}
          <Field label={t("Description (facultatif)")} htmlFor="ex-desc" className="sm:col-span-2"><Input id="ex-desc" name="description" defaultValue={row?.description ?? ""} maxLength={300} /></Field>
        </div>
        <div className="mt-4">
          <p className="text-sm font-medium">Justificatif</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label htmlFor="ex-file" className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong px-3 text-sm font-medium hover:bg-surface-muted focus-within:outline-2 focus-within:outline-accent">
              <Upload className="size-4" aria-hidden="true" />{(row?.hasProof && !copy) || picked ? "Remplacer" : t("Photo du ticket ou PDF")}
            </label>
            <input id="ex-file" name="proof" type="file" accept="image/*,application/pdf" className="sr-only" onChange={onPick} />
            <span className="text-sm text-muted">{picked?.name ?? (row?.hasProof && !removeProof && !copy ? row.proofName : t("Aucun fichier"))}</span>
            {stored ? (
              <>
                <a href={storedUrl} target="_blank" rel="noopener" className="text-sm font-medium text-accent hover:text-accent-hover">{t("Ouvrir")}</a>
                <button type="button" className="text-sm font-medium text-danger" onClick={() => setRemoveProof(true)}>{t("Retirer")}</button>
              </>
            ) : null}
          </div>
          {preview ? (
            <div className="mt-3 overflow-hidden rounded-xl border border-border bg-surface-muted">
              {preview.image ? (
                // next/image ne sait pas optimiser un fichier local ni une route privée : on affiche l'image telle quelle.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview.url} alt={t("Aperçu du justificatif")} className="max-h-72 w-full bg-surface object-contain" />
              ) : (
                <iframe src={preview.url} title={t("Aperçu du justificatif")} className="h-72 w-full bg-surface" />
              )}
            </div>
          ) : null}
          {reading ? <p className="mt-2 flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{t("Lecture du justificatif…")}</p> : null}
          {readNote ? <p className="mt-2 text-sm text-muted" role="status">{readNote}</p> : null}
          <p className="mt-1 text-xs text-muted">{t("10 Mo maximum. Le fichier est chiffré sur nos serveurs.")}</p>
        </div>
        {checks.length ? (
          <div className="mt-4 rounded-xl border border-warning/40 bg-warning-soft p-4" role="alert">
            <p className="text-sm font-semibold">{checks.length > 1 ? t("Deux choses à vérifier") : t("Une chose à vérifier")}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {checks.map((c) => <li key={c.field + c.message}>{c.message}</li>)}
            </ul>
            <p className="mt-2 text-sm text-muted">{t("Corrigez ci-dessus, ou enregistrez quand même si c'est juste.")}</p>
          </div>
        ) : null}
        {error ? <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{error}</p> : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {row && !copy ? (
            <span className="flex gap-1 sm:mr-auto">
              <Button type="button" variant="ghost" className="text-danger" icon={<Trash2 className="size-4" aria-hidden="true" />} onClick={() => setConfirm(true)} disabled={pending}>Supprimer</Button>
              <Button type="button" variant="ghost" icon={<Copy className="size-4" aria-hidden="true" />} onClick={() => onDuplicate(row)} disabled={pending}>{t("Dupliquer")}</Button>
            </span>
          ) : <span className="sm:mr-auto" />}
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>{t("Annuler")}</Button>
          <Button type="submit" loading={pending}>{t("Enregistrer")}</Button>
        </div>
      </form>
      <ConfirmDialog open={confirm} title={t("Supprimer cette dépense ?")} confirmLabel="Supprimer" danger loading={pending} onCancel={() => setConfirm(false)} onConfirm={() => row && start(async () => { const r = await deleteExpense(row.id); if (!r.ok) { setConfirm(false); return setError(r.error); } onDone(r.message ?? "Supprimée."); })}>
        {t("La dépense et son justificatif sont supprimés définitivement.")}
      </ConfirmDialog>
    </div>
  );
}
