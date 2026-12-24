CREATE TABLE IF NOT EXISTS "exercise_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"customer_id" uuid NOT NULL REFERENCES "public"."customers"("id") ON DELETE cascade,
	"token" text NOT NULL UNIQUE,
	"status" text DEFAULT 'active' NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"stage" integer DEFAULT 0 NOT NULL,
	"content_enc" text NOT NULL,
	"created_by_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exercise_plans_customer_idx" ON "exercise_plans" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exercise_plans_business_idx" ON "exercise_plans" USING btree ("business_id","status");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exercise_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL REFERENCES "public"."exercise_plans"("id") ON DELETE cascade,
	"day" date NOT NULL,
	"content_enc" text NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "exercise_days_uq" ON "exercise_days" USING btree ("plan_id","day");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "exercise_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "exercise_templates_business_idx" ON "exercise_templates" USING btree ("business_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "call_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL REFERENCES "public"."members"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "call_goals_member_idx" ON "call_goals" USING btree ("member_id","position");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "call_goal_settings" (
	"member_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."members"("id") ON DELETE cascade,
	"net_cents" integer DEFAULT 1500 NOT NULL,
	"calls_per_client" integer DEFAULT 30 NOT NULL,
	"extra_calls" integer DEFAULT 0 NOT NULL,
	"client_calls" integer[] DEFAULT '{}'::int[] NOT NULL,
	"since" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
