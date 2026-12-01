CREATE TABLE IF NOT EXISTS "department_agents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "name" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "autonomy_level" text DEFAULT 'recommend' NOT NULL,
  "active_blueprint_version_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "department_agents_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_agents_status_idx" ON "department_agents" USING btree ("status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "department_blueprint_versions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "department_agent_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "title" text NOT NULL,
  "source_file_name" text,
  "status" text DEFAULT 'draft' NOT NULL,
  "payload" jsonb NOT NULL,
  "assumptions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "unresolved_questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "risks" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_by_user_id" uuid NOT NULL,
  "approved_by_user_id" uuid,
  "approved_at" timestamp with time zone,
  "activated_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "department_blueprint_agent_version_unique" UNIQUE("department_agent_id","version"),
  CONSTRAINT "department_blueprint_versions_agent_fk" FOREIGN KEY ("department_agent_id") REFERENCES "public"."department_agents"("id") ON DELETE cascade,
  CONSTRAINT "department_blueprint_versions_created_by_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action,
  CONSTRAINT "department_blueprint_versions_approved_by_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_blueprint_status_idx" ON "department_blueprint_versions" USING btree ("department_agent_id","status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "department_memberships" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "department_agent_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "membership_role" text DEFAULT 'member' NOT NULL,
  "assigned_by_user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "department_membership_agent_user_unique" UNIQUE("department_agent_id","user_id"),
  CONSTRAINT "department_memberships_agent_fk" FOREIGN KEY ("department_agent_id") REFERENCES "public"."department_agents"("id") ON DELETE cascade,
  CONSTRAINT "department_memberships_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade,
  CONSTRAINT "department_memberships_assigned_by_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_membership_user_idx" ON "department_memberships" USING btree ("user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "department_tool_policies" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "department_agent_id" uuid NOT NULL,
  "action_type" text NOT NULL,
  "label" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "minimum_autonomy" text DEFAULT 'recommend' NOT NULL,
  "requires_approval" boolean DEFAULT false NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "department_tool_policy_agent_action_unique" UNIQUE("department_agent_id","action_type"),
  CONSTRAINT "department_tool_policies_agent_fk" FOREIGN KEY ("department_agent_id") REFERENCES "public"."department_agents"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "department_work_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "department_agent_id" uuid NOT NULL,
  "blueprint_version_id" uuid,
  "assigned_to_user_id" uuid,
  "created_by_user_id" uuid NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "source_section" text,
  "status" text DEFAULT 'queued' NOT NULL,
  "action_type" text DEFAULT 'general' NOT NULL,
  "priority" text DEFAULT 'normal' NOT NULL,
  "due_at" timestamp with time zone,
  "completion_evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "blocked_reason" text,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "department_work_items_agent_fk" FOREIGN KEY ("department_agent_id") REFERENCES "public"."department_agents"("id") ON DELETE cascade,
  CONSTRAINT "department_work_items_blueprint_fk" FOREIGN KEY ("blueprint_version_id") REFERENCES "public"."department_blueprint_versions"("id") ON DELETE set null,
  CONSTRAINT "department_work_items_assignee_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."portal_users"("id") ON DELETE set null,
  CONSTRAINT "department_work_items_created_by_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_work_items_agent_status_idx" ON "department_work_items" USING btree ("department_agent_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_work_items_assignee_status_idx" ON "department_work_items" USING btree ("assigned_to_user_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_work_items_due_idx" ON "department_work_items" USING btree ("status","due_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "department_approvals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "department_agent_id" uuid NOT NULL,
  "work_item_id" uuid NOT NULL,
  "requested_by_user_id" uuid NOT NULL,
  "approved_by_user_id" uuid,
  "action_type" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "request_summary" text NOT NULL,
  "decision_note" text,
  "expires_at" timestamp with time zone NOT NULL,
  "decided_at" timestamp with time zone,
  "locked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "department_approvals_agent_fk" FOREIGN KEY ("department_agent_id") REFERENCES "public"."department_agents"("id") ON DELETE cascade,
  CONSTRAINT "department_approvals_work_item_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."department_work_items"("id") ON DELETE cascade,
  CONSTRAINT "department_approvals_requested_by_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action,
  CONSTRAINT "department_approvals_approved_by_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_approvals_status_idx" ON "department_approvals" USING btree ("department_agent_id","status","expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "department_approvals_work_item_idx" ON "department_approvals" USING btree ("work_item_id");