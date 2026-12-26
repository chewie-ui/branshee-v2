CREATE TABLE IF NOT EXISTS "shift_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"day" date NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"break_minutes" smallint DEFAULT 0 NOT NULL,
	"label" text,
	"note" text,
	"slots" smallint DEFAULT 1 NOT NULL,
	"auto_accept" boolean DEFAULT false NOT NULL,
	"from_shift_id" uuid REFERENCES "shifts"("id") ON DELETE cascade,
	"from_member_id" uuid REFERENCES "members"("id") ON DELETE cascade,
	"closed_at" timestamp with time zone,
	"created_by_id" uuid REFERENCES "users"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shift_offers_business_day_idx" ON "shift_offers" ("business_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "shift_offers_one_per_shift_uq" ON "shift_offers" ("from_shift_id") WHERE "closed_at" is null;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "shift_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL REFERENCES "shift_offers"("id") ON DELETE cascade,
	"member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE cascade,
	"status" text DEFAULT 'pending' NOT NULL,
	"shift_id" uuid REFERENCES "shifts"("id") ON DELETE cascade,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "shift_claims_offer_member_uq" ON "shift_claims" ("offer_id","member_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE cascade,
	"day" date NOT NULL,
	"available" boolean NOT NULL,
	"start_time" time,
	"end_time" time,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "member_availability_member_day_uq" ON "member_availability" ("member_id","day");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_availability_business_day_idx" ON "member_availability" ("business_id","day");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "student_workers" (
	"member_id" uuid PRIMARY KEY NOT NULL REFERENCES "members"("id") ON DELETE cascade,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"year" integer NOT NULL,
	"hours_elsewhere" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
