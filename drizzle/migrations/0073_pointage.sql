CREATE TABLE IF NOT EXISTS "clock_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
  "member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE cascade,
  "day" date NOT NULL,
  "clock_in" timestamp with time zone NOT NULL,
  "clock_out" timestamp with time zone,
  "breaks" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "note" text,
  "source" text DEFAULT 'clock' NOT NULL,
  "edited_by_id" uuid REFERENCES "users"("id") ON DELETE set null,
  "edited_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "clock_entries_business_day_idx" ON "clock_entries" ("business_id","day");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "clock_entries_member_day_idx" ON "clock_entries" ("member_id","day");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "clock_entries_one_open_uq" ON "clock_entries" ("member_id") WHERE "clock_out" is null;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "timeclock_settings" (
  "business_id" uuid PRIMARY KEY NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
  "payroll_from_clock" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
