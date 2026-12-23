"use client";

import { useMemo, useSyncExternalStore } from "react";

export type Booker = { firstName: string; lastName: string; email: string; phone: string };
const KEY = "sky-booker";
const noop = () => () => {};

/**
 * Coordonnées déjà tapées, pour un deuxième rendez-vous juste après. Gardées le temps de l'onglet seulement :
 * sur l'ordinateur d'une bibliothèque ou d'un proche, la personne suivante ne les voit pas.
 */
export function rememberBooker(b: Booker) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ firstName: b.firstName, lastName: b.lastName, email: b.email, phone: b.phone })); } catch { /* stockage refusé : tant pis */ }
}
export function useBooker(): Booker | null {
  const raw = useSyncExternalStore(noop, () => { try { return sessionStorage.getItem(KEY); } catch { return null; } }, () => null);
  return useMemo(() => {
    try {
      const v = raw ? (JSON.parse(raw) as Partial<Booker>) : null;
      return v ? { firstName: String(v.firstName ?? ""), lastName: String(v.lastName ?? ""), email: String(v.email ?? ""), phone: String(v.phone ?? "") } : null;
    } catch { return null; }
  }, [raw]);
}
