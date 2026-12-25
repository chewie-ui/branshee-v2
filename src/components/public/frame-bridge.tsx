"use client";

import { useEffect } from "react";

/**
 * Page affichée dans une iframe (site du professionnel) : on transmet sa hauteur au parent.
 * Même message que l'ancien Branshee (`branshee-resize`), pour que les codes
 * d'intégration déjà collés sur les sites des professionnels continuent de fonctionner.
 */
export function EmbedResize({ keepInView = false }: { keepInView?: boolean } = {}) {
  useEffect(() => {
    if (window.self === window.top) return;
    // Hauteur du contenu réel (bas du dernier bloc), pas celle du document : la page a une hauteur minimale
    // « plein écran » qui suit celle de l'iframe, que le site parent agrandit à chaque message → l'iframe
    // grandissait sans fin (jusqu'à 6000 px).
    let last = 0;
    const rootEl = () => document.querySelector<HTMLElement>("[data-embed-root]") ?? document.getElementById("bp-root") ?? document.body;
    const post = () => {
      const root = rootEl();
      const pad = parseFloat(getComputedStyle(root).paddingBottom) || 0;
      const bottoms = [...root.children].map((c) => c.getBoundingClientRect().bottom + window.scrollY);
      const h = Math.ceil(Math.max(0, ...bottoms) + pad);
      if (Math.abs(h - last) < 4) return;
      last = h;
      window.parent.postMessage({ type: "branshee-resize", height: h }, "*");
    };
    // Chaque bloc de la page est observé (le corps, lui, garde sa hauteur « plein écran » et ne bougerait pas).
    const ro = new ResizeObserver(post);
    const watch = () => {
      ro.disconnect();
      for (const c of rootEl().children) ro.observe(c);
    };
    const mo = new MutationObserver(() => {
      if (!started) return;
      watch();
      post();
    });
    mo.observe(document.body, { childList: true, subtree: false });
    mo.observe(rootEl(), { childList: true });
    // Page de confirmation ouverte dans le cadre du site du professionnel : le visiteur vient de cliquer « Confirmer » tout en bas
    // d'un long formulaire, et le site parent ne remonte pas automatiquement. Sans rien faire, la confirmation s'affiche
    // en haut du cadre, hors de l'écran : il croit que rien ne s'est passé. On mesure donc la partie du cadre réellement
    // visible (IntersectionObserver voit la fenêtre du site parent, même d'une autre origine) et on décale le contenu
    // pour qu'il commence là, avant d'annoncer la nouvelle hauteur.
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      watch();
      post();
    };
    let io: IntersectionObserver | null = null;
    let giveUp: ReturnType<typeof setTimeout> | null = null;
    if (keepInView && "IntersectionObserver" in window) {
      const root = rootEl();
      io = new IntersectionObserver((entries) => {
        const e = entries[0];
        io?.disconnect();
        const hidden = e?.isIntersecting ? Math.round(e.intersectionRect.top - e.boundingClientRect.top) : 0;
        if (hidden > 24) root.style.paddingTop = `${hidden + 16}px`;
        start();
      });
      io.observe(root);
      giveUp = setTimeout(start, 600); // navigateur qui ne répond pas : on affiche quand même
    } else start();
    // Molette au-dessus du cadre : l'événement est livré à cette page, pas au site parent. Un site qui lisse son
    // défilement (Lenis, Locomotive, GSAP…) ne le voit donc jamais : le navigateur fait défiler la page lui-même,
    // d'un bloc, pendant que le lissage reste à l'ancienne position — la page saccade dès qu'on passe sur le cadre.
    // On renvoie la molette au parent. On ne l'empêche (preventDefault) que s'il a répondu qu'il sait la traiter :
    // les codes d'intégration déjà collés chez les professionnels continuent de se comporter exactement comme avant.
    let parentTakesWheel = false;
    const onParentMsg = (e: MessageEvent) => {
      if (e.data?.type === "branshee-wheel-ready") parentTakesWheel = true;
    };
    window.addEventListener("message", onParentMsg);
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // zoom du navigateur
      if (document.documentElement.scrollHeight > window.innerHeight + 2) return; // cette page défile pour de vrai
      window.parent.postMessage({ type: "branshee-wheel", deltaY: e.deltaY, deltaX: e.deltaX, deltaMode: e.deltaMode }, "*");
      if (parentTakesWheel) e.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    // Échap dans la fenêtre de réservation (mode popup / bulle) : le script du site la ferme.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") window.parent.postMessage({ type: "branshee-close" }, "*");
    };
    document.addEventListener("keydown", onKey);
    return () => {
      io?.disconnect();
      if (giveUp) clearTimeout(giveUp);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("message", onParentMsg);
      window.removeEventListener("wheel", onWheel);
      document.removeEventListener("keydown", onKey);
    };
  }, [keepInView]);
  return null;
}

type Msg = { type: "branshee-theme"; vars: Record<string, string>; font: string | null; texts: { calendarHelp: string; slotHeading: string; timezone: string }; bgImage: string; layout: "classic" | "split" };

const DEFAULT_TEXT: Record<string, string> = { slotHeading: "Choisissez un créneau" };

/**
 * Aperçu en direct depuis l'éditeur d'apparence (même origine uniquement) :
 * applique le thème reçu sans recharger la page.
 */
export function ThemePreview() {
  useEffect(() => {
    let texts: Msg["texts"] | null = null;
    const applyTexts = () => {
      if (!texts) return;
      document.querySelectorAll<HTMLElement>("[data-theme-text]").forEach((el) => {
        const k = el.dataset.themeText as keyof Msg["texts"];
        const v = texts![k] || DEFAULT_TEXT[k] || "";
        if (el.textContent !== v) el.textContent = v;
        el.hidden = !v;
      });
    };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== "branshee-theme") return;
      const m = e.data as Msg;
      const root = document.getElementById("bp-root");
      if (!root) return;
      for (const [k, v] of Object.entries(m.vars)) root.style.setProperty(k, v);
      root.style.backgroundImage = m.bgImage ? `url("${m.bgImage.replace(/"/g, "")}")` : "";
      root.dataset.layout = m.layout;
      let link = document.getElementById("bp-font-preview") as HTMLLinkElement | null;
      if (m.font) {
        if (!link) {
          link = document.createElement("link");
          link.id = "bp-font-preview";
          link.rel = "stylesheet";
          document.head.appendChild(link);
        }
        if (link.href !== m.font) link.href = m.font;
      }
      texts = m.texts;
      applyTexts();
    };
    const mo = new MutationObserver(applyTexts);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("message", onMsg);
    return () => {
      window.removeEventListener("message", onMsg);
      mo.disconnect();
    };
  }, []);
  return null;
}
