-- Liens suivis (vidéos, réseaux) : skydev.be/v/<code>, avec les vues relevées chaque jour.
CREATE TABLE "tracked_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"network" text DEFAULT 'youtube' NOT NULL,
	"destination" text DEFAULT '/' NOT NULL,
	"video_id" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tracked_links_code_key" UNIQUE("code")
);--> statement-breakpoint
CREATE TABLE "tracked_link_views" (
	"link_id" uuid NOT NULL REFERENCES "tracked_links"("id") ON DELETE cascade,
	"day" date NOT NULL,
	"views" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	PRIMARY KEY ("link_id", "day")
);--> statement-breakpoint
CREATE INDEX "page_views_campaign_idx" ON "page_views" ("campaign") WHERE "campaign" IS NOT NULL;
