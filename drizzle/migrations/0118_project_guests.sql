-- Invités d'un projet : statut à part (jamais « active » : exclus de l'équipe, du planning, de la paie et de la facturation).
ALTER TYPE "member_status" ADD VALUE IF NOT EXISTS 'guest';--> statement-breakpoint
CREATE TABLE "project_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE cascade,
	"project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE cascade,
	"created_by_member_id" uuid REFERENCES "members"("id") ON DELETE set null,
	"token_hash" text NOT NULL,
	"email" text,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"used_by_member_id" uuid REFERENCES "members"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_invites_token_key" UNIQUE("token_hash")
);--> statement-breakpoint
CREATE INDEX "project_invites_project_idx" ON "project_invites" ("project_id");
