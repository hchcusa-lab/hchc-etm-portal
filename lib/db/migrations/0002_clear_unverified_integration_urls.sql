UPDATE "integration_adapters"
SET
  "status" = 'disconnected',
  "metadata" = ("metadata" - 'launchUrl' - 'label'),
  "updated_at" = now()
WHERE "provider" IN ('current_lms', 'moodle', 'meetings', 'messaging', 'payroll', 'positions')
  AND ("metadata" ? 'launchUrl' OR "metadata" ? 'label');