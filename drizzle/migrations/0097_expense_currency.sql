ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "currency" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "original_amount_cents" integer;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "original_vat_cents" integer;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "fx_rate" numeric(18, 8);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN IF NOT EXISTS "fx_rate_date" date;
