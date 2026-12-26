/**
 * Rétractation en ligne d'une commande (art. VI.61/2 du Code de droit économique, depuis le 14 août 2026) : le bouton reste
 * disponible pendant tout le délai, soit 14 jours après la réception. Tant que la commande n'est pas remise, il est toujours là ;
 * ensuite 15 jours après la remise, pour ne jamais fermer trop tôt.
 */
export function withdrawalOpen(o: { status: string; updatedAt: Date; withdrawnAt: Date | null }, now = new Date()) {
  if (o.withdrawnAt || o.status === "cancelled" || o.status === "pending_payment") return false;
  return o.status !== "done" || now.getTime() - o.updatedAt.getTime() < 15 * 86_400_000;
}
