"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, RefreshCw, Tablet } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useT } from "@/components/app-locale";
import { resetClockPin, setKiosk } from "@/server/actions/clock-kiosk";

/** Responsable : la borne de pointage sur une tablette partagée (nom + code PIN). */
export function KioskCard({ token, origin, people }: { token: string | null; origin: string; people: { id: string; name: string; hasPin: boolean }[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const url = token ? `${origin}/pointage/${token}` : null;
  const act = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => { const r = await fn(); setMsg(r.ok ? r.message ?? null : r.error ?? null); router.refresh(); });
  const missing = people.filter((p) => !p.hasPin);
  return (
    <Card>
      <CardHeader title={t("Borne de pointage (tablette)")} description={t("Une tablette à l'entrée : chacun touche son nom, tape son code et pointe. Chaque personne choisit son code dans Mon compte.")} />
      <div className="space-y-4 p-5">
        {url ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-surface-muted px-3 py-2 text-xs">{url}</code>
              <Button size="sm" variant="secondary" icon={<Copy className="size-4" aria-hidden="true" />} onClick={() => { void navigator.clipboard?.writeText(url); setMsg(t("Lien copié.")); }}>{t("Copier")}</Button>
              <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-2 rounded-lg border border-border-strong px-3 text-sm font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><ExternalLink className="size-4" aria-hidden="true" />{t("Ouvrir")}</a>
            </div>
            <p className="text-xs text-muted">{t("Ouvrez ce lien sur la tablette et ajoutez-le à l'écran d'accueil. Gardez-le pour vous : toute personne qui a le lien voit la borne (le code reste nécessaire pour pointer).")}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" aria-hidden="true" />} loading={pending} onClick={() => act(() => setKiosk("regenerate"))}>{t("Changer le lien")}</Button>
              <Button size="sm" variant="ghost" loading={pending} onClick={() => act(() => setKiosk("off"))}>{t("Désactiver la borne")}</Button>
            </div>
          </>
        ) : (
          <Button icon={<Tablet className="size-4" aria-hidden="true" />} loading={pending} onClick={() => act(() => setKiosk("on"))}>{t("Activer la borne")}</Button>
        )}

        <div className="border-t border-border pt-4">
          <p className="text-sm font-medium">{t("Codes de l'équipe")}</p>
          <ul className="mt-2 divide-y divide-border">
            {people.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate">{p.name}</span>
                <span className="flex items-center gap-2">
                  {p.hasPin ? <Badge tone="success">{t("Code choisi")}</Badge> : <Badge tone="warning">{t("Pas encore de code")}</Badge>}
                  {p.hasPin ? <Button size="sm" variant="ghost" loading={pending} onClick={() => act(() => resetClockPin(p.id))}>{t("Effacer")}</Button> : null}
                </span>
              </li>
            ))}
          </ul>
          {missing.length ? <p className="mt-2 text-xs text-muted">{t("Sans code, la personne ne peut pas pointer sur la borne : elle le choisit dans Mon compte › Code de pointage.")}</p> : null}
        </div>
        {msg ? <p className="text-sm text-muted" role="status">{t(msg)}</p> : null}
      </div>
    </Card>
  );
}
