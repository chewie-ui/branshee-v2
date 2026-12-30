/** Compte de démonstration permanent, prêté à la personne d'Apple qui contrôle l'application. */
export const DEMO_DOMAIN = "demo.skydev.be";
export const REVIEW_EMAIL = `controle-apple@${DEMO_DOMAIN}`;
/** Son mot de passe est partagé : personne ne peut y changer la connexion ni supprimer le compte. */
export const isReviewAccount = (email: string | null | undefined) => (email ?? "").trim().toLowerCase() === REVIEW_EMAIL;
export const REVIEW_LOCKED = "Compte de démonstration partagé : cette action y est bloquée. Créez un compte gratuit pour l'essayer.";

/**
 * Remise à neuf : une fois par jour, vers midi en Belgique (la nuit en Californie, où l'application est contrôlée).
 * Sans salon (première fois, ou création interrompue), tout de suite.
 */
export function reviewRefreshDue(seededAt: Date | null, now: Date, hour: number) {
  if (!seededAt) return true;
  const age = now.getTime() - seededAt.getTime();
  return age > 48 * 3600_000 || (age > 6 * 3600_000 && hour === 12);
}
