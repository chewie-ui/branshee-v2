"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Banknote, Bell, BellOff, QrCode, ReceiptText, Tablet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { ORDER_STATUS, eur, isOrderStatus, type MENU_APPS } from "@/lib/orders";
import { setOrderPaid, setOrderStatus } from "@/server/actions/orders";
import { useT } from "@/components/app-locale";
import { intlLocale } from "@/lib/i18n/app";

export type OrderView = { id: string; number: number; status: string; table: string; lines: { name: string; qty: number; note?: string; priceCents: number }[]; totalCents: number; customerName: string | null; note: string | null; paid: boolean; createdAt: string };

const COLUMNS = [
  { id: "new", title: "Nouvelles" },
  { id: "preparing", title: "En préparation" },
  { id: "ready", title: "Prêtes" },
  { id: "served", title: "Servies" },
] as const;

/** Bip court à chaque nouvelle commande (si le navigateur l'autorise). */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctx();
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.15, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.4);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.4);
  } catch {}
}

/** Premiers pas : la carte, puis les endroits où l'on commande. */
const START = [
  { app: "commandes", href: "/app/commandes/carte", icon: ReceiptText, title: "La carte", text: "Vos plats, leurs prix et leurs options." },
  { app: "commandes", href: "/app/commandes/tables", icon: QrCode, title: "À table", text: "Un QR code à poser sur chaque table." },
  { app: "commandes", href: "/app/commandes/borne", icon: Tablet, title: "Au comptoir", text: "Une borne sur une tablette." },
  { app: "livraison", href: "/app/livraison/carte", icon: ReceiptText, title: "La carte", text: "Vos plats, leurs prix et leurs options." },
];

/** Tableau de la cuisine : colonnes par statut, actualisation automatique, encaissement. */
export function OrdersBoard({ app, orders, hasTables, canEdit, tz }: { app: (typeof MENU_APPS)[number]; orders: OrderView[]; hasTables: boolean; canEdit: boolean; tz: string }) {
  const t = useT();
  const router = useRouter();
  const [sound, setSound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 8000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => {
    const ids = new Set(orders.map((o) => o.id));
    if (seen.current && sound && orders.some((o) => o.status === "new" && !seen.current!.has(o.id))) beep();
    seen.current = ids;
  }, [orders, sound]);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      if (!r.ok) setError(r.error ?? t("Action impossible."));
      router.refresh();
    });
  const time = (iso: string) => new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const unpaid = orders.filter((o) => o.status !== "cancelled" && !o.paid).reduce((a, o) => a + o.totalCents, 0);
  const cancelled = orders.filter((o) => o.status === "cancelled");

  if (!hasTables)
    return (
      <Card className="p-8 text-center sm:p-10">
        <QrCode className="mx-auto size-12 text-accent" aria-hidden="true" />
        <p className="mt-4 text-2xl font-bold tracking-tight">{t("Aucune commande pour l'instant")}</p>
        <p className="mx-auto mt-2 max-w-xl text-base text-balance text-muted">{t("Préparez votre carte, puis choisissez où vos clients commandent. Leurs commandes arriveront ici.")}</p>
        {canEdit ? (
          <ul className="mx-auto mt-8 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
            {START.filter((x) => app === "commandes" || x.app === app).map((x) => (
              <li key={x.href}>
                <Link href={x.href} className="flex h-full flex-col rounded-[22px] bg-surface-muted p-5 transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <x.icon className="size-7 text-accent" strokeWidth={1.75} aria-hidden="true" />
                  <span className="mt-3 text-lg font-semibold">{t(x.title)}</span>
                  <span className="mt-1 text-base text-muted">{t(x.text)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-base text-muted">{t("Demandez au responsable de préparer la carte.")}</p>}
      </Card>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted">{t("Dernières 24 h · à encaisser :")} <span className="font-semibold text-text tabular-nums">{eur(unpaid)}</span></p>
        <Button variant="secondary" size="sm" className="ml-auto" aria-pressed={sound} icon={sound ? <Bell className="size-4" aria-hidden="true" /> : <BellOff className="size-4" aria-hidden="true" />} onClick={() => { setSound((s) => !s); if (!sound) beep(); }}>
          {sound ? t("Son activé") : t("Activer le son")}
        </Button>
      </div>
      {error ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{error}</p> : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => o.status === col.id);
          if (col.id !== "served") list.reverse(); // les plus anciennes d'abord : elles attendent depuis le plus longtemps
          return (
            <section key={col.id} aria-labelledby={`col-${col.id}`} className="min-w-0 rounded-xl bg-surface-muted/60 p-3">
              <h2 id={`col-${col.id}`} className="mb-3 flex items-center justify-between px-1 text-sm font-semibold">{t(col.title)}<span className="rounded-full bg-surface px-2 text-xs tabular-nums">{list.length}</span></h2>
              <ul className="space-y-3">
                {list.length === 0 ? <li className="px-1 py-6 text-center text-sm text-muted">{t("Aucun élément pour l'instant")}</li> : null}
                {list.map((o) => {
                  const next = isOrderStatus(o.status) ? ORDER_STATUS[o.status].next : null;
                  return (
                    <li key={o.id}>
                      <Card className={cn("p-4", o.status === "new" && "border-accent")}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-lg font-semibold">n° {o.number}</p>
                          <p className="text-sm text-muted">{time(o.createdAt)}</p>
                        </div>
                        <p className="text-sm font-medium">{o.table}{o.customerName ? ` · ${o.customerName}` : ""}</p>
                        <ul className="mt-2 space-y-1 text-sm">
                          {o.lines.map((l, i) => (
                            <li key={i}><span className="font-semibold tabular-nums">{l.qty}×</span> {l.name}{l.note ? <span className="block pl-6 text-muted">{l.note}</span> : null}</li>
                          ))}
                        </ul>
                        {o.note ? <p className="mt-2 rounded-md bg-warning-soft px-2 py-1 text-sm text-warning">{o.note}</p> : null}
                        <div className="mt-3 flex items-center justify-between gap-2 text-sm">
                          <span className="font-semibold tabular-nums">{eur(o.totalCents)}</span>
                          {o.paid ? <span className="rounded bg-success-soft px-1.5 text-xs font-semibold text-success">Payée</span> : null}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {next ? <Button size="sm" disabled={pending} icon={<ArrowRight className="size-4" aria-hidden="true" />} onClick={() => act(() => setOrderStatus(o.id, next))}>{ORDER_STATUS[next].label}</Button> : null}
                          <Button size="sm" variant="secondary" disabled={pending} icon={<Banknote className="size-4" aria-hidden="true" />} onClick={() => act(() => setOrderPaid(o.id, !o.paid))}>{o.paid ? t("Pas payée") : "Encaissée"}</Button>
                          {o.status === "new" ? <Button size="sm" variant="ghost" className="text-danger" disabled={pending} icon={<X className="size-4" aria-hidden="true" />} onClick={() => act(() => setOrderStatus(o.id, "cancelled"))}>{t("Annuler")}</Button> : null}
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {cancelled.length ? <p className="text-sm text-muted">{cancelled.length} commande{cancelled.length > 1 ? "s" : ""} annulée{cancelled.length > 1 ? "s" : ""} : {cancelled.map((o) => `n° ${o.number}`).join(", ")}.</p> : null}
    </div>
  );
}
