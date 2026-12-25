"use client";

import { useEffect } from "react";

/**
 * Sortie animée des fenêtres. React les retire d'un coup : on remet donc une copie inerte à la même place, le temps
 * qu'elle glisse et s'efface (globals.css, `data-leaving`). L'entrée, elle, est en CSS pur.
 */
export function DialogMotion() {
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const leave = (el: HTMLElement, parent: Node, next: Node | null) => {
      if (el.querySelector("video, audio, canvas, iframe")) return;
      const copy = el.cloneNode(true) as HTMLElement;
      const from = [el, ...el.querySelectorAll<HTMLElement>("*")], to = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
      to.forEach((c, i) => {
        const o = from[i]!;
        if (o instanceof HTMLInputElement && (o.type === "file" || o.type === "password")) (c as HTMLInputElement).value = "";
        else if (o instanceof HTMLInputElement) { (c as HTMLInputElement).value = o.value; (c as HTMLInputElement).checked = o.checked; c.removeAttribute("name"); }
        else if (o instanceof HTMLTextAreaElement || o instanceof HTMLSelectElement) { (c as HTMLTextAreaElement).value = o.value; c.removeAttribute("name"); }
        c.removeAttribute("id");
      });
      copy.dataset.leaving = "";
      for (const a of ["role", "aria-modal", "aria-label", "aria-labelledby", "data-message-menu"]) copy.removeAttribute(a);
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      // Fenêtre fermée par un changement de page : son parent n'existe plus.
      if (parent.isConnected) parent.insertBefore(copy, next?.parentNode === parent ? next : null);
      else document.body.append(copy);
      setTimeout(() => copy.remove(), 230);
    };
    const seen = new MutationObserver((list) => {
      if (still.matches) return;
      for (const r of list)
        for (const n of r.removedNodes) {
          if (!(n instanceof HTMLElement) || n.isConnected || "leaving" in n.dataset) continue;
          const el = n.matches("[role=dialog][aria-modal].fixed") ? n : n.querySelector<HTMLElement>("[role=dialog][aria-modal].fixed");
          if (el) leave(el, el === n ? r.target : document.body, r.nextSibling);
        }
    });
    seen.observe(document.body, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, []);
  return null;
}
