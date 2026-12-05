ALTER TABLE "prospect_pages" ADD COLUMN IF NOT EXISTS "demo_opens" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "prospect_pages" ADD COLUMN IF NOT EXISTS "first_demo_at" timestamp with time zone;
