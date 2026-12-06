CREATE TABLE IF NOT EXISTS "external_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
	"date" date NOT NULL,
	"number" text,
	"client_name" text,
	"amount_cents" integer,
	"status" text DEFAULT 'sent' NOT NULL,
	"note" text,
	"proof_ref" text,
	"proof_name" text,
	"proof_type" text,
	"created_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "external_quotes_business_idx" ON "external_quotes" ("business_id","date");
