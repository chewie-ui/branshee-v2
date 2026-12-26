ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "options" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "order_kiosks" (
	"business_id" uuid PRIMARY KEY NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"token" text UNIQUE,
	"ask_place" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
