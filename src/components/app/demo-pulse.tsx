"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { demoPing } from "@/server/actions/demo-visit";

const AFTER_PAGES = 4;
const AFTER_MS = 90_000;

/**
 * Dans une démo : compte les pages vues (pour savoir si les visiteurs explorent), et, une fois que la personne a
 * vraiment regardé (4 pages ou 1 min 30), lui propose une seule fois de créer son compte. Fermable, jamais bloquant.
 */
export function DemoPulse({ href, label, fromPage }: { href: string; label: string; fromPage: boolean }) {
  const path = usePathname();
  const last = useRef<string | null>(null);
  const [show, setShow] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    demoPing("page").catch(() => {});
    // Le compte survit à un rechargement de page (onglet courant seulement) ; sans stockage, on repart de zéro.
    let n = 1;
    try { n = Number(sessionStorage.getItem("sky_demo_pages") ?? "0") + 1; sessionStorage.setItem("sky_demo_pages", String(n)); if (sessionStorage.getItem("sky_demo_closed")) return; } catch { /* stockage indisponible */ }
    if (n >= AFTER_PAGES) Promise.resolve().then(() => setShow(true));
  }, [path]);
  useEffect(() => {
    const t = setTimeout(() => { try { if (sessionStorage.getItem("sky_demo_closed")) return; } catch { /* stockage indisponible */ } setShow(true); }, AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  const close = () => { setClosed(true); try { sessionStorage.setItem("sky_demo_closed", "1"); } catch { /* stockage indisponible */ } };

  if (!show || closed) return null;
  return (
    <aside aria-label="Créer votre compte" className="fixed inset-x-3 bottom-20 z-40 rounded-2xl border border-accent/30 bg-surface p-4 shadow-lg sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[22rem] lg:left-[17.5rem]">
      <button type="button" onClick={close} aria-label="Fermer" className="absolute right-2 top-2 inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"><X className="size-4" aria-hidden="true" /></button>
      <p className="flex items-center gap-2 pr-8 text-base font-semibold"><Sparkles className="size-5 shrink-0 text-accent" aria-hidden="true" />{fromPage ? "Elle vous plaît ? Conservez-la." : "Cela vous plaît ? Créez-le à votre nom."}</p>
      <p className="mt-1.5 text-sm text-muted">1 mois gratuit, sans carte bancaire. Votre espace est prêt en 2 minutes, et vous arrêtez quand vous voulez.</p>
      <a href={href} className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{label}</a>
    </aside>
  );
}
