"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Tient l'écran à jour quand un collègue ajoute, confie ou coche une tâche. Le direct n'est ouvert que si la page est
 * visible ; au retour sur la page (tablette réveillée, autre onglet), tout est relu. Sans direct : relève lente.
 */
export function TodoLive() {
  const router = useRouter();
  useEffect(() => {
    let es: EventSource | null = null, wait: ReturnType<typeof setTimeout> | null = null, live = false, seen = false;
    const refresh = () => {
      if (wait) clearTimeout(wait);
      // Plusieurs changements d'affilée : une seule relecture. La cloche se relit en même temps.
      wait = setTimeout(() => {
        // Sans réseau, Next remplacerait la page par une erreur du navigateur : on attend le retour de la connexion.
        if (!navigator.onLine) return;
        router.refresh(); window.dispatchEvent(new Event("sky-live"));
      }, 120);
    };
    const open = () => {
      if (es || document.hidden || typeof EventSource === "undefined") return;
      es = new EventSource("/api/taches/stream");
      es.onopen = () => { live = true; if (seen) refresh(); seen = true; };
      es.onerror = () => { live = false; };
      es.onmessage = refresh;
    };
    const onVisible = () => { if (document.hidden) { es?.close(); es = null; live = false; } else open(); };
    open();
    document.addEventListener("visibilitychange", onVisible);
    const slow = setInterval(() => { if (!document.hidden && !live) void fetch("/api/taches/stream?ping=1", { cache: "no-store" }).then((r) => { if (r.status === 204) refresh(); }).catch(() => {}); }, 15_000);
    return () => { es?.close(); if (wait) clearTimeout(wait); clearInterval(slow); document.removeEventListener("visibilitychange", onVisible); };
  }, [router]);
  return null;
}
