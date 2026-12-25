"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

type Alerts = { by: Record<string, number>; total: number };
const NONE: Alerts = { by: {}, total: 0 };
const Ctx = createContext<Alerts>(NONE);
export const useBusinessAlerts = () => useContext(Ctx);

/** Ce qui attend dans les autres entreprises, relu au retour sur l'écran, en changeant de page et chaque minute. */
export function BusinessAlerts({ several, current, children }: { several: boolean; current: string; children: ReactNode }) {
  const [by, setBy] = useState<Record<string, number>>({});
  const path = usePathname();
  useEffect(() => {
    if (!several) return;
    let live = true;
    const read = async () => {
      if (document.visibilityState !== "visible") return;
      const r = await fetch("/api/pastilles", { cache: "no-store" }).then((x) => (x.ok ? (x.json() as Promise<Record<string, number>>) : null)).catch(() => null);
      if (live && r) setBy(r);
    };
    const soon = setTimeout(read, 150), timer = setInterval(read, 60_000);
    document.addEventListener("visibilitychange", read);
    return () => { live = false; clearTimeout(soon); clearInterval(timer); document.removeEventListener("visibilitychange", read); };
  }, [several, current, path]);
  const value = useMemo(() => { const rest = Object.fromEntries(Object.entries(by).filter(([id]) => id !== current)); return { by: rest, total: Object.values(rest).reduce((a, b) => a + b, 0) }; }, [by, current]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
