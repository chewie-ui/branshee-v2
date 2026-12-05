CREATE TABLE IF NOT EXISTS "business_peppol" (
  "business_id" uuid PRIMARY KEY NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
  "api_key_enc" text NOT NULL,
  "participant_id" text NOT NULL,
  "org_name" text,
  "auto_send" boolean DEFAULT true NOT NULL,
  "connected_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "last_error" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sales_peppol" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
  "direction" text NOT NULL,
  "sales_document_id" uuid UNIQUE REFERENCES "sales_documents"("id") ON DELETE SET NULL,
  "peppyrus_id" text UNIQUE,
  "doc_type" text NOT NULL,
  "doc_number" text,
  "issue_date" date,
  "due_date" date,
  "total_cents" integer,
  "party_name" text,
  "party_peppol_id" text,
  "status" text NOT NULL,
  "reason" text,
  "attempts" integer DEFAULT 0 NOT NULL,
  "xml" text,
  "last_attempt_at" timestamp with time zone,
  "sent_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_peppol_business_idx" ON "sales_peppol" ("business_id","direction","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_peppol_status_idx" ON "sales_peppol" ("direction","status");
