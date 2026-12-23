"use client";

import type { ComponentProps } from "react";
import { useEmbedded } from "@/lib/use-embedded";

/**
 * Lien vers un compte (inscription, connexion). Dans le cadre d'un site de pro, les navigateurs refusent le cookie de
 * connexion : le compte serait créé, puis l'écran suivant planterait. On ouvre donc un vrai onglet.
 */
export function NewTabLink(props: ComponentProps<"a"> & { href: string }) {
  const embedded = useEmbedded();
  return <a {...props} {...(embedded ? { target: "_blank", rel: "noopener" } : {})} />;
}
