/** Admin : une entreprise utilise-t-elle vraiment Skydev, toutes applications confondues ? Pur, testé. */
export type AppUse = { app: string; count: number; days: number; last: Date };
export type UseLevel = { id: "uses" | "tried" | "stopped" | "none"; label: string; tone: "success" | "accent" | "warning" | "neutral" };

const DAY = 86400_000;
/** « Utilise » : quelque chose de créé dans les 14 derniers jours, sur 2 jours différents au moins. */
export function usageLevel(uses: AppUse[], now = new Date()): UseLevel {
  if (!uses.length) return { id: "none", label: "N'a rien utilisé", tone: "neutral" };
  const last = Math.max(...uses.map((u) => u.last.getTime()));
  const days = Math.max(...uses.map((u) => u.days));
  if (days < 2) return { id: "tried", label: "A essayé", tone: "accent" };
  return now.getTime() - last <= 14 * DAY ? { id: "uses", label: "Utilise Skydev", tone: "success" } : { id: "stopped", label: "A arrêté", tone: "warning" };
}
