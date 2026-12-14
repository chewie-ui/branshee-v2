/**
 * Règles communes à tous les envois de fichiers (images publiques et fichiers privés chiffrés).
 *
 * - Démo publique (skydev.be/demo, sans inscription) : aucun envoi. Les copies de démo sont effacées
 *   après quelques heures mais pas les fichiers sur le disque ; un visiteur anonyme pourrait sinon
 *   remplir le disque ou héberger n'importe quelle image sur skydev.be/media/… pour toujours.
 * - Compte normal : nombre d'envois limité par heure (protège le disque du serveur ; largement
 *   au-dessus d'un usage normal, même pour une galerie de photos).
 */
export const UPLOADS_PER_HOUR = 150;

export const DEMO_UPLOAD_REFUSED = "Pas d'envoi de fichiers dans la démo : créez votre compte gratuit pour ajouter vos images et documents.";
export const UPLOAD_RATE_REFUSED = "Trop de fichiers envoyés en peu de temps. Réessayez dans un moment.";

/** Message de refus, ou null si l'envoi est permis. `withinRate` = résultat du limiteur pour cet utilisateur. */
export function uploadRefusal(user: { isDemo?: boolean | null } | null, withinRate: () => boolean): string | null {
  if (!user) return null; // hors session (tâche planifiée, script) : rien à limiter ici
  if (user.isDemo) return DEMO_UPLOAD_REFUSED;
  return withinRate() ? null : UPLOAD_RATE_REFUSED;
}
