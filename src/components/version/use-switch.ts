"use client";

import { useState } from "react";
import { switchVersion } from "@/server/actions/ui-version";

/** Change de version puis recharge toute la page : l'autre version est un autre serveur. */
export function useSwitch() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async (to: "v1" | "v2") => {
    setBusy(true); setError(null);
    const r = await switchVersion(to).catch(() => ({ ok: false as const, error: "Pas de connexion. Réessayez." }));
    if (r.ok) return window.location.assign("/app");
    setBusy(false); setError(r.error);
  };
  return { go, busy, error };
}
