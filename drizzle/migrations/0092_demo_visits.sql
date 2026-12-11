CREATE TABLE IF NOT EXISTS "demo_visits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "source" text DEFAULT 'site' NOT NULL,
  "device" text DEFAULT 'ordinateur' NOT NULL,
  "page_views" integer DEFAULT 0 NOT NULL,
  "cta_clicks" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp with time zone,
  "signed_up_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "demo_visits_user_idx" ON "demo_visits" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "demo_visits_created_idx" ON "demo_visits" USING btree ("created_at");
