"use client";

import { useEffect } from "react";

/**
 * Au doigt, un appui long ou un glissement sur un lien ou une image ouvre l'aperçu du téléphone (« pro.skydev.be ») par-dessus la page.
 * On garde la main : seul Skydev répond. À la souris rien ne change, et ce qui se déplace exprès (draggable="true") reste déplaçable.
 * Le reste du blocage est en CSS (globals.css, « Appui long au doigt »).
 */
export function useTouchGuard() {
  useEffect(() => {
    let finger = false;
    const down = (e: PointerEvent) => { finger = e.pointerType !== "mouse"; };
    const native = (e: Event) => {
      const el = e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement;
      if (finger && el?.closest("a, img, button, [role^='menuitem']") && !(e.type === "dragstart" && el.closest('[draggable="true"]'))) e.preventDefault();
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("dragstart", native, true);
    document.addEventListener("contextmenu", native, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("dragstart", native, true);
      document.removeEventListener("contextmenu", native, true);
    };
  }, []);
}
