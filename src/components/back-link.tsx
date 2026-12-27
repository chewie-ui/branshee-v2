"use client";

import { useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";

const noop = () => () => {};

/** Retour à la page précédente. Absent dans un onglet neuf : il n'y a rien derrière. */
export function BackLink({ label, className }: { label: string; className: string }) {
  const can = useSyncExternalStore(noop, () => window.history.length > 1, () => false);
  return can ? <button type="button" onClick={() => window.history.back()} className={className}><ArrowLeft className="size-5" aria-hidden="true" />{label}</button> : null;
}
