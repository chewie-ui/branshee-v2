"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Bike, Check, Clock, Navigation, Phone, ShoppingBag, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { DeliveryMap, STAGE_COLOR } from "@/components/delivery/delivery-map";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { directionsUrl, type DeliveryZone, type Point } from "@/lib/delivery";
import { intlLocale } from "@/lib/i18n/app";
import { eur } from "@/lib/orders";
import { acceptDelivery, assignDriver, delayDelivery, departDeliveries, finishDelivery, setDeliveryPaused } from "@/server/actions/delivery";
import { setOrderStatus } from "@/server/actions/orders";
import type { DeliveryView } from "@/server/delivery";

type Res = { ok: boolean; message?: string; error?: string };

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new Ctx();
    for (const at of [0, 0.25]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.18, ac.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + at + 0.2);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + at);
      o.stop(ac.currentTime + at + 0.2);
    }
  } catch {}
}

const GROUPS = [
  { id: "new", title: "À accepter" },
  { id: "preparing", title: "En préparation" },
  { id: "ready", title: "Prêtes" },
  { id: "out", title: "En route" },
] as const;

/** Commandes en ligne, en direct : la liste à gauche, la carte à droite. */
export function LiveBoard({ orders, origin, zones, team, paused, leads, tz }: { orders: DeliveryView[]; origin: Point | null; zones: DeliveryZone[]; team: { id: string; name: string }[]; paused: boolean; leads: { delivery: number; pickup: number }; tz: string }) {
  const t = useT();
  const router = useRouter();
  const [sound, setSound] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [refuse, setRefuse] = useState<DeliveryView | null>(null);
  const [pending, start] = useTransition();
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => { const id = setInterval(() => { if (!document.hidden) router.refresh(); }, 8000); return () => clearInterval(id); }, [router]);
  useEffect(() => {
    if (seen.current && sound && orders.some((o) => o.stage === "new" && !seen.current!.has(o.id))) beep();
    seen.current = new Set(orders.map((o) => o.id));
  }, [orders, sound]);

  const act = (fn: () => Promise<Res>) =>
    start(async () => {
      const r: Res = await fn().catch(() => ({ ok: false, error: "Action impossible. Vérifiez votre connexion." }));
      setMsg({ ok: r.ok, text: (r.ok ? r.message : r.error) ?? "" });
      setRefuse(null);
      router.refresh();
    });
  const time = (iso: string) => new Intl.DateTimeFormat(intlLocale(t.locale), { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const active = orders.filter((o) => o.stage !== "served" && o.stage !== "cancelled");
  const done = orders.filter((o) => o.stage === "served");
  const stops = active.flatMap((o) => (o.lat != null && o.lng != null ? [{ id: o.id, number: o.number, stage: o.stage, lat: o.lat, lng: o.lng, label: `${t("Commande")} ${o.number}, ${o.address}` }] : []));
  const select = (id: string) => { setSel(id); document.getElementById(`liv-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }); };

  const card = (o: DeliveryView) => {
    const lead = o.mode === "delivery" ? leads.delivery : leads.pickup;
    const choices = [...new Set([Math.max(10, lead - 15), lead, lead + 15, lead + 30])];
    return (
      <li key={o.id} id={`liv-${o.id}`}>
        <Card className={cn("p-5 transition-shadow", sel === o.id && "ring-2 ring-accent")}>
          <div className="flex items-start justify-between gap-3">
            <button type="button" onClick={() => setSel(o.id)} className="flex min-w-0 items-center gap-3 rounded-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full text-base font-bold text-white tabular-nums" style={{ background: STAGE_COLOR[o.stage] }}>{o.number}</span>
              <span className="min-w-0"><span className="block text-lg font-semibold break-words">{o.name}</span><span className="flex items-center gap-1.5 text-base text-muted">{o.mode === "delivery" ? <Bike className="size-4 shrink-0" aria-hidden="true" /> : <ShoppingBag className="size-4 shrink-0" aria-hidden="true" />}{o.mode === "delivery" ? t("Livraison") : t("À emporter")}{o.km != null ? ` · ${String(o.km).replace(".", t.locale === "en" ? "." : ",")} km` : ""}</span></span>
            </button>
            <p className="shrink-0 text-right"><span className="block text-xl font-bold tabular-nums">{o.etaAt || o.wantedAt ? time(o.etaAt ?? o.wantedAt!) : t("Dès que possible")}</span><span className="text-base text-muted">{t("reçue à")} {time(o.createdAt)}</span></p>
          </div>
          {o.address ? <p className="mt-4 text-base font-medium break-words">{o.address}{o.detail ? <span className="block font-normal text-muted">{o.detail}</span> : null}</p> : null}
          <ul className="mt-4 space-y-1.5 text-base">{o.lines.map((l, i) => <li key={i} className="break-words"><span className="font-semibold tabular-nums">{l.qty} ×</span> {l.name}{l.note ? <span className="block pl-7 text-muted">{l.note}</span> : null}</li>)}</ul>
          {o.note ? <p className="mt-3 rounded-2xl bg-warning-soft px-4 py-2.5 text-base break-words text-warning">{o.note}</p> : null}
          <p className="mt-4 text-base"><span className="text-lg font-bold tabular-nums">{eur(o.totalCents)}</span> <span className="text-muted">· {o.paid ? t("payée") : o.pay === "card" ? t("à encaisser par carte") : t("à encaisser en espèces")}</span></p>

          {o.stage === "new" ? (
            <div className="mt-5">
              <p className="mb-2 text-base font-medium">{o.wantedAt ? `${t("Le client la demande pour")} ${time(o.wantedAt)}.` : t("Acceptez et annoncez l'heure au client :")}</p>
              <div className="flex flex-wrap gap-2">
                {(o.wantedAt ? [lead] : choices).map((m) => <Button key={m} variant={m === lead ? "primary" : "secondary"} disabled={pending} icon={m === lead ? <Check className="size-4" aria-hidden="true" /> : undefined} onClick={() => act(() => acceptDelivery(o.id, m))}>{o.wantedAt ? t("Accepter") : `${m} min`}</Button>)}
                <Button variant="ghost" className="text-danger" disabled={pending} icon={<X className="size-4" aria-hidden="true" />} onClick={() => setRefuse(o)}>{t("Refuser")}</Button>
              </div>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {o.stage === "preparing" ? <Button disabled={pending} onClick={() => act(() => setOrderStatus(o.id, "ready"))}>{t("Prête")}</Button> : null}
              {o.stage === "ready" && o.mode === "delivery" ? <Button disabled={pending} icon={<Bike className="size-4" aria-hidden="true" />} onClick={() => act(() => departDeliveries([o.id]))}>{t("En route")}</Button> : null}
              {(o.stage === "ready" && o.mode === "pickup") || o.stage === "out" ? <Button disabled={pending} icon={<Check className="size-4" aria-hidden="true" />} onClick={() => act(() => finishDelivery(o.id, true))}>{o.mode === "pickup" ? t("Remise et encaissée") : t("Livrée et encaissée")}</Button> : null}
              {o.stage === "preparing" || o.stage === "ready" ? <Button variant="secondary" disabled={pending} icon={<Clock className="size-4" aria-hidden="true" />} onClick={() => act(() => delayDelivery(o.id, 10))}>{t("10 min de plus")}</Button> : null}
              {o.address ? <ButtonLink variant="secondary" href={directionsUrl([o.address])} target="_blank" rel="noopener noreferrer" icon={<Navigation className="size-4" aria-hidden="true" />}>{t("Itinéraire")}</ButtonLink> : null}
              <a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium transition-colors hover:bg-surface-muted sky:h-12 sky:rounded-full sky:px-5 sky:text-base"><Phone className="size-4" aria-hidden="true" />{t("Appeler")}</a>
              {o.stage === "preparing" ? <Button variant="ghost" className="text-danger" disabled={pending} onClick={() => setRefuse(o)}>{t("Annuler")}</Button> : null}
            </div>
          )}
          {o.mode === "delivery" && o.stage !== "new" && team.length > 1 ? (
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <label htmlFor={`drv-${o.id}`} className="text-base font-medium">{t("Livreur")}</label>
              <Select id={`drv-${o.id}`} className="w-60" value={o.driverId ?? ""} disabled={pending} onChange={(e) => { const v = e.target.value || null; act(() => assignDriver(o.id, v)); }}>
                <option value="">{t("Personne pour l'instant")}</option>
                {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </div>
          ) : null}
        </Card>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" aria-pressed={sound} icon={sound ? <Bell className="size-4" aria-hidden="true" /> : <BellOff className="size-4" aria-hidden="true" />} onClick={() => { setSound(!sound); if (!sound) beep(); }}>{sound ? t("Son activé") : t("Activer le son")}</Button>
        <Button variant={paused ? "primary" : "secondary"} disabled={pending} onClick={() => act(() => setDeliveryPaused(!paused))}>{paused ? t("Reprendre les commandes") : t("Suspendre les commandes")}</Button>
      </div>
      {paused ? <p className="rounded-2xl bg-warning-soft px-5 py-4 text-base font-medium text-warning" role="status">{t("Les nouvelles commandes sont suspendues. Vos clients voient que vous êtes complet pour l'instant.")}</p> : null}
      {msg?.text ? <p className={cn("rounded-2xl px-5 py-4 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="order-2 min-w-0 space-y-8 lg:order-1">
          {!active.length ? <Card className="p-8 text-center"><Bike className="mx-auto size-10 text-muted" aria-hidden="true" /><p className="mt-3 text-lg font-semibold">{t("Aucune commande en cours")}</p><p className="mx-auto mt-1 max-w-md text-base text-muted">{t("Les nouvelles commandes apparaissent ici automatiquement.")}</p></Card> : null}
          {GROUPS.map((g) => {
            const list = active.filter((o) => o.stage === g.id);
            return list.length ? <section key={g.id} aria-labelledby={`g-${g.id}`}><h2 id={`g-${g.id}`} className="mb-3 text-xl font-semibold tracking-tight">{t(g.title)} <span className="text-muted tabular-nums">{list.length}</span></h2><ul className="space-y-4">{list.map(card)}</ul></section> : null;
          })}
          {done.length ? (
            <details className="group">
              <summary className="cursor-pointer text-base font-medium text-muted hover:text-text">{t("Terminées depuis 24 heures")} : {done.length} · {eur(done.reduce((a, o) => a + o.totalCents, 0))}</summary>
              <ul className="mt-3 divide-y divide-border rounded-[22px] bg-surface px-5">{done.map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-base"><span>n° {o.number} · {o.name}{o.driver ? ` · ${o.driver}` : ""}</span><span className="font-semibold tabular-nums">{eur(o.totalCents)}{o.paid ? "" : ` · ${t("pas encaissée")}`}</span></li>)}</ul>
            </details>
          ) : null}
        </div>
        <DeliveryMap origin={origin} zones={zones} stops={stops} selected={sel} onSelect={select} className="order-1 h-72 lg:sticky lg:top-24 lg:order-2 lg:h-[calc(100dvh-9rem)] lg:min-h-96" />
      </div>
      <ConfirmDialog open={!!refuse} title={refuse?.stage === "new" ? t("Refuser cette commande ?") : t("Annuler cette commande ?")} confirmLabel={refuse?.stage === "new" ? t("Refuser la commande") : t("Annuler la commande")} danger loading={pending} onCancel={() => setRefuse(null)} onConfirm={() => act(() => setOrderStatus(refuse!.id, "cancelled"))}>{t("Le client est prévenu par e-mail. Il n'a rien à payer.")}</ConfirmDialog>
    </div>
  );
}
