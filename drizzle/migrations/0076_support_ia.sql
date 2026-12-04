ALTER TABLE "support_messages" ADD COLUMN IF NOT EXISTS "by_ai" boolean DEFAULT false NOT NULL;
