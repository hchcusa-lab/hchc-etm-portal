ALTER TABLE "invitations"
  ADD COLUMN IF NOT EXISTS "redeemed_by_user_id" uuid
  REFERENCES "portal_users"("id");