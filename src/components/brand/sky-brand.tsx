import { ICONS, ICON_ALIAS, INK, LETTERS, SUN, starPath } from "@/lib/identity";
import type { Stop } from "@/lib/day";
import { cn } from "@/lib/cn";

/** Icône d'une application, tuile pastel comprise. Sa taille vient de `className` (size-…). */
export function SkyIcon({ id, small = false, className }: { id: string; small?: boolean; className?: string }) {
  const key = ICON_ALIAS[id] ?? id;
  const [bg, shapes] = ICONS[key] ?? ICONS["sur-mesure"]!;
  return (
    <span aria-hidden="true" className={cn("inline-flex shrink-0 items-center justify-center", className)} style={{ backgroundColor: bg }}>
      <svg viewBox="0 0 48 48" className="size-[64%]" stroke={INK} strokeLinecap="round" strokeLinejoin="round">
        {shapes.map(([d, fill, thin], i) => <path key={i} d={d} fill={fill === "sun" ? SUN : fill === "white" ? "#FFFFFF" : "none"} strokeWidth={thin ? 2.6 : small ? 4 : 3.6} />)}
        {key === "messagerie" ? [13, 19, 25].map((x) => <circle key={x} cx={x} cy={26} r={1.9} fill={INK} stroke="none" />) : null}
      </svg>
    </span>
  );
}

/** Le nom « skydev », dessiné à la main : couleur du texte, étoile violette le jour et jaune la nuit (--star). */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 445 146" className={cn("w-auto shrink-0", className)} role="img" aria-label="skydev" strokeLinecap="round" strokeLinejoin="round">
      {LETTERS.map(([d, x]) => <path key={x} transform={`translate(${x} 48)`} d={d} fill="none" stroke="currentColor" strokeWidth={19} />)}
      <path d={starPath(427, 17, 14)} style={{ fill: "var(--star, #4F46E5)", stroke: "var(--star, #4F46E5)" }} strokeWidth={5} />
    </svg>
  );
}

const W = 360, LOW = 72, HIGH = 30, R = 16, QUARTER = (Math.PI * R) / 2;
const n = (v: number) => v.toFixed(1);
/**
 * La ligne de la journée : un point par étape, l'étoile à « maintenant » (même dessin que l'application).
 * Couleurs : --line (trait), --line-soft (reste du trait), --line-bg (fond), --line-star (contour de l'étoile).
 */
export function DayLine({ stops, at, label, className }: { stops: Stop[]; at: number; label: string; className?: string }) {
  const x0 = 18, x1 = W - 20, count = stops.length, half = Math.max(1, Math.ceil(count / 2)), slot = (x1 - x0) / Math.max(count, 1);
  const px = (i: number) => x0 + slot * (i + 0.5);
  // La montée passe entre deux points, jamais dessus.
  const mid = count > 1 ? x0 + slot * half : (x0 + x1) / 2 + (count ? slot * 0.22 : 0);
  const a = mid - R - x0, climb = LOW - HIGH - 2 * R, up = a + 2 * QUARTER + climb, total = up + (x1 - mid - R);
  const lengthAt = (x: number) => (x <= mid - R ? x - x0 : x >= mid + R ? up + (x - mid - R) : a + ((x - mid + R) / (2 * R)) * (up - a));
  const pointAt = (s: number): [number, number] => {
    if (s <= a) return [x0 + s, LOW];
    if (s >= up) return [mid + R + s - up, HIGH];
    const t = s - a;
    if (t < QUARTER) { const k = t / R; return [mid - R + R * Math.sin(k), LOW - R + R * Math.cos(k)]; }
    if (t < QUARTER + climb) return [mid, LOW - R - (t - QUARTER)];
    const k = (t - QUARTER - climb) / R;
    return [mid + R - R * Math.cos(k), HIGH + R - R * Math.sin(k)];
  };
  const d = `M${n(x0)} ${LOW}H${n(mid - R)}A${R} ${R} 0 0 0 ${n(mid)} ${LOW - R}V${HIGH + R}A${R} ${R} 0 0 1 ${n(mid + R)} ${HIGH}H${n(x1)}`;
  const place = !count ? x0 + (x1 - x0) * Math.min(Math.max(at, 0), 1) : at < 0 ? x0 : at >= count - 0.5 ? x1 : null;
  const from = Math.floor(at), s = place !== null ? lengthAt(place) : lengthAt(px(from)) + (at - from) * (lengthAt(px(from + 1)) - lengthAt(px(from)));
  const [sx, sy] = pointAt(s);
  return (
    <svg viewBox={`0 10 ${W} 96`} className={cn("block h-auto w-full", className)} role="img" aria-label={label} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} fill="none" stroke="var(--line-soft)" strokeWidth={5} />
      {s > 1 ? <path d={d} fill="none" stroke="var(--line)" strokeWidth={5} strokeDasharray={`${n(s)} ${n(total + 50)}`} /> : null}
      {stops.map((p, i) => {
        const y = px(i) < mid ? LOW : HIGH;
        return (
          <g key={p.label}>
            <circle cx={n(px(i))} cy={y} r={8} fill={p.past ? "var(--line)" : "var(--line-bg)"} stroke="var(--line)" strokeWidth={3} />
            <text x={n(px(i))} y={y + 28} textAnchor="middle" fontSize={12} fontWeight={800} fill="var(--line)">{p.label}</text>
          </g>
        );
      })}
      <path d={starPath(sx, sy, 16)} fill={SUN} stroke="var(--line-star)" strokeWidth={2.5} />
    </svg>
  );
}
