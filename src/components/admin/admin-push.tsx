"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { removeAdminPush, saveAdminPush } from "@/server/actions/web-push";

const toKey = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));

/** Bouton de l'admin : recevoir sur cet appareil une notification quand un client écrit à l'assistance. */
export function AdminPush({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<"loading" | "unsupported" | "ios-install" | "off" | "on" | "blocked">("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState(ios && !standalone ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js").catch(() => null);
      const sub = await reg?.pushManager.getSubscription().catch(() => null);
      setState(sub && Notification.permission === "granted" ? "on" : "off");
    })();
  }, []);

  const enable = () =>
    start(async () => {
      setMsg(null);
      try {
        if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }));
        const j = sub.toJSON();
        const r = await saveAdminPush({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
        if (r.ok) { setState("on"); setMsg("Activé : une notification d'essai vient de partir."); } else setMsg(r.error ?? "Erreur.");
      } catch {
        setMsg("Impossible d'activer les notifications sur cet appareil.");
      }
    });
  const disable = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { await removeAdminPush(sub.endpoint); await sub.unsubscribe().catch(() => {}); }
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
