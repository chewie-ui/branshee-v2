CREATE TABLE IF NOT EXISTS "training_guides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"title" text NOT NULL,
	"category" text,
	"summary" text,
	"yield_qty" double precision,
	"yield_unit" text,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tips" text,
	"video_id" uuid,
	"poster_id" uuid,
	"video_seconds" integer,
	"published" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_guides_business_idx" ON "training_guides" USING btree ("business_id","category");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "training_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"guide_id" uuid REFERENCES "public"."training_guides"("id") ON DELETE set null,
	"kind" text NOT NULL,
	"mime" text,
	"size" integer NOT NULL,
	"received" integer DEFAULT 0 NOT NULL,
	"ready" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_files_business_idx" ON "training_files" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_files_guide_idx" ON "training_files" USING btree ("guide_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "training_reads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guide_id" uuid NOT NULL REFERENCES "public"."training_guides"("id") ON DELETE cascade,
	"member_id" uuid NOT NULL REFERENCES "public"."members"("id") ON DELETE cascade,
	"version" integer NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "training_reads_uq" ON "training_reads" USING btree ("guide_id","member_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_reads_member_idx" ON "training_reads" USING btree ("member_id");--> statement-breakpoint
-- Nouvelle app : elle s'ajoute depuis l'App store, elle n'apparaît pas d'office chez ceux qui sont déjà là.
UPDATE "businesses" SET "onboarding" = jsonb_set("onboarding", '{hiddenApps}', coalesce("onboarding"->'hiddenApps', '[]'::jsonb) || '["formation"]'::jsonb)
WHERE NOT coalesce("onboarding"->'hiddenApps', '[]'::jsonb) ? 'formation';
