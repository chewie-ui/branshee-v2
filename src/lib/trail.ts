/**
 * Pages ouvertes depuis l'accueil, dans l'ordre : le bouton « Retour » mène à l'avant-dernière.
 * Revenir sur ses pas raccourcit la liste (on ne tourne pas en rond) et l'accueil la remet à zéro.
 */
export function nextTrail(trail: string[], path: string): string[] {
  // Adresses de passage : « Réglages » renvoie vers sa première rubrique, un refus remplace la page demandée. Y revenir
  // renverrait aussitôt au même endroit : elles ne comptent pas.
  if (PASSING.includes(path) && trail.length) return trail;
  if (path === "/app") return [path];
  if (trail.at(-1) === path) return trail;
  if (trail.at(-2) === path) return trail.slice(0, -1);
  return [...trail, path].slice(-30);
}
const PASSING = ["/app/reglages", "/app/acces-refuse"];
/** Page ouverte directement (lien, rechargement) : l'App store vient de l'accueil, les réglages viennent du Menu. */
export const backFrom = (trail: string[], path: string) => path === "/app/acces-refuse" ? "/app/menu" : trail.at(-2) ?? (path === "/app/apps" ? "/app" : "/app/menu");
