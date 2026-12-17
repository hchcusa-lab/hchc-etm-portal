ALTER TABLE "avatar_assets" ADD COLUMN IF NOT EXISTS "object_path" text;
--> statement-breakpoint
ALTER TABLE "avatar_assets" ADD COLUMN IF NOT EXISTS "size_bytes" text;
--> statement-breakpoint
ALTER TABLE "avatar_assets" ADD COLUMN IF NOT EXISTS "checksum_sha256" text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "avatar_assets_object_path_idx" ON "avatar_assets" USING btree ("object_path");