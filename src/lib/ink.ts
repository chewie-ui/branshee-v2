import { z } from "@/lib/zod";

/** Encre du carnet : des traits (jamais une image), dans une page de 1000 × 1333. Partagé par l'écran, les vignettes et le PDF. */
export const PAGE_W = 1000, PAGE_H = 1333, LINE = 46, TOP = 118;
/** Les coordonnées sont gardées au dixième, la pression de 0 à 100 : [x, y, pression, x, y, pression…]. */
export type Stroke = { t: "p" | "h"; c: number; w: number; p: number[] };
export const INKS = ["#15123A", "#2F5BEA", "#D23B3B", "#1E8E5A"] as const;
export const HIGHLIGHTS = ["#FFE066", "#A8EFC0", "#FFC2D6", "#BFD9FF"] as const;
export const PAPERS = ["lignes", "carreaux", "blanc"] as const;
export type Paper = (typeof PAPERS)[number];
export const asPaper = (v: string): Paper => (PAPERS.includes(v as Paper) ? (v as Paper) : "lignes");
export const MAX_PAGES = 600;

export const strokesSchema = z.array(z.object({
  t: z.enum(["p", "h"]), c: z.number().int().min(0).max(3), w: z.number().min(1).max(60),
  p: z.array(z.number().int().min(-2000).max(20000)).min(3).max(18000).refine((p) => p.length % 3 === 0),
}).strict()).max(6000);

type Seg = { ax: number; ay: number; cx: number; cy: number; bx: number; by: number; w: number };
/** Épaisseur selon la pression du stylet. Une souris ou un doigt compte pour 50. */
const width = (s: Stroke, pr: number) => (s.t === "h" ? s.w : s.w * (0.45 + (pr / 100) * 1.1));
/** Morceau n° i du trait : une courbe entre deux milieux, pour une écriture ronde. */
export function segment(s: Stroke, i: number): Seg {
  const at = (k: number) => { const j = Math.max(0, Math.min(k, s.p.length / 3 - 1)) * 3; return [s.p[j]! / 10, s.p[j + 1]! / 10, s.p[j + 2]!] as const; };
  const [x0, y0] = at(i - 1), [x1, y1, p1] = at(i), [x2, y2] = at(i + 1);
  return { ax: i ? (x0 + x1) / 2 : x1, ay: i ? (y0 + y1) / 2 : y1, cx: x1, cy: y1, bx: (x1 + x2) / 2, by: (y1 + y2) / 2, w: width(s, p1) };
}
export const pointsOf = (s: Stroke) => s.p.length / 3;

/** Dessine un trait (ou seulement ses morceaux à partir de `from`) dans un contexte déjà mis à l'échelle de la page. */
export function drawStroke(g: CanvasRenderingContext2D, s: Stroke, from = 0, to = pointsOf(s)) {
  g.lineCap = "round"; g.lineJoin = "round";
  if (s.t === "h") {
    g.save(); g.globalCompositeOperation = "multiply"; g.strokeStyle = HIGHLIGHTS[s.c] ?? HIGHLIGHTS[0]; g.lineWidth = s.w; g.beginPath();
    for (let i = 0; i < pointsOf(s); i++) { const k = segment(s, i); if (!i) g.moveTo(k.ax, k.ay); g.quadraticCurveTo(k.cx, k.cy, k.bx, k.by); }
    g.stroke(); g.restore();
    return;
  }
  g.strokeStyle = INKS[s.c] ?? INKS[0];
  for (let i = from; i < to; i++) { const k = segment(s, i); g.lineWidth = k.w; g.beginPath(); g.moveTo(k.ax, k.ay); g.quadraticCurveTo(k.cx, k.cy, k.bx + 0.01, k.by); g.stroke(); }
}

const n = (v: number) => v.toFixed(1);
/** Le même trait en tracés SVG (PDF) : les morceaux voisins de même épaisseur sont réunis. */
export function strokePaths(s: Stroke): { d: string; w: number; color: string; opacity: number }[] {
  const color = (s.t === "h" ? HIGHLIGHTS[s.c] : INKS[s.c]) ?? INKS[0], opacity = s.t === "h" ? 0.6 : 1, out: { d: string; w: number; color: string; opacity: number }[] = [];
  for (let i = 0; i < pointsOf(s); i++) {
    const k = segment(s, i), w = Math.max(0.5, Math.round(k.w * 2) / 2), last = out.at(-1);
    const curve = `Q${n(k.cx)} ${n(k.cy)} ${n(k.bx + 0.1)} ${n(k.by)}`;
    if (last && last.w === w) last.d += curve; else out.push({ d: `M${n(k.ax)} ${n(k.ay)}${curve}`, w, color, opacity });
  }
  return out;
}

/** La gomme touche-t-elle ce trait ? Coordonnées de la page. */
export function hits(s: Stroke, x: number, y: number, r: number) {
  const reach = r + s.w / 2;
  for (let i = 0; i < s.p.length; i += 3) {
    const ax = s.p[i]! / 10, ay = s.p[i + 1]! / 10, bx = (s.p[i + 3] ?? s.p[i]!) / 10, by = (s.p[i + 4] ?? s.p[i + 1]!) / 10;
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= reach) return true;
  }
  return false;
}

/** Lignes ou carreaux d'une page, en segments [x1, y1, x2, y2]. */
export function paperLines(paper: Paper): [number, number, number, number][] {
  if (paper === "blanc") return [];
  const out: [number, number, number, number][] = [];
  for (let y = TOP; y < PAGE_H - 30; y += LINE) out.push([0, y, PAGE_W, y]);
  if (paper === "carreaux") { for (let y = TOP - LINE; y > 0; y -= LINE) out.push([0, y, PAGE_W, y]); for (let x = LINE; x < PAGE_W; x += LINE) out.push([x, 0, x, PAGE_H]); }
  return out;
}
