ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "price_free" boolean DEFAULT false NOT NULL;
