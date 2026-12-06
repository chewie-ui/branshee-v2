ALTER TABLE "businesses" ADD COLUMN IF NOT EXISTS "hidden_from_directory" boolean DEFAULT false NOT NULL;
