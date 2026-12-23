/**
 * Pages ouvertes depuis l'accueil, dans l'ordre : le bouton « Retour » mène à l'avant-dernière.
 * Revenir sur ses pas raccourcit la liste (on ne tourne pas en rond) et l'accueil la remet à zéro.
 */
export function nextTrail(trail: string[], path: string): string[] {
  if (path === "/app") return [path];
  if (trail.at(-1) === path) return trail;
  if (trail.at(-2) === path) return trail.slice(0, -1);
  return [...trail, path].slice(-30);
}
/** Page ouverte directement (lien, rechargement) : l'App store vient de l'accueil, les réglages viennent du Menu. */
export const backFrom = (trail: string[], path: string) => trail.at(-2) ?? (path === "/app/apps" ? "/app" : "/app/menu");
