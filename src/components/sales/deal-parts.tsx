"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Input } from "@/components/ui/field";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { dealName } from "@/lib/sales";
import type { DealView } from "@/server/sales";

export const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR", maximumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
export const dayText = (d: string, locale: string) => { const s = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-BE", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00Z`)); return s[0]!.toUpperCase() + s.slice(1); };

export const STAGE_TONE: Record<string, string> = { lead: "bg-surface-muted text-text", contacted: "bg-accent-soft text-accent-soft-foreground", quote: "bg-warning-soft text-warning", negotiation: "bg-warning-soft text-warning", won: "bg-success-soft text-success", lost: "bg-danger-soft text-danger" };
const DOT: Record<string, string> = { lead: "bg-border-strong", contacted: "bg-accent", quote: "bg-warning", negotiation: "bg-warning", won: "bg-success", lost: "bg-danger" };
export const StageDot = ({ stage }: { stage: string }) => <span className={cn("size-2.5 shrink-0 rounded-full", DOT[stage])} aria-hidden="true" />;

/** « A dit non » : la raison est facultative, elle sert aux Résultats. */
export function LostDialog({ deal, pending, onCancel, onConfirm }: { deal: DealView | null; pending: boolean; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const t = useT();
  const [reason, setReason] = useState("");
  return (
    <ConfirmDialog open={!!deal} title={t("{nom} a dit non ?", { nom: deal ? dealName(deal) : "" })} confirmLabel={t("Confirmer")} danger loading={pending} onCancel={() => { setReason(""); onCancel(); }} onConfirm={() => { onConfirm(reason); setReason(""); }}>
      <label htmlFor="lost-reason" className="block text-base">{t("Pour quelle raison ? (facultatif)")}</label>
      <div className="mt-3 flex flex-wrap gap-2">
        {["Trop cher", "A choisi un concurrent", "Pas de réponse", "Projet abandonné"].map((r) => <button key={r} type="button" aria-pressed={reason === t(r)} onClick={() => setReason(t(r))} className={cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors duration-150", reason === t(r) ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted")}>{t(r)}</button>)}
      </div>
      <Input id="lost-reason" className="mt-3" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={t("Autre raison…")} />
    </ConfirmDialog>
  );
}

/** Quand relancer : quatre choix courants, ou une date précise. */
export function FollowUpPicker({ id, today, value, onPick, disabled }: { id: string; today: string; value: string; onPick: (d: string) => void; disabled?: boolean }) {
  const t = useT();
  const plus = (n: number) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const pill = (on: boolean) => cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50", on ? "border-transparent bg-accent-soft text-accent-soft-foreground" : "border-border-strong hover:bg-surface-muted");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {([["Demain", 1], ["Dans 3 jours", 3], ["Dans une semaine", 7], ["Dans un mois", 30]] as const).map(([l, n]) => <button key={n} type="button" disabled={disabled} aria-pressed={value === plus(n)} onClick={() => onPick(plus(n))} className={pill(value === plus(n))}>{t(l)}</button>)}
      <label htmlFor={id} className="sr-only">{t("Autre date")}</label>
      <Input id={id} type="date" disabled={disabled} value={value} onChange={(e) => onPick(e.target.value)} className="h-11 w-44" />
      {value ? <button type="button" disabled={disabled} onClick={() => onPick("")} className="min-h-11 rounded-full px-4 text-sm font-medium text-muted transition-colors duration-150 hover:text-danger">{t("Ne pas relancer")}</button> : null}
    </div>
  );
}
