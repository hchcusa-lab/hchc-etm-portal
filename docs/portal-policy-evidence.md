# Portal policy acceptance evidence

## What members and administrators see

Invitation activation requires an authenticated member to explicitly agree to
the Terms of Use and Acceptable Use & Confidentiality Policy, and acknowledge
receipt of the Privacy Policy. Privacy acknowledgment is **not consent**.
Existing members without versioned evidence must complete the same review.
Historical portal use is never backfilled as acceptance.

Administrators open **Members → View policy status** to see missing required
versions and acceptance history, including the authenticated identity,
server-recorded time, invitation reference when applicable, and a link to the
exact policy text. Ordinary members cannot read someone else's evidence.

Evidence is written in the same transaction as invitation redemption. Standalone
reviews also commit evidence and audit events together. Repeated submissions
do not overwrite the original evidence or duplicate audit events.

Request context is deliberately minimal: a server-generated reference and an
authenticated-web channel. Raw IP addresses, user-agent strings, invitation
tokens, cookies, authentication headers, and submitted content are not stored
in the evidence or its audit events.

## Releasing a policy change

1. Have the policy text and publication date approved through HCHC's legal and
   administrative process.
2. Update the relevant document in
   `artifacts/api-server/src/lib/legal-policy-release.json`, including the
   publication date. This file is the source of truth for the three versioned
   portal policies; the original frontend text is not used to establish evidence.
3. Keep `requiresReview: true` for a material change. The content-addressed ID
   changes automatically when the text, title, action kind, or publication date
   changes. Never reuse an old ID for different content.
4. A release with `requiresReview: false` is informational and does not gate
   existing members. Invitations still explicitly record the entire current set.
5. Keep privacy's action kind as `acknowledgment`. Do not convert a notice into
   processing consent without a separate legal basis and purpose-specific flow.

The API preserves accepted versions in append-only application tables with no
update or delete endpoints. Archived text remains available by immutable ID.
Server access checks enforce missing material versions across portal and private
storage routes. Relinking a portal account to another authenticated identity
does not transfer its previous acceptance.

The three policy snapshots are inserted when the current release is fetched or
accepted. Publication metadata in the release is authoritative; it is not
replaced by the first-request time.

## Development checks

- `node --test artifacts/api-server/src/lib/legalPolicyCatalog.test.ts`
- `pnpm --filter @workspace/api-server exec esbuild src/lib/legalPolicies.integration.ts --bundle --platform=node --format=cjs --external:pg-native --outfile=generated-artifacts/legal-policies.cjs`
- `node --test artifacts/api-server/generated-artifacts/legal-policies.cjs`

The integration check creates only synthetic development records, tests
transaction rollback, concurrent retries, identity binding, privacy
acknowledgment, and evidence history, then removes its synthetic records.

The schema is additive. Do not force a schema push that proposes deleting
legacy invitation columns. Use the existing managed development/merge schema
process and retain legacy invitation data. No production migration or
startup-time DDL is part of this feature.
