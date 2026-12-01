UPDATE "invitation_deliveries" AS delivery
SET
  "attempt_count" = GREATEST(delivery."attempt_count", 1),
  "next_attempt_at" = now()
FROM "invitations" AS invitation
INNER JOIN "intake_submissions" AS intake
  ON intake."id" = invitation."intake_submission_id"
WHERE delivery."invitation_id" = invitation."id"
  AND invitation."created_by_user_id" IS NULL
  AND invitation."consumed_at" IS NULL
  AND intake."status" = 'approved'
  AND delivery."status" IN ('pending', 'failed')
  AND delivery."next_attempt_at" IS NULL;