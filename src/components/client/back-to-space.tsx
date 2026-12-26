"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

export const FROM_SPACE = "sky:espace-client";
const noop = () => () => {};
const from = () => { try { return sessionStorage.getItem(FROM_SPACE); } catch { return null; } };

/** Pages ouvertes depuis l'espace client (rendez-vous, commande, carte, exercices) : le retour, absent pour qui arrive par un e-mail ou un QR code. */
export function BackToSpace() {
  const path = usePathname() ?? "";
  const back = useSyncExternalStore(noop, from, () => null);
  if (!back || !/^\/(r|commande|fidelite|exercices)\/[^/]+$/.test(path)) return null;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-3 print:hidden">
      <Link href={back} className="-ml-2 inline-flex h-11 items-center gap-2 rounded-full px-3 text-base font-medium transition-colors duration-150 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><ArrowLeft className="size-5" aria-hidden="true" />Retour à mon espace</Link>
    </div>
  );
}
