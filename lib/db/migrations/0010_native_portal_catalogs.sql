CREATE TABLE IF NOT EXISTS "training_courses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "category" text NOT NULL,
  "duration_minutes" integer DEFAULT 30 NOT NULL,
  "required" boolean DEFAULT false NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "training_courses_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_courses_active_sort_idx" ON "training_courses" USING btree ("active","sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "training_progress" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "course_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "status" text DEFAULT 'not_started' NOT NULL,
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "training_progress_course_user_unique" UNIQUE("course_id","user_id"),
  CONSTRAINT "training_progress_course_fk" FOREIGN KEY ("course_id") REFERENCES "public"."training_courses"("id") ON DELETE cascade,
  CONSTRAINT "training_progress_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_progress_user_status_idx" ON "training_progress" USING btree ("user_id","status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "portal_meetings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "category" text NOT NULL,
  "location" text DEFAULT 'HCHC Executive Portal' NOT NULL,
  "starts_at" timestamp with time zone NOT NULL,
  "ends_at" timestamp with time zone NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "portal_meetings_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "portal_meetings_active_start_idx" ON "portal_meetings" USING btree ("active","starts_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "meeting_rsvps" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "meeting_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "status" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "meeting_rsvps_meeting_user_unique" UNIQUE("meeting_id","user_id"),
  CONSTRAINT "meeting_rsvps_meeting_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."portal_meetings"("id") ON DELETE cascade,
  CONSTRAINT "meeting_rsvps_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meeting_rsvps_user_status_idx" ON "meeting_rsvps" USING btree ("user_id","status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "portal_announcements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "category" text NOT NULL,
  "published_at" timestamp with time zone DEFAULT now() NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "portal_announcements_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "portal_announcements_active_published_idx" ON "portal_announcements" USING btree ("active","published_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "announcement_reads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "announcement_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "read_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "announcement_reads_announcement_user_unique" UNIQUE("announcement_id","user_id"),
  CONSTRAINT "announcement_reads_announcement_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."portal_announcements"("id") ON DELETE cascade,
  CONSTRAINT "announcement_reads_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "portal_opportunities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "description" text NOT NULL,
  "department" text NOT NULL,
  "location" text NOT NULL,
  "closes_at" timestamp with time zone,
  "status" text DEFAULT 'open' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "portal_opportunities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "portal_opportunities_status_close_idx" ON "portal_opportunities" USING btree ("status","closes_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "opportunity_applications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "opportunity_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "status" text DEFAULT 'applied' NOT NULL,
  "note" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "opportunity_applications_opportunity_user_unique" UNIQUE("opportunity_id","user_id"),
  CONSTRAINT "opportunity_applications_opportunity_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."portal_opportunities"("id") ON DELETE cascade,
  CONSTRAINT "opportunity_applications_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."portal_users"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "opportunity_applications_user_status_idx" ON "opportunity_applications" USING btree ("user_id","status");