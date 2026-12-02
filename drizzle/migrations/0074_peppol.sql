CREATE TABLE IF NOT EXISTS "peppol_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "direction" text NOT NULL,
  "stripe_id" text,
  "peppyrus_id" text,
  "doc_type" text NOT NULL,
  "doc_number" text,
  "issue_date" date,
  "total_cents" integer,
  "party_name" text,
  "party_peppol_id" text,
  "status" text NOT NULL,
  "reason" text,
  "attempts" integer DEFAULT 0 NOT NULL,
  "test" integer DEFAULT 0 NOT NULL,
  "xml" text,
  "last_attempt_at" timestamp with time zone,
  "sent_at" timestamp with time zone,
  "alerted_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "peppol_documents_stripe_id_unique" ON "peppol_documents" ("stripe_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "peppol_documents_peppyrus_id_unique" ON "peppol_documents" ("peppyrus_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "peppol_documents_status_idx" ON "peppol_documents" ("direction","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "peppol_documents_created_idx" ON "peppol_documents" ("created_at");
