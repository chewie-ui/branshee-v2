ALTER TABLE "chat_messages" ADD COLUMN IF NOT EXISTS "reply_to_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chat_files" (
  "message_id" uuid PRIMARY KEY REFERENCES "chat_messages"("id") ON DELETE CASCADE,
  "business_id" uuid NOT NULL REFERENCES "businesses"("id") ON DELETE CASCADE,
  "ref" text NOT NULL,
  "kind" text NOT NULL,
  "name" text NOT NULL,
  "mime" text NOT NULL,
  "size" integer NOT NULL,
  "seconds" integer,
  "width" integer,
  "height" integer
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_files_business_idx" ON "chat_files" ("business_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chat_reactions" (
  "message_id" uuid NOT NULL REFERENCES "chat_messages"("id") ON DELETE CASCADE,
  "member_id" uuid NOT NULL REFERENCES "members"("id") ON DELETE CASCADE,
  "emoji" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("message_id", "member_id")
);
