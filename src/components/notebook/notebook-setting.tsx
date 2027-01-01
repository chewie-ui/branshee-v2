"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/app-locale";
import { Card, CardHeader } from "@/components/ui/card";
import { saveUiPrefs } from "@/server/actions/ui";

/** Mon compte › Carnet manuscrit : l'afficher aussi sur un ordinateur sans écran tactile (tablette graphique, souris). */
export function NotebookSetting({ on: initial }: { on: boolean }) {
  const t = useT();
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, go] = useTransition();
  const change = (v: boolean) => { setOn(v); setMsg(null); go(async () => {
    const r = await saveUiPrefs({ notebookPc: v }).catch(() => null);
    if (r?.ok) { setMsg({ ok: true, text: "Enregistré" }); router.refresh(); } else { setOn(!v); setMsg({ ok: false, text: "L'enregistrement a échoué." }); }
  }); };
  return (
    <Card>
      <CardHeader title={t("Carnet manuscrit")} description={t("Sur une tablette, un téléphone ou un écran tactile, le carnet est toujours affiché. Sur un ordinateur, il apparaît seulement si la fiche contient déjà des pages écrites.")} />
      <div className="p-5">
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input type="checkbox" checked={on} disabled={pending} onChange={(e) => change(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-(--accent)" />
          <span>{t("Toujours l'afficher sur ordinateur")}<span className="block text-sm text-muted">{t("Utile avec une tablette graphique, ou pour écrire à la souris.")}</span></span>
        </label>
        {msg ? <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "mt-3 text-sm text-success" : "mt-3 text-sm text-danger"}>{t(msg.text)}</p> : null}
      </div>
    </Card>
  );
}
