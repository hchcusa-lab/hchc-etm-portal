ALTER TABLE "portal_users"
  ADD COLUMN IF NOT EXISTS "update_emails_enabled" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "app_updates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "summary" text NOT NULL,
  "details" text,
  "link" text,
  "deployment_id" text NOT NULL,
  "published_at" timestamp with time zone DEFAULT now() NOT NULL,
  "published_by" uuid NOT NULL REFERENCES "portal_users"("id") ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_updates_published_idx" ON "app_updates" ("published_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_updates_deployment_idx" ON "app_updates" ("deployment_id", "published_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "update_reads" (
  "user_id" uuid NOT NULL REFERENCES "portal_users"("id") ON DELETE CASCADE,
  "update_id" uuid NOT NULL REFERENCES "app_updates"("id") ON DELETE CASCADE,
  "read_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "update_reads_user_update_idx" ON "update_reads" ("user_id", "update_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "update_reads_user_read_idx" ON "update_reads" ("user_id", "read_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "update_email_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "update_id" uuid NOT NULL REFERENCES "app_updates"("id") ON DELETE CASCADE,
  "published_by" uuid NOT NULL REFERENCES "portal_users"("id") ON DELETE RESTRICT,
  "status" text DEFAULT 'queued' NOT NULL,
  "recipient_count" integer DEFAULT 0 NOT NULL,
  "sent_count" integer DEFAULT 0 NOT NULL,
  "failed_count" integer DEFAULT 0 NOT NULL,
  "skipped_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "update_email_batches_update_idx" ON "update_email_batches" ("update_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "update_email_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "batch_id" uuid NOT NULL REFERENCES "update_email_batches"("id") ON DELETE CASCADE,
  "recipient_user_id" uuid REFERENCES "portal_users"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "provider_message_id" text,
  "failure_code" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "update_email_deliveries_batch_recipient_idx" ON "update_email_deliveries" ("batch_id", "recipient_user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "update_email_deliveries_batch_status_idx" ON "update_email_deliveries" ("batch_id", "status");
