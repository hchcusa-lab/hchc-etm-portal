ALTER TABLE "invitation_deliveries"
  ADD COLUMN IF NOT EXISTS "delivered_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "last_provider_event_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invitation_delivery_provider_message_idx"
  ON "invitation_deliveries" ("provider", "provider_message_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invitation_delivery_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "delivery_id" uuid NOT NULL REFERENCES "invitation_deliveries"("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "provider_event_id" text NOT NULL,
  "provider_message_id" text NOT NULL,
  "status" text NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invitation_delivery_events_provider_event_idx"
  ON "invitation_delivery_events" ("provider", "provider_event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invitation_delivery_events_delivery_idx"
  ON "invitation_delivery_events" ("delivery_id", "occurred_at");