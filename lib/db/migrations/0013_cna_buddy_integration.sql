INSERT INTO "integration_adapters" ("provider", "status", "metadata")
VALUES (
  'cna_buddy',
  'configurable',
  '{"configurable": true, "launchUrl": "https://cnabuddy.app", "capability": "lms"}'::jsonb
)
ON CONFLICT ("provider") DO NOTHING;