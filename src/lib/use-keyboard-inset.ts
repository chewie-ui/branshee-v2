"use client";

import { useEffect } from "react";

const typing = () => {
  const e = document.activeElement;
  return e instanceof HTMLTextAreaElement || (e instanceof HTMLInputElement && !["checkbox", "radio", "file", "button"].includes(e.type)) || (e instanceof HTMLElement && e.isContentEditable);
};

/**
 * Clavier du téléphone : il passe par-dessus la page sans la réduire. Pour un écran fixé aux bords (Messagerie), on donne
 * au CSS la place qu'il prend (`--keyboard`) et le décalage de l'écran visible (`--vv-top`), pour que tout reste au-dessus.
 */
export function useKeyboardInset() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    // Vraie hauteur de l'écran : l'application installée sur iPhone en annonce une trop grande, on la mesure donc.
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;inset:0;visibility:hidden;pointer-events:none";
    document.body.append(probe);
    let width = vv.width, tallest = vv.height;
    const update = () => {
      // Écran tourné : on repart de zéro. Zoom à deux doigts : ce n'est pas le clavier.
      if (Math.abs(vv.width * vv.scale - width) > 1) { width = vv.width * vv.scale; tallest = 0; }
      if (vv.scale > 1.01) return;
      tallest = Math.max(tallest, vv.height);
      const top = Math.max(0, vv.offsetTop);
      const space = Math.round(Math.max(probe.clientHeight - top - vv.height, tallest - top - vv.height));
      const open = typing() && tallest - vv.height > 40;
      root.toggleAttribute("data-keyboard", open);
      root.style.setProperty("--keyboard", `${open ? Math.max(0, space) : 0}px`);
      root.style.setProperty("--vv-top", `${open ? Math.round(top) : 0}px`);
    };
    const later = () => window.setTimeout(update, 60);
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    document.addEventListener("focusin", later);
    document.addEventListener("focusout", later);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.removeEventListener("focusin", later);
      document.removeEventListener("focusout", later);
      probe.remove();
      root.removeAttribute("data-keyboard");
      root.style.removeProperty("--keyboard");
      root.style.removeProperty("--vv-top");
    };
  }, []);
}
