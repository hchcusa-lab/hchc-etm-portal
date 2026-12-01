# Source import verification

Verified in an isolated Ubuntu sandbox using Node.js 24.23.0, pnpm 10.33.0,
and a fresh local PostgreSQL 18.6 database on 2026-12-01. No source-project
secrets, databases, uploaded documents, or member records were copied.

## Passed

- Frozen-lockfile installation of the eight retained workspace packages.
- Full workspace typecheck.
- Full API and frontend build using `PORT=23784 BASE_PATH=/`.
- 111 API tests, including provider identity isolation, anonymous private-media
  denial, policy catalog checks, input validation, and bounded media transport.
- Five static-server/analytics tests, including source-file boundaries and
  security headers.
- One policy-assignment database integration test covering selected/cohort
  audiences and retained immutable signature evidence.
- One course-booking database integration test covering capacity and host
  availability.
- Fresh database provisioning from the current Drizzle declarations, followed
  by the existing legacy migration runner and reference-data reconciliation.
- Avatar manifest integrity: 48 entries, 11 identities, checksum-consistent
  object paths; build output exactly matched the committed manifest.
- `pnpm audit`: zero advisories at all severities after refreshing compatible
  transitive `cross-spawn` (7.1.2) and `fast-xml-parser` (5.12.1) resolutions.
  Both packages exist in the registry and declare MIT licenses. No new direct
  application dependency was added.
- Pattern-based credential scan across imported text/config files. The only
  matches were intentional credential-bearing URL rejection fixtures in four
  existing tests; no hardcoded credentials were found. This is a bounded scan,
  not a guarantee that every possible secret format was detected.
- Byte-for-byte source comparison against the imported snapshot. Differences
  were restricted to ignore rules, build/setup metadata, lockfile refresh,
  documentation, and omission of the automatic schema-push hook. Application
  workflow code was unchanged.

## Not verified / not release-ready

- Clerk development credentials were not configured. Real sign-in, invitation
  redemption, authenticated UI role separation, and complete document/policy
  browser journeys were not exercised. No application preview or browser
  recording is claimed.
- Real Replit storage, Sheets intake, email delivery, scheduling providers, and
  CNA Buddy SSO were not exercised. Unit tests with controlled transports are
  not evidence about those live services.
- Existing Clerk/React peer warnings, Vite bundle-size warnings, and the ignored
  `@clerk/shared` lifecycle script remain visible; no checks were disabled to
  hide them.
- License metadata review identified inherited MPL-2.0/CC-BY-4.0 packages and
  four Replit packages without package-declared license metadata. Review the
  applicable rights and notice obligations before distribution or a hosting
  change. No legal approval is implied.
- Dependency auditing here is not a Replit Security Center scan or a complete
  application security assessment. Production isolation, log/privacy review,
  Clerk MFA policy, ingress configuration, and production database topology
  still require release verification.
- No production migration, deployment, provider-account change, external email,
  or merge to `main` was performed by the import process.
- `git diff --check` reports inherited trailing whitespace and generated-file
  end-of-file spacing. These nonfunctional baseline formatting warnings were
  preserved rather than rewriting otherwise identical prototype source.

**Decision: suitable for a draft source-import pull request; no-go for a
production release until the outstanding gates are resolved.**
