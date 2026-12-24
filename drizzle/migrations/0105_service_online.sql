ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "online" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN IF NOT EXISTS "meeting_url" text;
