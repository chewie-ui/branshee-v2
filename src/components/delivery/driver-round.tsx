"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bike, Check, Navigation, Phone } from "lucide-react";
import { useT } from "@/components/app-locale";
import { DeliveryMap } from "@/components/delivery/delivery-map";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { directionsUrl, type Point } from "@/lib/delivery";
import { eur } from "@/lib/orders";
import { departDeliveries, finishDelivery } from "@/server/actions/delivery";
import type { DeliveryView } from "@/server/delivery";

type Res = { ok: boolean; message?: string; error?: string };
const BIG = "inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full px-6 text-lg font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";

/** Écran du livreur (téléphone) : ses arrêts dans l'ordre, l'itinéraire, l'appel et la remise. */
export function DriverRound({ stops, free, origin }: { stops: DeliveryView[]; free: DeliveryView[]; origin: Point | null }) {
  const t = useT();
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, start] = useTransition();
  useEffect(() => { const id = setInterval(() => { if (!document.hidden) router.refresh(); }, 10_000); return () => clearInterval(id); }, [router]);
  const act = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      const r: Res = await fn().catch(() => ({ ok: false, error: "Action impossible. Vérifiez votre connexion." }));
      setMsg({ ok: r.ok, text: (r.ok ? r.message : r.error) ?? "" });
      if (r.ok) after?.();
      router.refresh();
    });
  const waiting = stops.filter((o) => o.stage !== "out");
  const out = stops.filter((o) => o.stage === "out");
  const take = picked.filter((id) => free.some((o) => o.id === id));
  const start1 = [...waiting.filter((o) => o.stage === "ready").map((o) => o.id), ...take];
  const pin = (o: DeliveryView) => (o.lat != null && o.lng != null ? [{ id: o.id, number: o.number, stage: o.stage, lat: o.lat, lng: o.lng, label: `${o.number}, ${o.address}` }] : []);

  const row = (o: DeliveryView, i?: number) => (
    <li key={o.id}>
      <Card className="p-5">
        <div className="flex items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-text text-lg font-bold text-background tabular-nums">{i != null ? i + 1 : o.number}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xl font-semibold break-words">{o.address}</p>
            {o.detail ? <p className="mt-0.5 text-lg break-words">{o.detail}</p> : null}
            <p className="mt-1 text-base text-muted">n° {o.number} · {o.name}{o.stage === "preparing" ? ` · ${t("encore en cuisine")}` : ""}</p>
          </div>
        </div>
        <p className={cn("mt-4 rounded-2xl px-4 py-3 text-lg font-semibold", o.paid ? "bg-success-soft text-success" : "bg-surface-muted")}>{o.paid ? t("Déjà payée") : `${t("À encaisser")} : ${eur(o.totalCents)} · ${o.pay === "card" ? t("carte") : t("espèces")}`}</p>
        {o.stage === "out" ? (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <a href={directionsUrl([o.address ?? ""])} target="_blank" rel="noopener noreferrer" className={cn(BIG, "bg-surface-muted hover:bg-border")}><Navigation className="size-5 shrink-0" aria-hidden="true" />{t("Itinéraire")}</a>
            <a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`} className={cn(BIG, "bg-surface-muted hover:bg-border")}><Phone className="size-5 shrink-0" aria-hidden="true" />{t("Appeler")}</a>
            <button type="button" disabled={pending} onClick={() => act(() => finishDelivery(o.id, true))} className={cn(BIG, "col-span-2 bg-accent text-accent-foreground hover:bg-accent-hover")}><Check className="size-5" aria-hidden="true" />{o.paid ? t("Livrée") : t("Livrée et encaissée")}</button>
          </div>
        ) : null}
      </Card>
    </li>
  );

  return (
    <div className="space-y-8">
      {msg?.text ? <p className={cn("rounded-2xl px-5 py-4 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      {out.length ? (
        <section aria-labelledby="t-out">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 id="t-out" className="text-xl font-semibold tracking-tight">{t("Vos arrêts")} <span className="text-muted tabular-nums">{out.length}</span></h2>{out.length > 1 ? <a href={directionsUrl(out.map((o) => o.address ?? ""))} target="_blank" rel="noopener noreferrer" className={cn(BIG, "bg-text text-background hover:opacity-85")}><Navigation className="size-5 shrink-0" aria-hidden="true" />{t("Itinéraire complet")}</a> : null}</div>
          <div className="grid items-start gap-6 lg:grid-cols-2"><ol className="space-y-4">{out.map((o, i) => row(o, i))}</ol><DeliveryMap origin={origin} zones={[]} stops={out.flatMap(pin)} className="h-72 lg:h-96" /></div>
        </section>
      ) : null}
      {waiting.length ? <section aria-labelledby="t-mine"><h2 id="t-mine" className="mb-3 text-xl font-semibold tracking-tight">{t("Confiées à vous")} <span className="text-muted tabular-nums">{waiting.length}</span></h2><ul className="grid gap-4 lg:grid-cols-2">{waiting.map((o) => row(o))}</ul></section> : null}
      {free.length ? (
        <fieldset>
          <legend className="mb-3 text-xl font-semibold tracking-tight">{t("Prêtes, sans livreur")} <span className="text-muted tabular-nums">{free.length}</span></legend>
          <p className="mb-3 text-base text-muted">{t("Cochez les commandes que vous emportez.")}</p>
          <div className="grid gap-3 lg:grid-cols-2">
            {free.map((o) => (
              <label key={o.id} className={cn("flex cursor-pointer items-center gap-4 rounded-[22px] bg-surface p-5 transition-shadow has-focus-visible:outline-2 has-focus-visible:outline-accent", picked.includes(o.id) ? "ring-2 ring-accent" : "hover:ring-1 hover:ring-border-strong")}>
                <input type="checkbox" className="size-6 shrink-0" checked={picked.includes(o.id)} onChange={() => setPicked((p) => (p.includes(o.id) ? p.filter((x) => x !== o.id) : [...p, o.id]))} />
                <span className="min-w-0"><span className="block text-lg font-semibold break-words">{o.address}</span><span className="text-base text-muted">n° {o.number} · {eur(o.totalCents)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {start1.length ? <button type="button" disabled={pending} onClick={() => act(() => departDeliveries(start1), () => setPicked([]))} className={cn(BIG, "w-full bg-accent text-accent-foreground hover:bg-accent-hover")}><Bike className="size-6" aria-hidden="true" />{start1.length > 1 ? `${t("Partir avec")} ${start1.length} ${t("commandes")}` : t("Partir avec 1 commande")}</button> : null}
      {!stops.length && !free.length ? <Card className="p-8 text-center"><Bike className="mx-auto size-10 text-muted" aria-hidden="true" /><p className="mt-3 text-lg font-semibold">{t("Rien à livrer pour l'instant")}</p><p className="mx-auto mt-1 max-w-md text-base text-muted">{t("Les commandes prêtes apparaissent ici automatiquement.")}</p></Card> : null}
    </div>
  );
}
