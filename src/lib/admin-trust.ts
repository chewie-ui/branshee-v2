/** Un code d'application ouvre l'administration pour 12 heures ; 30 jours sur un appareil de confiance. */
export const OK_HOURS = 12;
export const TRUST_DAYS = 30;
export const trustEnd = (now = new Date()) => new Date(now.getTime() + TRUST_DAYS * 86400_000);
export function adminCodeValid(s: { okAt: Date | null; trustedUntil: Date | null } | undefined, now = Date.now()) {
  if (!s?.okAt) return false;
  return now - s.okAt.getTime() <= OK_HOURS * 3600_000 || (!!s.trustedUntil && s.trustedUntil.getTime() > now);
}
