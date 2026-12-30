/** Page qui se tourne : la feuille est découpée en bandes qui se courbent l'une après l'autre, autour des anneaux à gauche. */
export type FlipOptions = { back?: boolean; bands?: number; ms?: number; delay?: number; cover?: boolean };

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** `front` : l'image de la feuille. `back` : elle revient au lieu de partir. Résolu quand la feuille est posée. */
export function flip(host: HTMLElement, front: HTMLCanvasElement, { back = false, bands = 14, ms = 720, delay = 0, cover = false }: FlipOptions = {}): Promise<void> {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const W = host.clientWidth, H = host.clientHeight, w = W / bands;
  const sheet = document.createElement("div"), shade = document.createElement("div");
  sheet.setAttribute("aria-hidden", "true");
  sheet.style.cssText = `position:absolute;inset:0;perspective:${Math.round(W * 2.6)}px;perspective-origin:50% 40%;pointer-events:none;z-index:${back ? 6 : 5}`;
  shade.style.cssText = "position:absolute;inset:0;background:linear-gradient(90deg,rgb(21 18 58/.28),transparent 70%);opacity:0;border-radius:inherit";
  sheet.append(shade);
  const parts: HTMLElement[] = [], glows: HTMLElement[] = [];
  let parent: HTMLElement = sheet;
  for (let i = 0; i < bands; i++) {
    const b = document.createElement("div");
    // Un demi-pixel de recouvrement : pas de trait blanc entre deux bandes.
    b.style.cssText = `position:absolute;top:0;left:${i ? w : 0}px;width:${w + 0.6}px;height:${H}px;transform-origin:0 50%;transform-style:preserve-3d;will-change:transform`;
    const face = document.createElement("canvas"), sw = front.width / bands;
    face.width = Math.ceil(sw) + 1; face.height = front.height;
    face.getContext("2d")!.drawImage(front, i * sw, 0, sw + 1, front.height, 0, 0, sw + 1, front.height);
    face.style.cssText = "position:absolute;inset:0;width:100%;height:100%;backface-visibility:hidden;-webkit-backface-visibility:hidden";
    const rear = document.createElement("div");
    rear.style.cssText = `position:absolute;inset:0;background:${cover ? "#231f50" : "#f3efe7"};transform:rotateY(180deg);backface-visibility:hidden;-webkit-backface-visibility:hidden`;
    const glow = document.createElement("div");
    glow.style.cssText = "position:absolute;inset:0;background:#15123a;opacity:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;transform:translateZ(.3px)";
    b.append(face, rear, glow);
    parent.append(b); parts.push(b); glows.push(glow); parent = b;
  }
  const pose = (t: number) => {
    const turn = Math.sin(Math.PI * t), bend = (cover ? 6 : 62) * turn;
    // Le bord libre part le premier, le reste de la feuille suit.
    const base = -180 * t + bend * 0.55;
    parts.forEach((b, i) => { b.style.transform = `rotateY(${(i ? -bend / Math.max(1, bands - 1) : Math.min(0, base)).toFixed(3)}deg)`; glows[i]!.style.opacity = String((0.05 + (0.2 * i) / bands) * turn); });
    shade.style.opacity = String((1 - t) * turn * 1.2);
    // Une fois retournée, la feuille passe derrière le carnet.
    sheet.style.opacity = t > 0.82 ? String(Math.max(0, 1 - (t - 0.82) / 0.18)) : "1";
  };
  pose(back ? 1 : 0);
  host.append(sheet);
  return new Promise((done) => {
    let start = 0;
    const step = (now: number) => {
      start ||= now + delay;
      const t = Math.max(0, Math.min(1, (now - start) / ms));
      pose(back ? 1 - ease(t) : ease(t));
      if (t < 1) requestAnimationFrame(step);
      else { done(); requestAnimationFrame(() => sheet.remove()); }
    };
    requestAnimationFrame(step);
  });
}
