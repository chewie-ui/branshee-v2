"use client";

import { useState } from "react";
import { History, Loader2, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { closeWelcome } from "@/server/actions/ui-version";
import { useSwitch } from "@/components/version/use-switch";

/** Menu : revenir à l'ancienne présentation (jusqu'au 31 janvier). */
export function BackToOld({ className }: { className: string }) {
  const t = useT();
  const { go, busy, error } = useSwitch();
  return (
    <button type="button" disabled={busy} onClick={() => go("v1")} className={className}>
      {busy ? <Loader2 className="size-6 animate-spin text-muted" aria-hidden="true" /> : <History className="size-6 text-muted" aria-hidden="true" />}
      <span className="min-w-0 py-3"><span className="block">{t("Revenir à l'ancienne version")}</span><span className={`block text-base font-normal ${error ? "text-danger" : "text-muted"}`} role={error ? "alert" : undefined}>{t(error ?? "Possible jusqu'au 31 janvier")}</span></span>
    </button>
  );
}

/** Premier écran de la nouvelle version : rien n'a bougé, et où trouver le retour. */
export function NewVersionWelcome() {
  const t = useT();
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div role="status" className="mb-6 flex items-start gap-3 rounded-[22px] bg-accent-soft py-4 pr-3 pl-5">
      <div className="min-w-0 flex-1 py-1 text-base">
        <p className="font-semibold">{t("Voici la nouvelle version")}</p>
        <p>{t("Vous retrouvez toutes vos données. Pour revenir à l'ancienne : votre photo en haut à droite, puis « Revenir à l'ancienne version ».")}</p>
      </div>
      <button type="button" aria-label={t("Fermer")} onClick={() => { setOpen(false); void closeWelcome().catch(() => {}); }} className="flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"><X className="size-5" aria-hidden="true" /></button>
    </div>
  );
}
