"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink, RefreshCw, Tablet, Tv } from "lucide-react";
import { useT } from "@/components/app-locale";
import { ConfirmDialog } from "@/components/invoicing/confirm-dialog";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { setKioskAskPlace, setOrderKiosk } from "@/server/actions/orders";

/** Responsable : allumer la borne de commande et l'installer sur une tablette. */
export function KioskPanel({ url, qr, askPlace, canEdit, hasMenu }: { url: string | null; qr: string | null; askPlace: boolean; canEdit: boolean; hasMenu: boolean }) {
  const t = useT();
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [ask, setAsk] = useState(askPlace);
  const [confirm, setConfirm] = useState<"regenerate" | "off" | null>(null);
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, fail?: () => void) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, message: undefined, error: t("Une erreur est survenue. Réessayez.") }));
      setMsg(r.ok ? r.message ?? null : r.error ?? null);
      if (!r.ok) fail?.();
      setConfirm(null);
      router.refresh();
    });
  if (!hasMenu)
    return <Card className="p-8 text-center"><Tablet className="mx-auto size-10 text-muted" aria-hidden="true" /><p className="mt-3 text-lg font-semibold">{t("Commencez par votre carte")}</p><p className="mx-auto mt-1 max-w-md text-base text-muted">{t("Ajoutez vos plats avec leurs photos et leurs options. La borne les affichera automatiquement.")}</p><ButtonLink href="/app/commandes/carte" className="mt-5">{t("Ouvrir la carte")}</ButtonLink></Card>;
  if (!url)
    return (
      <Card className="p-8 text-center">
        <Tablet className="mx-auto size-10 text-muted" aria-hidden="true" />
        <p className="mt-3 text-lg font-semibold">{t("Vos clients commandent eux-mêmes sur une tablette")}</p>
        <p className="mx-auto mt-1 max-w-md text-base text-muted">{t("Ils choisissent, reçoivent un numéro et paient au comptoir. La commande arrive directement en cuisine.")}</p>
        {canEdit ? <Button className="mt-5" loading={pending} onClick={() => act(() => setOrderKiosk("on"))}>{t("Activer la borne")}</Button> : <p className="mt-4 text-base text-muted">{t("Demandez au responsable d'activer la borne.")}</p>}
        {msg ? <p className="mt-4 text-base" role="status">{t(msg)}</p> : null}
      </Card>
    );
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title={t("La borne")} />
        <div className="space-y-4 p-5">
          <div className="flex flex-col items-center gap-5 rounded-2xl bg-surface-muted p-5 text-center sm:p-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- image générée, sans fichier */}
            {qr ? <img src={qr} alt={t("Code QR de la borne")} width={288} height={288} className="aspect-square w-full max-w-72 rounded-2xl bg-white p-2" /> : null}
            <p className="max-w-md text-base text-balance">{t("Scannez ce code avec l'appareil photo de la tablette. Les étapes pour l'installer et la bloquer s'y affichent. Sur un ordinateur, cliquez sur « Ouvrir la borne ».")}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
            <ButtonLink href={url} target="_blank" rel="noopener noreferrer" icon={<ExternalLink className="size-4 shrink-0" aria-hidden="true" />}>{t("Ouvrir la borne")}</ButtonLink>
            <Button variant="secondary" icon={<Copy className="size-4 shrink-0" aria-hidden="true" />} onClick={() => navigator.clipboard?.writeText(url).then(() => setMsg(t("Lien copié.")), () => setMsg(t("Copie impossible. Ouvrez la borne et copiez son adresse.")))}>{t("Copier le lien")}</Button>
          </div>
          {canEdit ? (
            <>
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-muted p-4"><input type="checkbox" checked={ask} disabled={pending} onChange={(e) => { const on = e.target.checked; setAsk(on); act(() => setKioskAskPlace(on), () => setAsk(!on)); }} className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]" /><span><span className="block text-base font-medium">{t("Demander « Sur place » ou « À emporter »")}</span><span className="block text-sm text-muted">{t("Le choix s'affiche en cuisine avec la commande.")}</span></span></label>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" aria-hidden="true" />} onClick={() => setConfirm("regenerate")}>{t("Changer le lien")}</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm("off")}>{t("Désactiver la borne")}</Button>
              </div>
            </>
          ) : null}
          {msg ? <p className="text-base text-muted" role="status">{t(msg)}</p> : null}
        </div>
      </Card>
      <Card>
        <CardHeader title={t("L'écran des numéros")} />
        <div className="space-y-4 p-5">
          <p className="text-base text-muted">{t("Sur une télévision ou une deuxième tablette : vos clients voient quand leur commande est prête.")}</p>
          <ButtonLink variant="secondary" href={`${url}/numeros`} target="_blank" rel="noopener noreferrer" icon={<Tv className="size-4 shrink-0" aria-hidden="true" />}>{t("Ouvrir l'écran")}</ButtonLink>
        </div>
      </Card>
      <ConfirmDialog open={!!confirm} title={confirm === "off" ? t("Désactiver la borne ?") : t("Changer le lien de la borne ?")} confirmLabel={confirm === "off" ? t("Désactiver") : t("Changer le lien")} danger={confirm === "off"} loading={pending} onCancel={() => setConfirm(null)} onConfirm={() => act(() => setOrderKiosk(confirm!))}>{t("La tablette et l'écran des numéros cesseront de fonctionner avec le lien actuel.")}</ConfirmDialog>
    </div>
  );
}
