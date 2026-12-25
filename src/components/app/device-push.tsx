"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { pushState, subscribeDevice, unsubscribeDevice, type PushState } from "@/lib/device-push";
import { removeDevicePush, saveDevicePush } from "@/server/actions/web-push";

const LATER = "sky-push-plus-tard";

/**
 * Tâches et messages de l'équipe, en notification sur cet appareil (ordinateur ou téléphone), jamais par e-mail.
 * `card` : proposition en haut de Tâches et de Messagerie, qui disparaît une fois activée ou refusée. Sinon : la ligne des réglages.
 */
export function DevicePush({ publicKey, card = false, inset = false }: { publicKey: string; card?: boolean; /** Dans une discussion : bande sous le titre. */ inset?: boolean }) {
  const t = useT();
  const [state, setState] = useState<PushState>("loading");
  const [hidden, setHidden] = useState(card);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    void pushState().then((s) => {
      if (!live) return;
      setState(s);
      if (card) { let later = false; try { later = localStorage.getItem(LATER) === "1"; } catch { /* stockage indisponible */ } setHidden(later || (s !== "off" && s !== "ios-install")); }
    });
    return () => { live = false; };
  }, [card]);

  const enable = () => start(async () => {
    setMsg(null);
    try {
      const keys = await subscribeDevice(publicKey);
      if (!keys) return setState(Notification.permission === "denied" ? "blocked" : "off");
      const r = await saveDevicePush(keys);
      if (r.ok) { setState("on"); setMsg("Notifications activées : une notification d'essai vient d'être envoyée."); } else setMsg(r.error ?? "Impossible d'activer les notifications sur cet appareil.");
    } catch { setMsg("Impossible d'activer les notifications sur cet appareil."); }
  });
  const disable = () => start(async () => {
    const e = await unsubscribeDevice().catch(() => null);
    if (e) await removeDevicePush(e).catch(() => {});
    setState("off"); setMsg(null);
  });
  const later = () => { setHidden(true); try { localStorage.setItem(LATER, "1"); } catch { /* stockage indisponible */ } };

  if (!publicKey || hidden || (card && state === "loading")) return null;
  const hint = {
    loading: "Recevez une notification lorsqu'une tâche vous est confiée ou qu'un message vous est envoyé, même lorsque Skydev est fermé.",
    off: "Recevez une notification lorsqu'une tâche vous est confiée ou qu'un message vous est envoyé, même lorsque Skydev est fermé.",
    on: "Activées sur cet appareil. À activer aussi sur vos autres appareils.",
    unsupported: "Votre navigateur ne permet pas les notifications.",
    blocked: "Bloquées par cet appareil : autorisez les notifications de Skydev dans ses réglages, puis rechargez la page.",
    "ios-install": "Sur iPhone et iPad : touchez Partager, puis « Sur l'écran d'accueil ». Ouvrez ensuite Skydev depuis son icône et activez les notifications.",
  }[state];
  const button = state === "off" || state === "loading"
    ? <Button onClick={enable} loading={pending} disabled={state === "loading"}>{t("Activer")}</Button>
    : state === "on" && !card ? <Button variant="secondary" onClick={disable} loading={pending}>{t("Désactiver")}</Button> : null;
  if (!card) return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm font-medium">{t("Tâches et messages sur cet appareil")}</p>
        <p className="mt-0.5 text-sm text-muted" role="status">{t(msg ?? hint)}</p>
      </div>
      {button}
    </div>
  );
  // Une seule ligne sur téléphone : l'explication ne s'y montre que si elle sert (iPhone, réponse, erreur).
  const needed = !!msg || state === "ios-install" || state === "blocked";
  return (
    <div className={cn("flex items-center gap-3 bg-surface py-2 pr-2 pl-4", inset ? "border-b border-border" : "mb-6 rounded-[22px]")}>
      <Bell className="size-6 shrink-0 text-accent" aria-hidden="true" />
      <div className="min-w-0 flex-1 py-1">
        <p className="text-base leading-snug font-semibold">{t("Notifications sur cet appareil")}</p>
        <p className={cn("text-base text-muted", !needed && "max-sm:hidden")} role="status">{t(msg ?? (state === "off" ? "Lorsqu'une tâche ou un message vous est adressé." : hint))}</p>
      </div>
      {button}
      <button type="button" onClick={later} aria-label={t("Fermer")} className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"><X className="size-5" aria-hidden="true" /></button>
    </div>
  );
}
