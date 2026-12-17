CREATE TABLE IF NOT EXISTS "document_upload_grants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_user_id" uuid NOT NULL,
  "object_path" text NOT NULL,
  "file_name" text NOT NULL,
  "content_type" text NOT NULL,
  "size_bytes" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "content_sha256" text,
  "validation_code" text,
  "expires_at" timestamp with time zone NOT NULL,
  "uploaded_at" timestamp with time zone,
  "finalized_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "document_upload_grants_object_path_unique" UNIQUE("object_path"),
  CONSTRAINT "document_upload_grants_owner_user_id_portal_users_id_fk"
    FOREIGN KEY ("owner_user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_upload_grants_owner_status_idx" ON "document_upload_grants" USING btree ("owner_user_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "document_upload_grants_expiry_idx" ON "document_upload_grants" USING btree ("status","expires_at");
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "intake_submission_id" uuid;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "upload_grant_id" uuid;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'quarantined' NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "content_sha256" text;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "validation_code" text DEFAULT 'verified' NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "reviewed_by_user_id" uuid;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "reviewed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "review_note" text;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_intake_submission_id_intake_submissions_id_fk' AND connamespace = 'public'::regnamespace) THEN
  ALTER TABLE "documents" ADD CONSTRAINT "documents_intake_submission_id_intake_submissions_id_fk" FOREIGN KEY ("intake_submission_id") REFERENCES "public"."intake_submissions"("id") ON DELETE no action ON UPDATE no action;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_upload_grant_id_document_upload_grants_id_fk' AND connamespace = 'public'::regnamespace) THEN
  ALTER TABLE "documents" ADD CONSTRAINT "documents_upload_grant_id_document_upload_grants_id_fk" FOREIGN KEY ("upload_grant_id") REFERENCES "public"."document_upload_grants"("id") ON DELETE no action ON UPDATE no action;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_reviewed_by_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
  ALTER TABLE "documents" ADD CONSTRAINT "documents_reviewed_by_user_id_portal_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;
 END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "documents_upload_grant_idx" ON "documents" USING btree ("upload_grant_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_owner_status_idx" ON "documents" USING btree ("owner_user_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_review_queue_idx" ON "documents" USING btree ("status","created_at");