"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, ReceiptText, Undo2 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { intlLocale } from "@/lib/i18n/app";
import { refundSale } from "@/server/actions/pos";

type Row = { id: string; number: string; total: number; method: string; status: string; createdAt: string; what: string };
const eur = (c: number) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(c / 100);
const PAID: Record<string, string> = { cash: "En espèces", card: "Par carte", other: "Autre" };
const ACTION = "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-base font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent";

/** Les ventes jour par jour : ce qui a été vendu, comment c'est payé, le ticket à réimprimer. */
export function SalesList({ rows, canRefund, tz }: { rows: Row[]; canRefund: boolean; tz: string }) {
  const t = useT();
  const router = useRouter();
  const [refund, setRefund] = useState<Row | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const day = new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: tz, weekday: "long", day: "numeric", month: "long" });
  const hour = new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  if (!rows.length) return <Card className="p-10 text-center"><ReceiptText className="mx-auto size-10 text-accent" aria-hidden="true" /><p className="mt-4 text-lg font-semibold">{t("Aucune vente depuis 30 jours")}</p><ButtonLink href="/app/caisse" className="mt-6 h-12 px-6 text-base">{t("Encaisser un client")}</ButtonLink></Card>;
  const days = new Map<string, Row[]>();
  for (const r of rows) { const d = day.format(new Date(r.createdAt)); days.set(d, [...(days.get(d) ?? []), r]); }
  return (
    <div className="space-y-4">
      {msg ? <p className={cn("rounded-2xl px-5 py-3 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      {[...days].map(([d, list]) => (
        <Card key={d}>
          <h2 className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 pt-5 pb-2 text-lg font-semibold"><span>{d[0]!.toUpperCase() + d.slice(1)}</span><span className="tabular-nums">{eur(list.filter((r) => r.status !== "refunded").reduce((a, r) => a + r.total, 0))}</span></h2>
          <ul className="divide-y divide-border">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block text-base font-semibold break-words">{r.what}</span>
                  <span className="block text-sm text-muted">{hour.format(new Date(r.createdAt))}, {t(PAID[r.method] ?? "Autre").toLowerCase()}, {t("ticket {numero}", { numero: r.number })}</span>
                </span>
                {r.status === "refunded" ? <span className="rounded-full bg-danger-soft px-3 py-1 text-sm font-semibold text-danger">{t("Remboursé")}</span> : null}
                <span className={cn("text-lg font-bold tabular-nums", r.status === "refunded" && "text-muted line-through")}>{eur(r.total)}</span>
                <span className="flex max-sm:-ml-3 max-sm:w-full">
                  <a href={`/imprimer/ticket/${r.id}`} target="_blank" rel="noopener" className={ACTION}><Printer className="size-5" aria-hidden="true" />{t("Ticket")}</a>
                  {canRefund && r.status === "paid" ? <button type="button" onClick={() => { setMsg(null); setRefund(r); }} className={cn(ACTION, "text-muted hover:text-danger")}><Undo2 className="size-5" aria-hidden="true" />{t("Rembourser")}</button> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <ConfirmDialog open={!!refund} title={t("Rembourser {montant} ?", { montant: refund ? eur(refund.total) : "" })} confirmLabel={t("Rembourser")} danger loading={pending} onCancel={() => setRefund(null)} onConfirm={() => refund && start(async () => { const r: { ok: boolean; message?: string; error?: string } = await refundSale(refund.id).catch(() => ({ ok: false, error: "Remboursement impossible." })); setRefund(null); setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Remboursé.") : (r.error ?? "Remboursement impossible.") }); router.refresh(); })}>
        {t(refund?.method === "card" ? "Remboursez d'abord votre client sur votre terminal de paiement : Skydev note seulement le remboursement. Les produits reviennent en stock." : "Rendez cette somme à votre client en espèces. Les produits reviennent en stock.")}
      </ConfirmDialog>
    </div>
  );
}
