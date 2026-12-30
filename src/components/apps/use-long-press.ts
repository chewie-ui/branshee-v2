"use client";

import { useEffect, useRef } from "react";

const DELAY = 450, SLOP = 10;

/**
 * Appui long au doigt (ou au stylet) sur un élément de liste. Un glissement annule : on peut toujours faire défiler.
 * Le clic qui suit un appui long est ignoré, pour ne pas ouvrir le lien en relâchant.
 */
export function useLongPress(onLongPress: (id: string) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const from = useRef({ x: 0, y: 0 });
  const touch = useRef(false);
  const fired = useRef(false);
  const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  // Doigt encore posé après l'appui long : la page ne défile plus derrière la fenêtre qui vient de s'ouvrir.
  useEffect(() => {
    const hold = (e: TouchEvent) => { if (fired.current && e.cancelable) e.preventDefault(); };
    const free = () => { setTimeout(() => { fired.current = false; }, 350); };
    document.addEventListener("touchmove", hold, { passive: false });
    document.addEventListener("touchend", free);
    document.addEventListener("touchcancel", free);
    return () => { cancel(); document.removeEventListener("touchmove", hold); document.removeEventListener("touchend", free); document.removeEventListener("touchcancel", free); };
  }, []);
  return (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      cancel();
      fired.current = false;
      touch.current = e.pointerType !== "mouse";
      if (!touch.current || !e.isPrimary) return;
      from.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => { timer.current = null; fired.current = true; window.getSelection()?.removeAllRanges(); navigator.vibrate?.(10); onLongPress(id); }, DELAY);
    },
    onPointerMove: (e: React.PointerEvent) => { if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > SLOP) cancel(); },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    // Le menu du navigateur (« Ouvrir dans un onglet ») ne passe pas par-dessus ; à la souris, le clic droit reste normal.
    onContextMenu: (e: React.MouseEvent) => { if (touch.current) e.preventDefault(); },
    onClickCapture: (e: React.MouseEvent) => { if (fired.current && e.detail > 0) { fired.current = false; e.preventDefault(); e.stopPropagation(); } },
  });
}
