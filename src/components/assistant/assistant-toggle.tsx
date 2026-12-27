"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setAssistantEnabled } from "@/server/actions/assistant";
import { useT } from "@/components/app-locale";

export function AssistantToggle({ on }: { on: boolean }) {
  const t = useT();
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [notHealth, setNotHealth] = useState(false);
  const toggle = () =>
    start(async () => {
      const r: { ok: boolean; error?: string; message?: string } = await setAssistantEnabled(!on, notHealth).catch(() => ({ ok: false, error: t("Action impossible. Vérifiez votre connexion.") }));
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? t("Fait.")) : (r.error ?? t("Action impossible.")) });
      router.refresh();
    });
  return (
    <div className="mt-6 space-y-4">
      {!on ? <label className="flex w-full items-start gap-3 text-base"><input type="checkbox" className="mt-0.5 size-4" checked={notHealth} onChange={(e) => setNotHealth(e.target.checked)} />{t("Je confirme que mon entreprise n'est pas une profession de santé (aucune donnée de patient).")}</label> : null}
      <Button className="h-12 rounded-full px-6 text-base" variant={on ? "secondary" : "primary"} loading={pending} disabled={!on && !notHealth} onClick={toggle}>{on ? t("Désactiver") : t("Activer l'assistant")}</Button>
      {msg ? <p className={msg.ok ? "text-base text-success" : "text-base text-danger"} role={msg.ok ? "status" : "alert"}>{t(msg.text)}</p> : null}
    </div>
  );
}
