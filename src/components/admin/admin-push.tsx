"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { pushState, subscribeDevice, unsubscribeDevice, type PushState } from "@/lib/device-push";
import { removeAdminPush, saveAdminPush } from "@/server/actions/web-push";

/** Bouton de l'admin : recevoir sur cet appareil une notification quand un client écrit à l'assistance. */
export function AdminPush({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<PushState>("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { void pushState().then(setState); }, []);

  const enable = () =>
    start(async () => {
      setMsg(null);
      try {
        const keys = await subscribeDevice(publicKey);
        if (!keys) return setState("blocked");
        const r = await saveAdminPush(keys);
        if (r.ok) { setState("on"); setMsg("Activé : une notification d'essai vient de partir."); } else setMsg(r.error ?? "Erreur.");
      } catch {
        setMsg("Impossible d'activer les notifications sur cet appareil.");
      }
    });
  const disable = () =>
    start(async () => {
      const e = await unsubscribeDevice();
      if (e) await removeAdminPush(e);
      setState("off"); setMsg(null);
    });

  if (!publicKey || state === "loading" || state === "unsupported") return null;
  const box = "rounded-xl border border-border bg-surface p-3 text-sm";
  if (state === "ios-install")
    return <p className={box}><span className="font-medium">Recevoir les notifications sur ce téléphone :</span> touchez le bouton Partager de Safari, puis « Sur l&apos;écran d&apos;accueil ». Ouvrez ensuite Skydev depuis l&apos;icône et revenez ici.</p>;
  if (state === "blocked")
    return <p className={box}><BellOff className="mr-1.5 inline size-4 align-text-bottom" aria-hidden="true" />Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du téléphone ou du navigateur, puis rechargez la page.</p>;
  return (
    <div className={box}>
      <div className="flex flex-wrap items-center gap-3">
        {state === "on" ? <BellRing className="size-5 shrink-0 text-success" aria-hidden="true" /> : <Bell className="size-5 shrink-0 text-muted" aria-hidden="true" />}
        <span className="min-w-0 flex-1">{state === "on" ? "Notifications activées sur cet appareil." : "Soyez prévenu sur cet appareil dès qu'un client écrit à l'assistance."}</span>
        <button type="button" disabled={pending} onClick={state === "on" ? disable : enable}
          className={state === "on" ? "min-h-11 rounded-lg border border-border px-3 font-medium hover:border-border-strong disabled:opacity-60" : "min-h-11 rounded-lg bg-accent px-4 font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-60"}>
          {pending ? "…" : state === "on" ? "Désactiver" : "Activer les notifications"}
        </button>
      </div>
      {msg ? <p className="mt-2 text-muted" role="status">{msg}</p> : null}
    </div>
  );
}
