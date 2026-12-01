ALTER TABLE "invitation_deliveries"
  ADD COLUMN IF NOT EXISTS "token_ciphertext" text;
--> statement-breakpoint
ALTER TABLE "invitation_deliveries"
  ADD COLUMN IF NOT EXISTS "token_iv" text;
--> statement-breakpoint
ALTER TABLE "invitation_deliveries"
  ADD COLUMN IF NOT EXISTS "token_tag" text;