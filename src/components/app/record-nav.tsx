"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import type { NavItem } from "@/lib/navigation";

/** Fiche ouverte (un client, un patient) : ses rubriques s'affichent dans le menu de l'application, sous son nom. */
export type RecordNavData = { name: string; back: { href: string; label: string }; active: string; groups: { label: string | null; items: { key: string; href: string; label: string; icon: NavItem["icon"]; /** Seulement sur un écran tactile. */ touch?: boolean }[] }[] };

let current: RecordNavData | null = null;
const listeners = new Set<() => void>();
const publish = (v: RecordNavData | null) => { current = v; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const useRecordNav = () => useSyncExternalStore(subscribe, () => current, () => null);

/** Posé par la page de la fiche : le menu apparaît avec elle et disparaît quand on la quitte. */
export function RecordNav({ data }: { data: RecordNavData }) {
  const key = JSON.stringify(data);
  useLayoutEffect(() => {
    const mine = JSON.parse(key) as RecordNavData;
    publish(mine);
    return () => { if (current === mine) publish(null); };
  }, [key]);
  return null;
}
