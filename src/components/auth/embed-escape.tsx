"use client";

import { useState, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { useEmbedded } from "@/lib/use-embedded";

/**
 * Filet de sécurité : page de compte affichée dans le cadre d'un autre site (ancien lien, code d'intégration ancien).
 * Le cookie de connexion y serait refusé : on propose d'ouvrir la même page dans un onglet plutôt qu'un formulaire qui échoue.
 */
export function EmbedEscape({ en, children }: { en: boolean; children: ReactNode }) {
  const embedded = useEmbedded();
  const [opened, setOpened] = useState(false);
  if (!embedded) return <>{children}</>;
  return (
    <div className="py-10 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{opened ? (en ? "Continue in the new tab" : "Continuez dans le nouvel onglet") : en ? "Your Skydev account" : "Votre compte Skydev"}</h1>
      <p className="mt-2 text-muted">{en ? "To keep your account safe, this step opens in its own tab." : "Pour protéger votre compte, cette étape s'ouvre dans son propre onglet."}</p>
      {/* L'adresse de la page, lue au clic : elle garde l'e-mail et la suite déjà connus. */}
      <a href="/connexion" target="_blank" rel="noopener" onClick={(e) => { e.currentTarget.href = window.location.href; setOpened(true); }} className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-medium text-accent-foreground hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{en ? "Open" : "Ouvrir"}<ExternalLink className="size-4" aria-hidden="true" /></a>
    </div>
  );
}
