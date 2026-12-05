ALTER TABLE "assistant_usage" ADD COLUMN IF NOT EXISTS "cost_micro" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
INSERT INTO "modules" ("key", "name", "description", "price_cents", "position")
VALUES ('assistant_ia', 'Collaborateur IA', 'Un membre de l''équipe en plus, qui est une IA : questions, notes dictées, tâches dans Skydev avec votre validation.', 1500, 2)
ON CONFLICT ("key") DO NOTHING;
