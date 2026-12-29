"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LifeBuoy, X } from "lucide-react";
import { useT } from "@/components/app-locale";
import { ProSupportChat } from "@/components/support/pro-support-chat";
import { useDodge } from "@/components/support/use-dodge";
import { useSpacePath } from "@/lib/use-space-path";

// Écrans plein écran (caisse, cuisine) : pas de bouton flottant par-dessus.
const HIDDEN = ["/app/caisse", "/app/commandes", "/app/livraison"];

/**
 * « Assistance » : un seul bouton en bas à droite, sur toutes les pages, qui ouvre la discussion avec l'équipe.
 * Sur téléphone : plein écran, comme une application de messagerie.
 */
export function AssistancePanel() {
  const t = useT();
  const pathname = useSpacePath();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Réponses de l'équipe : pastille sur le bouton.
  useEffect(() => {
    let stop = false;
    let timer = 0;
    const peek = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch("/api/support?peek=1", { cache: "no-store" });
          if (r.ok && !stop) setUnread(((await r.json()) as { unread: number }).unread);
        } catch {
          /* hors ligne */
        }
      }
      if (!stop) timer = window.setTimeout(peek, 20000);
    };
    void peek();
    return () => { stop = true; window.clearTimeout(timer); };
  }, [open]);

  // Ouverture depuis ailleurs : lien « ?assistance=1 » ou évènement « sky-assistance ».
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("sky-assistance", show);
    return () => window.removeEventListener("sky-assistance", show);
  }, []);
  // Le panneau reste chargé d'une page à l'autre : l'adresse est relue à chaque navigation, puis nettoyée (un second clic rouvre, un rechargement non).
  const asked = useSearchParams().get("assistance") === "1";
  useEffect(() => {
    if (!asked) return;
    window.dispatchEvent(new Event("sky-assistance"));
    const u = new URL(location.href);
    u.searchParams.delete("assistance");
    window.history.replaceState(window.history.state, "", u);
  }, [asked]);

  // Toujours avant la sortie : React exige les mêmes appels à chaque affichage, même quand le bouton est caché.
  const hidden = HIDDEN.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const launcher = useDodge(open || hidden);
  if (hidden) return null;
  // Pas sur les écrans de démarrage : sur téléphone, le bouton passait devant « Continuer ».
  if (!open) return pathname.startsWith("/app/demarrer") && !unread ? null : (
    <button ref={launcher} type="button" data-ai-launcher={unread ? "busy" : "idle"} aria-label={t("Assistance")} onClick={() => setOpen(true)} className="fixed right-3 bottom-[max(0.75rem,var(--bottom-edge))] z-40 inline-flex size-11 items-center justify-center gap-2 rounded-full border border-border bg-surface/95 text-accent shadow-md backdrop-blur transition-[color,background-color,translate] duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:right-4 sm:bottom-[max(1rem,var(--bottom-edge))] sm:h-12 sm:w-auto sm:border-0 sm:bg-accent sm:px-4 sm:font-medium sm:text-accent-foreground sm:shadow-lg sm:hover:bg-accent-hover print:hidden">
          <LifeBuoy className="size-5" aria-hidden="true" /><span className="hidden sm:inline">{t("Assistance")}</span>
          {unread ? <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-danger text-xs font-semibold text-white sm:static" aria-label={t("{n} message(s) de l'équipe", { n: unread })}>{unread}</span> : null}
        </button>
  );
  return (
    <section role="dialog" aria-modal="false" aria-labelledby="ai-title" className="fixed inset-x-0 top-0 bottom-0 z-50 flex h-dvh flex-col bg-surface pt-[env(safe-area-inset-top)] pb-[var(--bottom-edge)] sm:inset-x-auto sm:top-auto sm:right-4 sm:bottom-4 sm:h-[min(680px,85dvh)] sm:w-[400px] sm:rounded-2xl sm:border sm:border-border sm:pt-0 sm:pb-0 sm:shadow-2xl print:hidden">
      <header className="flex items-center gap-1 border-b border-border px-3 py-2.5">
        <LifeBuoy className="ml-1 size-5 text-accent" aria-hidden="true" />
        <h2 id="ai-title" className="ml-1 flex-1 font-semibold">{t("Assistance")}</h2>
        <button type="button" onClick={() => setOpen(false)} className="flex size-11 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent" aria-label={t("Fermer l'assistance")}><X className="size-5" aria-hidden="true" /></button>
      </header>
      <ProSupportChat autoStart className="min-h-0 flex-1" />
    </section>
  );
}
