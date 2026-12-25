ALTER TABLE "google_calendar_connections" ADD COLUMN IF NOT EXISTS "connected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "google_calendar_connections" ADD COLUMN IF NOT EXISTS "error_at" timestamp with time zone;
