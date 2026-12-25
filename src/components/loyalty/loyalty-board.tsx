"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Gift, Link2, QrCode, Search, Stamp } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { addStamp, redeemReward } from "@/server/actions/loyalty";
import { useT } from "@/components/app-locale";
import { intlLocale } from "@/lib/i18n/app";

type CardRow = { id: string; stamps: number; rewards: number; last: string | null; customerId: string; name: string; email: string | null; url: string; code: string | null };
type Client = { id: string; name: string; email: string | null; phone: string | null };
type Res = { ok: boolean; message?: string; error?: string; reward?: boolean };

/** Tampon en deux gestes : chercher le client, « + 1 tampon ». Récompense quand l'objectif est atteint. */
type Settings = { goal: number; reward: string; autoAppointment: boolean; autoShop: boolean; qrEnabled: boolean };

export function LoyaltyBoard({ settings, cards, clients, canManage }: { settings: Settings; cards: CardRow[]; clients: Client[]; canManage: boolean }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string; reward?: boolean } | null>(null);
  const [pending, start] = useTransition();
  const byCustomer = new Map(cards.map((c) => [c.customerId, c]));
  const ql = q.trim().toLowerCase();
  const found = ql.length >= 2 ? clients.filter((c) => c.name.toLowerCase().includes(ql) || c.email?.toLowerCase().includes(ql) || c.phone?.replace(/\s/g, "").includes(ql.replace(/\s/g, ""))).slice(0, 8) : [];
  const run = (fn: () => Promise<Res>) => start(async () => { const r: Res = await fn().catch(() => ({ ok: false, error: t("Action impossible.") })); setMsg({ ok: r.ok, text: r.ok ? (r.message ?? t("Fait.")) : (r.error ?? t("Action impossible.")), reward: r.reward }); router.refresh(); });
  const ready = cards.filter((c) => c.stamps >= settings.goal);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4 *:last:grow">
        {settings.qrEnabled ? (
          <Link href="/app/fidelite/qr" className="flex items-center gap-4 rounded-xl border border-accent/20 bg-accent-soft p-4 transition-colors duration-150 hover:border-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground"><QrCode className="size-5" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold text-accent-soft-foreground">{t("Afficher le QR code à scanner")}</span><span className="block text-sm text-accent-soft-foreground/80">{t("Votre client le scanne avec son téléphone : il reçoit son tampon et voit sa carte.")}</span></span>
          </Link>
        ) : null}
        <Card className="p-5">
          <label htmlFor="ly-q" className="text-sm font-medium">{t("Donner un tampon à la main")}</label>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input id="ly-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Nom, e-mail ou téléphone du client")} className="pl-9" autoComplete="off" />
          </div>
          {found.length ? (
            <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
              {found.map((c) => {
                const card = byCustomer.get(c.id);
                return (
                  <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span><span className="block text-xs text-muted">{card ? `${card.stamps}/${settings.goal} tampons` : t("Pas encore de carte")}</span></span>
                    <Button size="sm" loading={pending} icon={<Stamp className="size-4" aria-hidden="true" />} onClick={() => run(() => addStamp(c.id))}>{t("+ 1 tampon")}</Button>
                  </li>
                );
              })}
            </ul>
          ) : ql.length >= 2 ? <p className="mt-2 text-sm text-muted">{t("Aucun client trouvé. Ajoutez-le d'abord dans Clients.")}</p> : null}
          {msg ? <p className={cn("mt-3 rounded-lg px-3 py-2 text-sm", msg.reward ? "bg-warning-soft font-medium text-warning" : msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger")} role={msg.ok ? "status" : "alert"}>{msg.reward ? <Gift className="mr-1.5 inline size-4" aria-hidden="true" /> : null}{msg.text}</p> : null}
        </Card>

        {ready.length ? (
          <Card className="border-warning">
            <CardHeader title={t("Récompenses à offrir")} description={t("{reward}. Le client montre le code affiché sur sa carte : s'il correspond, offrez la récompense puis cliquez sur « Offerte ». La carte repart à zéro.", { reward: settings.reward })} />
            <ul className="divide-y divide-border">
              {ready.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span><span className="block text-xs text-muted">{c.stamps}/{settings.goal} {t("tampons")}</span></span>
                  {c.code ? <span className="rounded-md bg-surface-muted px-2 py-1 font-mono text-base font-bold tracking-widest tabular-nums" title={t("Code affiché sur la carte du client")}>{c.code}</span> : null}
                  <Button size="sm" variant="secondary" loading={pending} icon={<Gift className="size-4" aria-hidden="true" />} onClick={() => run(() => redeemReward(c.id))}>{t("Offerte")}</Button>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card className="overflow-hidden">
          <h2 className="border-b border-border px-5 py-3 font-semibold">Cartes <span className="font-normal text-muted">· {cards.length}</span></h2>
          {cards.length === 0 ? <p className="px-5 py-8 text-center text-sm text-muted">{t("Aucune carte pour l'instant : elle se crée au premier tampon (le client la reçoit par e-mail s'il en a un).")}</p> : (
            <ul className="divide-y divide-border">
              {cards.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span><span className="block text-xs text-muted">{c.rewards ? `${c.rewards} récompense${c.rewards > 1 ? "s" : ""} · ` : ""}{c.last ? `dernier passage le ${new Intl.DateTimeFormat(intlLocale(t.locale), { day: "numeric", month: "short" }).format(new Date(c.last))}` : ""}</span></span>
                  <span className="flex gap-0.5" aria-label={`${c.stamps} tampons sur ${settings.goal}`}>{Array.from({ length: settings.goal }, (_, i) => <span key={i} className={cn("size-2.5 rounded-full", i < c.stamps ? "bg-accent" : "bg-surface-muted")} />)}</span>
                  <button type="button" onClick={() => navigator.clipboard?.writeText(c.url).then(() => setMsg({ ok: true, text: `Lien de la carte de ${c.name} copié.` }), () => {})} className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text" aria-label={`Copier le lien de la carte de ${c.name}`}><Link2 className="size-4" aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card className="p-5">
        <h2 className="font-semibold">{t("Votre programme")}</h2>
        <p className="mt-1 text-sm text-muted">{settings.goal} tampons = {settings.reward}</p>
        <ul className="mt-2 space-y-1 text-xs text-muted">
          {settings.qrEnabled ? <li>{t("Tampon par QR code activé")}</li> : null}
          {settings.autoAppointment ? <li>{t("Tampon automatique après chaque rendez-vous honoré")}</li> : null}
          {settings.autoShop ? <li>{t("Tampons avec les achats en ligne")}</li> : null}
        </ul>
        {canManage ? <ButtonLink href="/app/fidelite/programme" size="sm" variant="secondary" className="mt-4">{t("Modifier le programme")}</ButtonLink> : null}
      </Card>
    </div>
  );
}
