CREATE TABLE IF NOT EXISTS "care_ai_settings" (
  "business_id" uuid PRIMARY KEY NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
  "enabled_at" timestamp with time zone,
  "enabled_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
