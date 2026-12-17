CREATE TABLE IF NOT EXISTS "signable_policies" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "title" text NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "signable_policies_slug_unique" UNIQUE("slug"),
  CONSTRAINT "signable_policies_slug_check" CHECK ("slug" ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  CONSTRAINT "signable_policies_title_check" CHECK (char_length("title") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "signable_policy_versions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "policy_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "file_name" text NOT NULL,
  "object_path" text NOT NULL,
  "content_sha256" text NOT NULL,
  "size_bytes" text NOT NULL,
  "consent_text" text NOT NULL,
  "consent_version" text NOT NULL,
  "published_by_user_id" uuid NOT NULL,
  "published_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "signable_policy_versions_object_path_unique" UNIQUE("object_path"),
  CONSTRAINT "signable_policy_versions_policy_version_unique" UNIQUE("policy_id", "version"),
  CONSTRAINT "signable_policy_versions_policy_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."signable_policies"("id") ON DELETE restrict,
  CONSTRAINT "signable_policy_versions_publisher_fk" FOREIGN KEY ("published_by_user_id") REFERENCES "public"."portal_users"("id") ON DELETE restrict,
  CONSTRAINT "signable_policy_versions_sha256_check" CHECK ("content_sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "signable_policy_versions_size_check" CHECK ("size_bytes" ~ '^[1-9][0-9]*$'),
  CONSTRAINT "signable_policy_versions_version_check" CHECK ("version" > 0),
  CONSTRAINT "signable_policy_versions_path_check" CHECK ("object_path" ~ '^/objects/policies/[0-9a-f-]+$'),
  CONSTRAINT "signable_policy_versions_filename_check" CHECK (char_length("file_name") BETWEEN 1 AND 255),
  CONSTRAINT "signable_policy_versions_consent_check" CHECK (char_length("consent_text") BETWEEN 1 AND 4000 AND char_length("consent_version") BETWEEN 1 AND 80)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "signable_policy_versions_policy_published_idx" ON "signable_policy_versions" USING btree ("policy_id", "published_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "policy_signatures" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "policy_version_id" uuid NOT NULL,
  "signer_user_id" uuid NOT NULL,
  "signer_verified_email" text NOT NULL,
  "signature_type" text NOT NULL,
  "typed_signature" text,
  "signature_object_path" text,
  "signature_sha256" text NOT NULL,
  "consent_text" text NOT NULL,
  "consent_version" text NOT NULL,
  "signed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "policy_signatures_version_signer_unique" UNIQUE("policy_version_id", "signer_user_id"),
  CONSTRAINT "policy_signatures_version_fk" FOREIGN KEY ("policy_version_id") REFERENCES "public"."signable_policy_versions"("id") ON DELETE restrict,
  CONSTRAINT "policy_signatures_signer_fk" FOREIGN KEY ("signer_user_id") REFERENCES "public"."portal_users"("id") ON DELETE restrict,
  CONSTRAINT "policy_signatures_type_check" CHECK ("signature_type" IN ('typed', 'drawn')),
  CONSTRAINT "policy_signatures_representation_check" CHECK (
    ("signature_type" = 'typed' AND "typed_signature" IS NOT NULL AND "signature_object_path" IS NULL)
    OR ("signature_type" = 'drawn' AND "typed_signature" IS NULL AND "signature_object_path" IS NOT NULL)
  ),
  CONSTRAINT "policy_signatures_sha256_check" CHECK ("signature_sha256" ~ '^[0-9a-f]{64}$')
  ,CONSTRAINT "policy_signatures_typed_signature_check" CHECK ("typed_signature" IS NULL OR char_length("typed_signature") BETWEEN 1 AND 240)
  ,CONSTRAINT "policy_signatures_consent_check" CHECK (char_length("consent_text") BETWEEN 1 AND 4000 AND char_length("consent_version") BETWEEN 1 AND 80)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "policy_signatures_signer_signed_idx" ON "policy_signatures" USING btree ("signer_user_id", "signed_at");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_signable_policy_evidence_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'signable policy evidence is immutable';
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS signable_policy_versions_immutable ON "signable_policy_versions";
--> statement-breakpoint
CREATE TRIGGER signable_policy_versions_immutable
BEFORE UPDATE OR DELETE ON "signable_policy_versions"
FOR EACH ROW EXECUTE FUNCTION prevent_signable_policy_evidence_mutation();
--> statement-breakpoint
DROP TRIGGER IF EXISTS policy_signatures_immutable ON "policy_signatures";
--> statement-breakpoint
CREATE TRIGGER policy_signatures_immutable
BEFORE UPDATE OR DELETE ON "policy_signatures"
FOR EACH ROW EXECUTE FUNCTION prevent_signable_policy_evidence_mutation();