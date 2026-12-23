"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { useT } from "@/components/app-locale";
import { keepOldVersion } from "@/server/actions/ui-version";
import { useSwitch } from "@/components/version/use-switch";

const MAIN = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-base font-semibold text-accent-foreground transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60";
const SECOND = "inline-flex min-h-12 items-center justify-center rounded-xl border border-border-strong bg-surface px-5 text-base font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60";

/** Ancienne version : le message de Quentin (une seule fois), puis un bouton discret sur l'accueil pour changer d'avis. */
export function NewVersion({ asked }: { asked: boolean }) {
  const t = useT();
  // Sur l'adresse de l'entreprise, « /app » n'apparaît pas dans l'URL.
  const path = usePathname().replace(/^\/app(?=\/|$)/, "") || "/";
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(!asked);
  const { go, busy, error } = useSwitch();
  useEffect(() => { const d = ref.current; if (open && d && !d.open) d.showModal(); }, [open]);
  const later = () => { ref.current?.close(); setOpen(false); void keepOldVersion().catch(() => {}); };
  const tryIt = <>{busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : null}{t("Essayer la nouvelle version")}</>;

  if (open) return (
    <dialog ref={ref} aria-labelledby="nv-title" onCancel={(e) => { e.preventDefault(); if (!busy) later(); }} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-surface p-6 text-text shadow-xl backdrop:bg-black/50 sm:p-8">
      <h2 id="nv-title" className="text-2xl font-bold tracking-tight">{t("Skydev devient plus simple")}</h2>
      <div className="mt-4 space-y-3 text-base leading-relaxed">
        <p>{t("Bonjour,")}</p>
        <p>{t("J'ai eu des remarques comme quoi Skydev était trop compliqué, donc j'ai essayé de le rendre plus simple : j'ai tout refait en plus clair et plus épuré.")}</p>
        <p>{t("Je sais que ça a déjà changé il n'y a pas longtemps. Alors cette fois, c'est vous qui choisissez quand passer à la nouvelle version.")}</p>
        <p>{t("Vos rendez-vous, vos clients et vos réglages restent les mêmes, et vous pouvez revenir en arrière quand vous voulez jusqu'au 31 janvier.")}</p>
        <p>{t("Une question, ou quelque chose qui vous gêne ? Écrivez-moi avec le bouton « Assistance ».")}</p>
        <p className="font-semibold">Quentin</p>
      </div>
      {error ? <p role="alert" className="mt-4 text-base text-danger">{t(error)}</p> : null}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button type="button" autoFocus disabled={busy} onClick={() => go("v2")} className={MAIN}>{tryIt}</button>
        <button type="button" disabled={busy} onClick={later} className={SECOND}>{t("Plus tard")}</button>
      </div>
    </dialog>
  );
  if (path !== "/" && path !== "/rdv" && path !== "/compte") return null;
  return (
    <div className="mb-6">
      <button type="button" disabled={busy} onClick={() => go("v2")} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-strong bg-surface px-4 text-sm font-semibold transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4 text-accent" aria-hidden="true" />}{t("Essayer la nouvelle version")}<ArrowRight className="size-4" aria-hidden="true" />
      </button>
      {error ? <p role="alert" className="mt-2 text-sm text-danger">{t(error)}</p> : null}
    </div>
  );
}
