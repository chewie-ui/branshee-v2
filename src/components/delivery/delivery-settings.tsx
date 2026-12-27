"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { useT } from "@/components/app-locale";
import { DeliveryMap } from "@/components/delivery/delivery-map";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { MAX_ZONES, type DeliveryHours, type Point } from "@/lib/delivery";
import { saveDeliverySettings } from "@/server/actions/delivery";

type Zone = { key: number; km: string; fee: string; min: string };
export type SettingsInitial = { enabled: boolean; delivery: boolean; pickup: boolean; zones: { km: number; feeCents: number; minCents: number }[]; freeFromCents: number | null; leadMin: number; pickupLeadMin: number; hours: DeliveryHours; payCash: boolean; payCard: boolean };
const DAYS = [["1", "Lundi"], ["2", "Mardi"], ["3", "Mercredi"], ["4", "Jeudi"], ["5", "Vendredi"], ["6", "Samedi"], ["0", "Dimanche"]] as const;
const num = (s: string) => Number(s.replace(",", ".").trim() || "0");
const cents = (s: string) => Math.round(num(s) * 100);
const show = (n: number) => String(n).replace(".", ",");
const money = (c: number) => (c % 100 ? (c / 100).toFixed(2) : String(c / 100)).replace(".", ",");

export function DeliverySettingsForm({ initial, live, origin, url, qr, hasMenu, place }: { initial: SettingsInitial; /** La page est ouverte aux clients. */ live: boolean; origin: Point | null; url: string; qr: string; hasMenu: boolean; place: string | null }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [zones, setZones] = useState<Zone[]>(initial.zones.map((z, i) => ({ key: i, km: show(z.km), fee: money(z.feeCents), min: money(z.minCents) })));
  const [free, setFree] = useState(initial.freeFromCents == null ? "" : money(initial.freeFromCents));
  const [at, setAt] = useState<Point | null>(origin);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const hours = f.hours as Record<string, { start: string; end: string }[] | undefined>;
  const setDay = (d: string, v: { start: string; end: string }[]) => setF({ ...f, hours: { ...f.hours, [d]: v } });
  const drawn = zones.map((z) => ({ km: num(z.km), feeCents: 0, minCents: 0 })).filter((z) => z.km > 0 && z.km <= 50);

  const save = () =>
    start(async () => {
      const bad = [...zones.flatMap((z) => [z.km, z.fee, z.min]), free].some((s) => !/^\s*\d*([.,]\d{1,2})?\s*$/.test(s));
      if (bad) return setMsg({ ok: false, text: "Vérifiez les montants et les distances." });
      const r = await saveDeliverySettings({ ...f, lat: at?.lat ?? null, lng: at?.lng ?? null, freeFromCents: free.trim() ? cents(free) : null, zones: zones.map((z) => ({ km: num(z.km), feeCents: cents(z.fee), minCents: cents(z.min) })) }).catch(() => ({ ok: false as const, error: "Enregistrement impossible. Vérifiez votre connexion." }));
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "") : r.error });
      router.refresh();
    });
  const toggle = (k: "enabled" | "delivery" | "pickup" | "payCash" | "payCard", label: string, hint?: string) => (
    <label className="flex cursor-pointer items-start gap-3.5 py-1"><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} className="mt-0.5 size-5 shrink-0" /><span><span className="block text-base font-medium">{label}</span>{hint ? <span className="block text-base text-muted">{hint}</span> : null}</span></label>
  );
  const minutes = (id: string, label: string, k: "leadMin" | "pickupLeadMin") => (
    <Field label={label} htmlFor={id}><div className="flex items-center gap-2"><Input id={id} type="number" min={5} max={240} step={5} inputMode="numeric" value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: Math.round(Number(e.target.value)) })} className="w-28" /><span className="text-base text-muted">{t("minutes")}</span></div></Field>
  );

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Card>
        <CardHeader title={t("Votre page de commande")} />
        <div className="space-y-5 p-5">
          {toggle("enabled", t("Recevoir des commandes en ligne"), hasMenu ? undefined : t("Votre carte est vide : ajoutez vos plats pour que vos clients puissent commander."))}
          {!hasMenu ? <ButtonLink href="/app/commandes/carte" variant="secondary">{t("Ouvrir la carte")}</ButtonLink> : null}
          {live ? (
            <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-surface-muted p-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- image générée, sans fichier */}
              <img src={qr} alt={t("Code QR de votre page de commande")} width={112} height={112} className="size-28 rounded-xl bg-white" />
              <div className="min-w-0 flex-1 basis-60 space-y-3"><p className="text-base font-medium break-all">{url.replace(/^https?:\/\//, "")}</p><div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" icon={<Copy className="size-4" aria-hidden="true" />} onClick={() => navigator.clipboard.writeText(url).then(() => setMsg({ ok: true, text: "Lien copié." }), () => setMsg({ ok: false, text: "Copie impossible." }))}>{t("Copier le lien")}</Button><ButtonLink href={url} target="_blank" rel="noopener noreferrer" variant="secondary" icon={<ExternalLink className="size-4" aria-hidden="true" />}>{t("Voir la page")}</ButtonLink></div></div>
            </div>
          ) : null}
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">{toggle("delivery", t("Livraison à domicile"))}{toggle("pickup", t("À emporter"))}</div>
        </div>
      </Card>

      {f.delivery ? (
        <Card>
          <CardHeader title={t("Où livrez-vous ?")} />
          <div className="grid gap-6 p-5 lg:grid-cols-2">
            <div className="space-y-4">
              <p className="text-base text-muted">{t("Chaque zone va jusqu'à la distance choisie, à vol d'oiseau. La plus large est votre périmètre maximum : au-delà, le client ne peut pas commander.")}</p>
              <ul className="space-y-3">
                {zones.map((z, i) => {
                  const set = (v: Partial<Zone>) => setZones(zones.map((x) => (x.key === z.key ? { ...x, ...v } : x)));
                  return (
                    <li key={z.key} className="rounded-2xl bg-surface-muted p-4">
                      <div className="mb-3 flex min-h-10 items-center justify-between"><p className="text-base font-semibold">{t("Zone")} {i + 1}</p>{zones.length > 1 ? <button type="button" onClick={() => setZones(zones.filter((x) => x.key !== z.key))} className="flex size-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-border hover:text-danger focus-visible:outline-2 focus-visible:outline-accent" aria-label={`${t("Supprimer la zone")} ${i + 1}`}><Trash2 className="size-5" aria-hidden="true" /></button> : null}</div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label={t("Jusqu'à (km)")} htmlFor={`z-k-${z.key}`}><Input id={`z-k-${z.key}`} inputMode="decimal" value={z.km} onChange={(e) => set({ km: e.target.value })} /></Field>
                        <Field label={t("Frais (€)")} htmlFor={`z-f-${z.key}`}><Input id={`z-f-${z.key}`} inputMode="decimal" value={z.fee} onChange={(e) => set({ fee: e.target.value })} /></Field>
                        <Field label={t("Minimum (€)")} htmlFor={`z-m-${z.key}`}><Input id={`z-m-${z.key}`} inputMode="decimal" value={z.min} onChange={(e) => set({ min: e.target.value })} /></Field>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {zones.length < MAX_ZONES ? <Button type="button" variant="secondary" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => { const last = zones.at(-1); setZones([...zones, { key: Math.max(...zones.map((z) => z.key)) + 1, km: show(Math.min(50, num(last?.km ?? "5") + 3)), fee: last?.fee ?? "2,50", min: last?.min ?? "15" }]); }}>{t("Ajouter une zone")}</Button> : null}
              <Field label={t("Livraison offerte dès (€, facultatif)")} htmlFor="lv-free"><Input id="lv-free" inputMode="decimal" value={free} onChange={(e) => setFree(e.target.value)} className="w-40" /></Field>
            </div>
            <div className="space-y-3">
              <DeliveryMap origin={at} zones={drawn} onMove={setAt} className="h-80 lg:h-[30rem]" />
              <p className="text-base text-muted">{at ? t("Le repère noir est votre établissement. Faites-le glisser s'il n'est pas au bon endroit.") : place ? t("Votre adresse n'a pas été trouvée sur la carte. Vérifiez-la dans vos réglages.") : t("Ajoutez l'adresse de votre établissement dans vos réglages : elle sert de point de départ.")}</p>
              {!at ? <ButtonLink href="/app/reglages" variant="secondary">{t("Ouvrir les réglages")}</ButtonLink> : null}
            </div>
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader title={t("Quand peut-on commander ?")} />
        <div className="space-y-5 p-5">
          <ul className="divide-y divide-border">
            {DAYS.map(([d, name]) => {
              const list = hours[d] ?? [];
              return (
                <li key={d} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-3">
                  <label className="flex w-36 cursor-pointer items-center gap-3 text-base font-medium"><input type="checkbox" className="size-5" checked={list.length > 0} onChange={(e) => setDay(d, e.target.checked ? [{ start: "17:30", end: "21:30" }] : [])} />{t(name)}</label>
                  {list.length ? (
                    <div className="flex flex-1 flex-wrap items-center gap-3">
                      {list.map((r, i) => (
                        <span key={i} className="inline-flex items-center gap-2">
                          <Input type="time" aria-label={`${t(name)}, ${t("début")}`} value={r.start} onChange={(e) => setDay(d, list.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} className="w-32" />
                          <span className="text-muted">{t("à")}</span>
                          <Input type="time" aria-label={`${t(name)}, ${t("fin")}`} value={r.end} onChange={(e) => setDay(d, list.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} className="w-32" />
                          {list.length > 1 ? <button type="button" onClick={() => setDay(d, list.filter((_, j) => j !== i))} className="flex size-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Supprimer cette plage")}><Trash2 className="size-5" aria-hidden="true" /></button> : null}
                        </span>
                      ))}
                      {list.length < 3 ? <Button type="button" variant="ghost" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDay(d, list.length === 1 && list[0]!.start >= "15:00" ? [{ start: "11:30", end: "14:00" }, ...list] : [...list, { start: "17:30", end: "21:30" }])}>{t("Ajouter une plage")}</Button> : null}
                    </div>
                  ) : <span className="text-base text-muted">{t("Fermé")}</span>}
                </li>
              );
            })}
          </ul>
          {(hours["1"]?.length ?? 0) > 0 ? <Button type="button" variant="secondary" onClick={() => setF({ ...f, hours: Object.fromEntries(DAYS.map(([d]) => [d, hours["1"]!.map((r) => ({ ...r }))])) })}>{t("Copier le lundi sur toute la semaine")}</Button> : null}
          <div className="grid gap-4 sm:grid-cols-2">{f.delivery ? minutes("lv-lead", t("Délai habituel d'une livraison"), "leadMin") : null}{f.pickup ? minutes("lv-pick", t("Délai habituel à emporter"), "pickupLeadMin") : null}</div>
        </div>
      </Card>

      <Card>
        <CardHeader title={t("Comment vos clients paient-ils ?")} />
        <div className="space-y-3 p-5">
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">{toggle("payCash", t("En espèces"))}{toggle("payCard", t("Par carte"), t("Le livreur a besoin de votre terminal de paiement."))}</div>
          <p className="text-base text-muted">{t("Le client paie à la livraison ou au retrait.")}</p>
        </div>
      </Card>

      {msg?.text ? <p className={cn("rounded-2xl px-5 py-4 text-base", msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
      <Button type="submit" loading={pending}>{t("Enregistrer")}</Button>
    </form>
  );
}
