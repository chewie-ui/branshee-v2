-- Fichiers joints aux tâches (tâche simple ou tâche d'un projet).
CREATE TABLE "task_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"todo_task_id" uuid REFERENCES "todo_tasks"("id") ON DELETE cascade,
	"project_task_id" uuid REFERENCES "project_tasks"("id") ON DELETE cascade,
	"member_id" uuid REFERENCES "members"("id") ON DELETE set null,
	"ref" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_files_one_task" CHECK (num_nonnulls("todo_task_id", "project_task_id") = 1)
);--> statement-breakpoint
CREATE INDEX "task_files_business_idx" ON "task_files" ("business_id");--> statement-breakpoint
CREATE INDEX "task_files_todo_idx" ON "task_files" ("todo_task_id");--> statement-breakpoint
CREATE INDEX "task_files_project_idx" ON "task_files" ("project_task_id");
