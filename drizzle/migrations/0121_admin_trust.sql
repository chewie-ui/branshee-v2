-- « Faire confiance à cet appareil » (administration) : fin de confiance, propre à la session de cet appareil.
ALTER TABLE "sessions" ADD COLUMN "admin_trusted_until" timestamp with time zone;
