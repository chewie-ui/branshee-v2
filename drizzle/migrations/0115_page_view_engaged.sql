-- Vraie personne : a bougé la souris, touché l'écran, défilé ou tapé (NULL : visite d'avant cette mesure).
ALTER TABLE "page_views" ADD COLUMN "engaged" boolean;
