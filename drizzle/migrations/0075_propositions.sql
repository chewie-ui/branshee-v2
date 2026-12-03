CREATE TABLE IF NOT EXISTS "prospect_pages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "business_name" text NOT NULL,
  "kind" text NOT NULL,
  "sector" text,
  "city" text,
  "contact_name" text,
  "accent" text DEFAULT '#2563eb' NOT NULL,
  "photo_url" text,
  "message" text,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "features" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "views" integer DEFAULT 0 NOT NULL,
  "first_view_at" timestamp with time zone,
  "last_view_at" timestamp with time zone,
  "cta_clicks" integer DEFAULT 0 NOT NULL,
  "first_cta_at" timestamp with time zone,
  "archived_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "prospect_pages_slug_unique" ON "prospect_pages" ("slug");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "prospect_pages_created_idx" ON "prospect_pages" ("created_at");
