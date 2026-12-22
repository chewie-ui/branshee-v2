CREATE TABLE IF NOT EXISTS "bank_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"user_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
	"state" text UNIQUE,
	"session_enc" text,
	"bank_name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"valid_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"connection_id" uuid REFERENCES "public"."bank_connections"("id") ON DELETE set null,
	"name" text NOT NULL,
	"last4" text,
	"iban_hash" text,
	"uid_enc" text,
	"ident_hash" text,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"balance_cents" bigint,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bank_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "public"."businesses"("id") ON DELETE cascade,
	"account_id" uuid NOT NULL REFERENCES "public"."bank_accounts"("id") ON DELETE cascade,
	"ext_key" text NOT NULL,
	"day" date NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"party_enc" text,
	"note_enc" text,
	"party_hash" text,
	"party_iban_hash" text,
	"status" text DEFAULT 'todo' NOT NULL,
	"kind" text,
	"category" text,
	"suggestion" jsonb,
	"ai_at" timestamp with time zone,
	"expense_id" uuid REFERENCES "public"."expenses"("id") ON DELETE set null,
	"made_expense" boolean DEFAULT false NOT NULL,
	"document_id" uuid REFERENCES "public"."sales_documents"("id") ON DELETE set null,
	"decided_by_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_connections_business_idx" ON "bank_connections" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_accounts_business_idx" ON "bank_accounts" USING btree ("business_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_transactions_ext_uq" ON "bank_transactions" USING btree ("account_id","ext_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_list_idx" ON "bank_transactions" USING btree ("business_id","status","day");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_party_idx" ON "bank_transactions" USING btree ("business_id","party_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_expense_idx" ON "bank_transactions" USING btree ("expense_id");
