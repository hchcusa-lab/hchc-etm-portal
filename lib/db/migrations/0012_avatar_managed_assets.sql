ALTER TABLE "avatar_assets"
  ADD COLUMN IF NOT EXISTS "asset_key" text,
  ADD COLUMN IF NOT EXISTS "version" integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS "created_at" timestamp with time zone DEFAULT now(),
  ADD COLUMN IF NOT EXISTS "superseded_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "avatar_assets"
SET "version" = 1
WHERE "version" IS NULL;
--> statement-breakpoint
UPDATE "avatar_assets"
SET "status" = 'active'
WHERE "status" IS NULL;
--> statement-breakpoint
ALTER TABLE "avatar_assets"
  ALTER COLUMN "version" SET NOT NULL,
  ALTER COLUMN "status" SET NOT NULL,
  ALTER COLUMN "created_at" SET NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "avatar_assets_object_path_idx"
  ON "avatar_assets" ("object_path")
  WHERE "object_path" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "avatar_assets_agent_key_version_idx"
  ON "avatar_assets" ("avatar_agent_id", "asset_key", "version")
  WHERE "asset_key" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "avatar_assets_active_key_idx"
  ON "avatar_assets" ("avatar_agent_id", "asset_key")
  WHERE "status" = 'active' AND "asset_key" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "avatar_assets_agent_idx"
  ON "avatar_assets" ("avatar_agent_id");