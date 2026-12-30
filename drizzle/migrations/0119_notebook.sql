-- Carnet manuscrit d'une fiche (patient, client) : une ligne par page, traits chiffrés.
CREATE TABLE "notebook_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"customer_id" uuid NOT NULL REFERENCES "customers"("id") ON DELETE cascade,
	"author_member_id" uuid REFERENCES "members"("id") ON DELETE set null,
	"date" date NOT NULL,
	"position" integer NOT NULL,
	"paper" text DEFAULT 'lignes' NOT NULL,
	"ink_enc" text,
	"rev" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX "notebook_pages_customer_idx" ON "notebook_pages" ("customer_id","position");
