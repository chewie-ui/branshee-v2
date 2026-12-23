/**
 * Deux présentations de Skydev, le temps du passage : « v1 » (l'ancienne) et « v2 » (la nouvelle), sur les mêmes données.
 * Chacune est un serveur à part ; Nginx choisit d'après le cookie `sky_ui`, posé ici. Fichier identique dans les deux.
 */
export type UiVersion = "v1" | "v2";
export const UI_COOKIE = "sky_ui";
/** Fin du choix : dès ce jour, tout le monde est sur la nouvelle version. */
export const V1_END = "2027-02-01T00:00:00+01:00";

export type UiChoice = { v?: UiVersion; /** A répondu au message de l'ancienne version. */ asked?: string; /** A fermé le mot d'accueil de la nouvelle. */ seen?: string };

export function readChoice(nudges: unknown): UiChoice {
  const ui = nudges && typeof nudges === "object" ? (nudges as { ui?: unknown }).ui : null;
  if (!ui || typeof ui !== "object") return {};
  const r = ui as Record<string, unknown>;
  return { v: r.v === "v1" || r.v === "v2" ? r.v : undefined, asked: typeof r.asked === "string" ? r.asked : undefined, seen: typeof r.seen === "string" ? r.seen : undefined };
}

/**
 * Version que cette personne doit voir. `launch` = mise en ligne de la nouvelle (vide : pas de choix en cours → null).
 * Un compte créé après le lancement n'a jamais connu l'ancienne : il est directement sur la nouvelle.
 */
export function wantedVersion(p: { createdAt: Date; choice: UiChoice; launch: string | undefined; now: Date }): UiVersion | null {
  const launch = p.launch ? new Date(p.launch) : null;
  if (!launch || Number.isNaN(launch.getTime())) return null;
  if (p.now >= new Date(V1_END) || p.createdAt >= launch) return "v2";
  return p.choice.v ?? "v1";
}
/** Peut-elle encore changer d'avis ? */
export const canChoose = (p: { createdAt: Date; launch: string | undefined; now: Date }) => !!p.launch && p.now < new Date(V1_END) && p.createdAt < new Date(p.launch);
