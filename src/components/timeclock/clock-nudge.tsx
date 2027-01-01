"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { Button } from "@/components/ui/button";
import { addActivity, EMPTY, quietFor, RECHECK, shouldAsk, SLICE, SNOOZE, type Nudge } from "@/lib/clock-nudge";
import { useSpacePath } from "@/lib/use-space-path";
import { clockIn, clockStatus, endBreak } from "@/server/actions/timeclock";

const HIDDEN = ["/app/planning/pointage", "/app/caisse", "/app/commandes", "/app/livraison"];
const keyOf = (member: string) => `sky_pointer_${member}`;
const offOf = (member: string) => `sky_pointer_off_${member}`;
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* navigation privée */ } };
const read = (k: string): Nudge => { try { return { ...EMPTY, ...JSON.parse(get(k) ?? "{}") }; } catch { return EMPTY; } };

/** La personne travaille dans Skydev sans avoir pointé : on le lui propose, sans jamais pointer à sa place. */
export function ClockNudge({ member }: { member: string }) {
  const t = useT();
  const router = useRouter();
  const path = useSpacePath();
  const [ask, setAsk] = useState<"out" | "break" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, go] = useTransition();
  const busy = useRef(false);
  const hidden = HIDDEN.some((h) => path.startsWith(h));
  useEffect(() => {
    if (hidden) return;
    const key = keyOf(member);
    let seen = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - seen < SLICE || busy.current || get(offOf(member))) return;
      seen = now;
      const n = addActivity(read(key), now);
      put(key, JSON.stringify(n));
      if (!shouldAsk(n, now)) return;
      busy.current = true;
      // Tout de suite en silence : un autre onglet ne pose pas la même question.
      put(key, JSON.stringify(quietFor(now, RECHECK)));
      void clockStatus().then((s) => { if (s === "out" || s === "break") { setMsg(null); setAsk(s); } else busy.current = false; }, () => { busy.current = false; });
    };
    const events = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const e of events) window.addEventListener(e, onActivity, { passive: true });
    return () => { for (const e of events) window.removeEventListener(e, onActivity); };
  }, [member, hidden]);
  const close = (ms: number) => { put(keyOf(member), JSON.stringify(quietFor(Date.now(), ms))); busy.current = false; setAsk(null); setMsg(null); };
  if (!ask || hidden) return null;
  const run = () => go(async () => {
    const r = await (ask === "out" ? clockIn() : endBreak()).catch(() => ({ ok: false as const, error: "Action impossible. Vérifiez votre connexion." }));
    setMsg({ ok: r.ok, text: r.ok ? r.message ?? "" : r.error });
    if (r.ok) { router.refresh(); window.setTimeout(() => close(RECHECK), 2500); }
  });
  return (
    <div role="status" className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-md rounded-2xl border border-border bg-surface p-4 shadow-xl sm:bottom-6">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-foreground"><Clock className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{msg?.ok ? t(msg.text) : ask === "out" ? t("Vous travaillez ? Pensez à pointer.") : t("Votre pause est-elle terminée ?")}</p>
          {msg?.ok ? null : <p className={msg ? "mt-0.5 text-sm text-danger" : "mt-0.5 text-sm text-muted"}>{msg ? t(msg.text) : ask === "out" ? t("Votre arrivée n'est pas encore enregistrée.") : t("Vous êtes encore indiqué en pause.")}</p>}
        </div>
        <button type="button" onClick={() => close(SNOOZE)} aria-label={t("Fermer")} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button>
      </div>
      {msg?.ok ? null : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" className="flex-1" loading={pending} onClick={run}>{ask === "out" ? t("Pointer mon arrivée") : t("Reprendre le travail")}</Button>
            <Button type="button" variant="secondary" className="flex-1" disabled={pending} onClick={() => close(SNOOZE)}>{t("Pas maintenant")}</Button>
          </div>
          <button type="button" onClick={() => { put(offOf(member), "1"); close(SNOOZE); }} className="mt-1 min-h-11 w-full text-sm text-muted underline-offset-4 hover:underline">{t("Ne plus me le rappeler")}</button>
        </>
      )}
    </div>
  );
}

/** Page Pointage : remettre ou couper le rappel sur cet appareil. */
export function ClockNudgeToggle({ member }: { member: string }) {
  const t = useT();
  const [on, setOn] = useState<boolean | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture du navigateur après l'affichage
  useEffect(() => setOn(!get(offOf(member))), [member]);
  if (on === null) return null;
  return (
    <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" checked={on} onChange={(e) => { put(offOf(member), e.target.checked ? null : "1"); setOn(e.target.checked); }} className="size-5 shrink-0 accent-(--accent)" />
      <span>{t("Me rappeler de pointer quand je travaille dans Skydev")}<span className="block text-muted">{t("Après quelques minutes d'utilisation, sur cet appareil.")}</span></span>
    </label>
  );
}
