"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, RefreshCw, Tablet } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button, ButtonLink } from "@/components/ui/button";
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
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
              <ButtonLink href={url} target="_blank" rel="noopener noreferrer" icon={<ExternalLink className="size-4 shrink-0" aria-hidden="true" />}>{t("Ouvrir la borne")}</ButtonLink>
              <Button variant="secondary" icon={<Copy className="size-4 shrink-0" aria-hidden="true" />} onClick={() => navigator.clipboard?.writeText(url).then(() => setMsg(t("Lien copié.")), () => setMsg(t("Copie impossible. Ouvrez la borne et copiez son adresse.")))}>{t("Copier le lien")}</Button>
            </div>
            <p className="text-xs text-muted">{t("Ouvrez la borne sur la tablette et ajoutez-la à l'écran d'accueil. Gardez le lien pour vous : toute personne qui l'a voit la borne (le code reste nécessaire pour pointer).")}</p>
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
