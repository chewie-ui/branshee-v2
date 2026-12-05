ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "reverse_charge" text;
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "reverse_rate" integer;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "compta_reminders" (
  "business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
  "due_date" date NOT NULL,
  "kind" text NOT NULL,
  "stage" text NOT NULL,
  "sent_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("business_id","due_date","kind","stage")
);
