CREATE TABLE IF NOT EXISTS "portal_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_user_id" text NOT NULL,
	"verified_email" text NOT NULL,
	"role" text DEFAULT 'etm' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_users_clerk_user_id_unique" UNIQUE("clerk_user_id"),
	CONSTRAINT "portal_users_verified_email_unique" UNIQUE("verified_email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"preferred_name" text,
	"title" text,
	"department" text,
	"entity" text,
	"professional_phone" text,
	"city" text,
	"state" text,
	"bio" text,
	"timezone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "disciplines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "disciplines_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "titles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "titles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_disciplines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"discipline_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_titles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'assigned' NOT NULL,
	"due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "compliance_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"requirement" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"object_path" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_object_path_unique" UNIQUE("object_path")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "intake_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"applicant_email" text NOT NULL,
	"form_type" text DEFAULT 'executive_team' NOT NULL,
	"external_submission_id" text,
	"status" text DEFAULT 'submitted' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invitation_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invitation_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"provider_message_id" text,
	"failure_code" text,
	"failure_message" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"intake_submission_id" uuid,
	"role" text DEFAULT 'etm' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"redeemed_by_user_id" uuid,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "avatar_agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identity" text NOT NULL,
	"title" text NOT NULL,
	"source_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "avatar_agents_identity_unique" UNIQUE("identity")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "avatar_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"avatar_agent_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"media_type" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "avatar_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"avatar_agent_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"assigned_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integration_adapters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"status" text DEFAULT 'disconnected' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_adapters_provider_unique" UNIQUE("provider")
);
--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_portal_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_disciplines_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "user_disciplines" ADD CONSTRAINT "user_disciplines_user_id_portal_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_disciplines_discipline_id_disciplines_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "user_disciplines" ADD CONSTRAINT "user_disciplines_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_titles_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "user_titles" ADD CONSTRAINT "user_titles_user_id_portal_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_titles_title_id_titles_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "user_titles" ADD CONSTRAINT "user_titles_title_id_titles_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."titles"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assignments_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "assignments" ADD CONSTRAINT "assignments_user_id_portal_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'compliance_records_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "compliance_records" ADD CONSTRAINT "compliance_records_user_id_portal_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_owner_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "documents" ADD CONSTRAINT "documents_owner_user_id_portal_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'intake_submissions_reviewed_by_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "intake_submissions" ADD CONSTRAINT "intake_submissions_reviewed_by_user_id_portal_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitation_deliveries_invitation_id_invitations_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "invitation_deliveries" ADD CONSTRAINT "invitation_deliveries_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'invitations' AND column_name = 'intake_submission_id')
		AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitations_intake_submission_id_intake_submissions_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "invitations" ADD CONSTRAINT "invitations_intake_submission_id_intake_submissions_id_fk" FOREIGN KEY ("intake_submission_id") REFERENCES "public"."intake_submissions"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'invitations' AND column_name = 'redeemed_by_user_id')
		AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitations_redeemed_by_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "invitations" ADD CONSTRAINT "invitations_redeemed_by_user_id_portal_users_id_fk" FOREIGN KEY ("redeemed_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invitations_created_by_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "invitations" ADD CONSTRAINT "invitations_created_by_user_id_portal_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'avatar_assets_avatar_agent_id_avatar_agents_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "avatar_assets" ADD CONSTRAINT "avatar_assets_avatar_agent_id_avatar_agents_id_fk" FOREIGN KEY ("avatar_agent_id") REFERENCES "public"."avatar_agents"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'avatar_assignments_avatar_agent_id_avatar_agents_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "avatar_assignments" ADD CONSTRAINT "avatar_assignments_avatar_agent_id_avatar_agents_id_fk" FOREIGN KEY ("avatar_agent_id") REFERENCES "public"."avatar_agents"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'avatar_assignments_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "avatar_assignments" ADD CONSTRAINT "avatar_assignments_user_id_portal_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'avatar_assignments_assigned_by_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "avatar_assignments" ADD CONSTRAINT "avatar_assignments_assigned_by_user_id_portal_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'audit_events_actor_user_id_portal_users_id_fk' AND connamespace = 'public'::regnamespace) THEN
		ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_portal_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_disciplines_user_discipline_idx" ON "user_disciplines" USING btree ("user_id","discipline_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_titles_user_title_idx" ON "user_titles" USING btree ("user_id","title_id");
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'intake_submissions' AND column_name = 'form_type')
		AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'intake_submissions' AND column_name = 'external_submission_id') THEN
		CREATE UNIQUE INDEX IF NOT EXISTS "intake_external_submission_idx" ON "intake_submissions" USING btree ("form_type","external_submission_id");
	END IF;
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'invitations' AND column_name = 'intake_submission_id') THEN
		CREATE UNIQUE INDEX IF NOT EXISTS "invitation_intake_submission_idx" ON "invitations" USING btree ("intake_submission_id");
	END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invitation_delivery_invitation_idx" ON "invitation_deliveries" USING btree ("invitation_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "avatar_assignments_user_idx" ON "avatar_assignments" USING btree ("user_id");