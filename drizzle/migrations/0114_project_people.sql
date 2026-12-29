ALTER TABLE "projects" ADD COLUMN "visibility" text DEFAULT 'team' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "created_by_member_id" uuid REFERENCES "members"("id") ON DELETE set null;--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE cascade,
	"member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE cascade,
	PRIMARY KEY ("project_id", "member_id")
);--> statement-breakpoint
CREATE INDEX "project_members_member_idx" ON "project_members" ("member_id");--> statement-breakpoint
ALTER TABLE "project_tasks" ADD COLUMN "priority" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD COLUMN "due_time" text;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD COLUMN "recurrence" text;--> statement-breakpoint
ALTER TABLE "project_tasks" ADD COLUMN "created_by_member_id" uuid REFERENCES "members"("id") ON DELETE set null;--> statement-breakpoint
-- Projets et tâches d'avant : créés par le responsable de l'entreprise.
UPDATE "projects" p SET "created_by_member_id" = (SELECT m."id" FROM "members" m WHERE m."business_id" = p."business_id" AND m."is_owner" ORDER BY m."created_at" LIMIT 1);--> statement-breakpoint
UPDATE "project_tasks" t SET "created_by_member_id" = (SELECT m."id" FROM "members" m WHERE m."business_id" = t."business_id" AND m."is_owner" ORDER BY m."created_at" LIMIT 1);
