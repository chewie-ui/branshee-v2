import { useEffect, useRef } from "react";

const GAP = 8;
const MAX_LIFT = 280;

/** Le bouton flottant monte juste au-dessus des boutons et des champs qu'il cacherait, une fois la page immobile. */
export function useDodge(off: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (off) return;
    let timer: ReturnType<typeof setTimeout>;
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const lifted = Number(el.dataset.lift ?? 0);
      // offset : la place d'origine, sans le décalage (ni l'animation en cours).
      const right = window.innerWidth - parseFloat(getComputedStyle(el).right);
      const bottom = window.innerHeight - parseFloat(getComputedStyle(el).bottom);
      const w = el.offsetWidth, h = el.offsetHeight;
      const under = [...document.querySelectorAll<HTMLElement>("main :is(button, a, input, select, textarea, [role=switch])")]
        .map((x) => x.getBoundingClientRect())
        // Une grande carte cliquable reste facile à toucher à côté du bouton.
        .filter((r) => r.width > 0 && r.height > 0 && r.height <= 120 && r.right > right - w - GAP && r.left < right + GAP && r.top < bottom)
        .sort((a, b) => b.bottom - a.bottom);
      let lift = 0;
      for (const r of under) if (r.top < bottom - lift + GAP && r.bottom > bottom - lift - h - GAP) lift = bottom - r.top + GAP;
      if (lift > MAX_LIFT) lift = 0;
      if (Math.abs(lift - lifted) < 1) return;
      el.dataset.lift = String(lift);
      el.style.translate = lift ? `0 ${-lift}px` : "";
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(place, 160); };
    later();
    window.addEventListener("scroll", later, { passive: true, capture: true });
    window.addEventListener("resize", later);
    const seen = new MutationObserver(later);
    seen.observe(document.body, { childList: true, subtree: true });
    return () => { clearTimeout(timer); window.removeEventListener("scroll", later, true); window.removeEventListener("resize", later); seen.disconnect(); };
  }, [off]);
  return ref;
}
