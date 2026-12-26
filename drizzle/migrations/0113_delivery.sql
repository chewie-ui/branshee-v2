CREATE TABLE IF NOT EXISTS "delivery_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"enabled" boolean DEFAULT false NOT NULL,
	"paused_at" timestamp with time zone,
	"delivery" boolean DEFAULT true NOT NULL,
	"pickup" boolean DEFAULT true NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"zones" jsonb DEFAULT '[{"km":5,"feeCents":250,"minCents":1500}]'::jsonb NOT NULL,
	"free_from_cents" integer,
	"lead_min" integer DEFAULT 45 NOT NULL,
	"pickup_lead_min" integer DEFAULT 20 NOT NULL,
	"hours" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pay_cash" boolean DEFAULT true NOT NULL,
	"pay_card" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deliveries" (
	"order_id" uuid PRIMARY KEY NOT NULL REFERENCES "table_orders"("id") ON DELETE cascade,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"mode" text NOT NULL,
	"phone" text NOT NULL,
	"email" text NOT NULL,
	"street" text,
	"postal_code" text,
	"city" text,
	"detail" text,
	"lat" double precision,
	"lng" double precision,
	"distance_m" integer,
	"fee_cents" integer DEFAULT 0 NOT NULL,
	"pay" text NOT NULL,
	"wanted_at" timestamp with time zone,
	"eta_at" timestamp with time zone,
	"driver_id" uuid REFERENCES "members"("id") ON DELETE set null,
	"out_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"locale" text DEFAULT 'fr' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deliveries_business_idx" ON "deliveries" USING btree ("business_id","created_at");--> statement-breakpoint
-- Les nouvelles applications attendent dans l'App store : aucun accueil existant ne change.
UPDATE "businesses" SET "onboarding" = jsonb_set("onboarding", '{hiddenApps}', coalesce("onboarding"->'hiddenApps', '[]'::jsonb) || '["livraison"]'::jsonb)
WHERE NOT coalesce("onboarding"->'hiddenApps', '[]'::jsonb) ? 'livraison';--> statement-breakpoint
-- La borne reste sur l'accueil de ceux qui l'ont déjà activée.
UPDATE "businesses" b SET "onboarding" = jsonb_set("onboarding", '{hiddenApps}', coalesce("onboarding"->'hiddenApps', '[]'::jsonb) || '["borne"]'::jsonb)
WHERE NOT coalesce("onboarding"->'hiddenApps', '[]'::jsonb) ? 'borne'
AND NOT EXISTS (SELECT 1 FROM "order_kiosks" k WHERE k."business_id" = b."id" AND k."token" IS NOT NULL);
