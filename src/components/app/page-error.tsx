"use client";

import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";

const KEY = "sky-page-erreur";

/**
 * Page qui plante dans le navigateur. Le plus souvent, l'application vient d'être mise à jour et la page ouverte est
 * l'ancienne : on recharge donc une fois sans rien demander. Si ça recommence, on le dit clairement.
 */
export function PageError({ error }: { error: Error & { digest?: string } }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    console.error(error);
    let last = 0;
    try { last = Number(sessionStorage.getItem(KEY) ?? 0); sessionStorage.setItem(KEY, String(Date.now())); } catch { last = Date.now(); }
    if (Date.now() - last > 30_000) { window.location.reload(); return; }
    const timer = setTimeout(() => setShown(true), 0);
    return () => clearTimeout(timer);
  }, [error]);
  if (!shown) return <div className="min-h-[60dvh]" aria-busy="true" />;
  const en = document.documentElement.lang === "en";
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center px-6 text-center" role="alert">
      <span className="flex size-14 items-center justify-center rounded-full bg-surface-muted text-muted"><TriangleAlert className="size-7" aria-hidden="true" /></span>
      <h1 className="mt-4 text-xl font-semibold">{en ? "This page could not be displayed" : "Cette page n'a pas pu s'afficher"}</h1>
      <p className="mt-2 text-muted">{en ? "Your data is safe. Try again; if the problem continues, contact us." : "Vos données sont intactes. Réessayez ; si le problème persiste, contactez-nous."}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className="h-12 rounded-full bg-accent px-6 font-semibold text-accent-foreground hover:bg-accent-hover">{en ? "Try again" : "Réessayer"}</button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- après un plantage, on repart d'une page neuve */}
        <a href="/" className="flex h-12 items-center rounded-full border border-border-strong bg-surface px-6 font-semibold hover:bg-surface-muted">{en ? "Home" : "Retour à l'accueil"}</a>
      </div>
    </div>
  );
}
