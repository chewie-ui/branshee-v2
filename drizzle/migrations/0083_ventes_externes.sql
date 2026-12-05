CREATE TABLE IF NOT EXISTS "external_sales" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
  "date" date NOT NULL,
  "client_name" text,
  "client_vat" text,
  "number" text,
  "vat_lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "amount_cents" integer NOT NULL,
  "vat_cents" integer DEFAULT 0 NOT NULL,
  "issues" jsonb,
  "status" text DEFAULT 'to_check' NOT NULL,
  "source" text NOT NULL,
  "stripe_id" text UNIQUE,
  "proof_ref" text,
  "proof_name" text,
  "proof_type" text,
  "auto_validated" boolean DEFAULT false NOT NULL,
  "validated_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "validated_at" timestamp with time zone,
  "created_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "external_sales_business_idx" ON "external_sales" ("business_id","status","date");
