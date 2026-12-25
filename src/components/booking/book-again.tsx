"use client";

import type { ReactNode } from "react";
import { useEmbedded } from "@/lib/use-embedded";

/** Retour à la réservation. Dans le cadre du site d'un professionnel, seulement le calendrier, comme à l'aller. */
export function BookAgain({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  const embedded = useEmbedded();
  return <a href={embedded ? `${href}?sections=booking` : href} className={className}>{children}</a>;
}
