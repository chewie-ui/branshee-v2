CREATE TABLE IF NOT EXISTS "routines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"title" text NOT NULL,
	"note" text,
	"moment" text DEFAULT 'day' NOT NULL,
	"repeat" text DEFAULT 'daily' NOT NULL,
	"weekdays" integer[] DEFAULT '{}'::int[] NOT NULL,
	"every_days" integer,
	"starts_on" date NOT NULL,
	"guide_id" uuid REFERENCES "public"."training_guides"("id") ON DELETE set null,
	"created_by_member_id" uuid REFERENCES "public"."members"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "routines_business_idx" ON "routines" USING btree ("business_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "routine_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routine_id" uuid NOT NULL REFERENCES "public"."routines"("id") ON DELETE cascade,
	"day" date NOT NULL,
	"member_id" uuid REFERENCES "public"."members"("id") ON DELETE set null,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "routine_checks_uq" ON "routine_checks" USING btree ("routine_id","day");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "board_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"body" text NOT NULL,
	"author" text NOT NULL,
	"until" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "board_notes_business_idx" ON "board_notes" USING btree ("business_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "board_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"token" text UNIQUE,
	"guides" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
