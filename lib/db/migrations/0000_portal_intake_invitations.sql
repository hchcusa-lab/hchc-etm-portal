ALTER TABLE "intake_submissions"
  ADD COLUMN IF NOT EXISTS "form_type" text;
--> statement-breakpoint
UPDATE "intake_submissions"
SET "form_type" = 'executive_team'
WHERE "form_type" IS NULL;
--> statement-breakpoint
ALTER TABLE "intake_submissions"
  ALTER COLUMN "form_type" SET DEFAULT 'executive_team',
  ALTER COLUMN "form_type" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "intake_submissions"
  ADD COLUMN IF NOT EXISTS "external_submission_id" text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "intake_external_submission_idx"
  ON "intake_submissions" ("form_type", "external_submission_id");
--> statement-breakpoint
ALTER TABLE "invitations"
  ADD COLUMN IF NOT EXISTS "intake_submission_id" uuid
  REFERENCES "intake_submissions"("id");
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'invitations'
      AND column_name = 'source_intake_id'
  ) THEN
    EXECUTE '
      UPDATE "invitations"
      SET "intake_submission_id" = "source_intake_id"
      WHERE "intake_submission_id" IS NULL
        AND "source_intake_id" IS NOT NULL
    ';
  END IF;
END
$$;
--> statement-breakpoint
WITH ranked AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "intake_submission_id"
      ORDER BY "created_at" DESC, "id" DESC
    ) AS rank
  FROM "invitations"
  WHERE "intake_submission_id" IS NOT NULL
)
UPDATE "invitations" AS invitation
SET
  "intake_submission_id" = NULL,
  "consumed_at" = COALESCE(invitation."consumed_at", now())
FROM ranked
WHERE invitation."id" = ranked."id"
  AND ranked.rank > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invitation_intake_submission_idx"
  ON "invitations" ("intake_submission_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invitation_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "invitation_id" uuid NOT NULL REFERENCES "invitations"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "provider_message_id" text,
  "failure_code" text,
  "failure_message" text,
  "sent_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invitation_delivery_invitation_idx"
  ON "invitation_deliveries" ("invitation_id");