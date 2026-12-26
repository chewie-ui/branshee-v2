"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Paperclip, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ExpenseDialog } from "@/components/expenses/expense-dialog";
import { cn } from "@/lib/cn";
import { deductibleVat } from "@/lib/expenses";
import { useT } from "@/components/app-locale";

export type ExpenseRow = { id: string; date: string; supplier: string | null; category: string; description: string | null; amountCents: number; vatCents: number; proofName: string | null; proofType: string | null; hasProof: boolean; currency: string | null; originalAmountCents: number | null; originalVatCents: number | null; supplierVat: string | null; invoiceNumber: string | null; reverseCharge: string | null; reverseRate: number | null };

const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const fdate = (d: string) => new Intl.DateTimeFormat("fr-BE", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${d}T12:00:00Z`));

/** Dépenses de l'année : liste, totaux, répartition par catégorie, justificatifs manquants, export. */
export function ExpensesBoard({ year, years, rows, canManage, franchise, today, regimeKnown = true, openId, scan = false }: { scan?: boolean; regimeKnown?: boolean; openId?: string; year: number; years: number[]; rows: ExpenseRow[]; canManage: boolean; franchise: boolean; today: string }) {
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
          {/* Téléchargement : lien classique (pas de navigation de l'application vers la route d'export). */}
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
                    <span className="w-11 shrink-0 text-sm text-muted tabular-nums sm:w-14">{fdate(r.date)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.supplier || r.category}</span>
                      <span className="block truncate text-sm text-muted">{r.description || r.category}</span>
                    </span>
                    <span className="flex shrink-0 flex-col-reverse items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                      {r.hasProof ? <Paperclip className="size-4 shrink-0 text-muted" aria-label={t("Justificatif joint")} /> : <span className="shrink-0 rounded bg-warning-soft px-1.5 text-[11px] font-semibold text-warning">{t("Sans preuve")}</span>}
                      <span className="text-right font-medium tabular-nums sm:w-24">{eur(r.amountCents)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-8 text-center">
              <p className="font-medium">Aucune dépense en {year}</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">Notez chaque achat professionnel avec son justificatif (photo du ticket ou PDF) : c&apos;est ce qui réduit votre bénéfice imposable.</p>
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

      {edit ? <ExpenseDialog scan={scan} key={edit === "new" ? "new" : "copy" in edit ? `copy-${edit.copy.id}` : edit.id} row={edit === "new" ? null : "copy" in edit ? edit.copy : edit} copy={edit !== "new" && "copy" in edit} franchise={franchise} today={today} onClose={() => setEdit(null)} onDuplicate={(r) => setEdit({ copy: r })} onDone={(text) => { setEdit(null); setMsg({ ok: true, text }); router.refresh(); }} /> : null}
    </div>
  );
}
