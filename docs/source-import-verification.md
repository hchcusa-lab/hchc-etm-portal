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
- Nine authentication tests (eight scenarios plus their parent test) and seven
  credential-check tests passed after the identity fix: 134 passing automated
  tests in total. Full workspace typecheck and build also passed after the fix.
- Fresh database provisioning from the current Drizzle declarations, followed
  by the existing legacy migration runner and reference-data reconciliation.
- Avatar manifest integrity: 48 entries, 11 identities, checksum-consistent
  object paths; build output exactly matched the committed manifest.
- `pnpm audit`: zero advisories at all severities after refreshing compatible
  transitive `cross-spawn` (7.1.2) and `fast-xml-parser` (5.12.1) resolutions.
  Both packages exist in the registry and declare MIT licenses. No new direct
  application dependency was added.
- Pattern-based credential scan across imported text/config files. The only
  baseline matches were intentional credential-bearing URL rejection fixtures
  in four existing tests; no real hardcoded credentials were found. Authentication
  fixtures use clearly synthetic values and an ephemeral runtime signing key.
  This is a bounded scan, not a guarantee that every possible secret format was
  detected.
- Byte-for-byte source comparison against the imported snapshot. Differences
  were restricted to ignore rules, build/setup metadata, lockfile refresh,
  documentation, and omission of the automatic schema-push hook in the initial
  import. The follow-up authentication change intentionally corrects the two
  portal/invitation guards to trust Clerk's verified subject, not a custom claim.

## Authentication follow-up

- A read-only check in the original project confirmed that its existing secret
  is accepted by Clerk, the instance is development, its frontend/backend
  publishable keys match, and backend/frontend signing keys belong to the same
  instance. No credentials were copied to the sandbox or logged.
- The isolated HTTP suite exercises the actual Clerk Express middleware with
  RSA-signed synthetic sessions, an ephemeral in-memory key, and a dedicated
  local `portal_auth_test` database. Production mode, other database names,
  remote hosts, and non-loopback `fetch` requests are rejected. Only test fixtures
  are inserted; no real Clerk users are created.
- The suite reproduced the original wrong-account resolution when a signed
  session's custom `userId` disagreed with its subject. Both affected guards
  now use `getAuth(req).userId`. This demonstrates a code defect with controlled
  claims, not that an attacker controlled such claims or exploited a live instance.
- Coverage includes anonymous/forged requests, correct signatures, expiration,
  wrong signing keys, suspended/pending accounts, legal-policy gating,
  administrator separation, cross-user profile isolation, conflicting custom
  claims, and subject-less portal/invitation requests.
- Seven credential-check tests cover missing/production/mixed credentials,
  frontend mismatch, untrusted hosts, successful key pairing, instance mismatch,
  and sanitized HTTP/network/malformed-response failures.

## Sandbox follow-up (2026-12-17)

Verified in an Ubuntu LTS sandbox using Node.js 24.24.0, pnpm 10.33.0, and
PostgreSQL 18.7 against `import/portal-source-baseline` (through `aaecad7`):

- Merged Clerk UI contrast fixes in PR #2 (`5a709a7`, primary Continue button
  contrast) and PR #3 (`db1fa36`, dark-mode card headings, labels, inputs, and
  links). Automated browser verification confirmed `/sign-in` and `/sign-up`
  contrast in both light and dark modes (13.20:1 dark, 14.25:1 light) and clean
  rendering of `/`, `/policies`, and `/accept-invite` with zero console errors.
- Merged dependency security patches in PR #4 (`aaecad7`): `vite` 7.3.8,
  `http-proxy-middleware` 4.2.2, and `@babel/core>semver` 6.3.2. `pnpm audit`
  returned zero known vulnerabilities across all severities.
- Re-verified full workspace typecheck and production build
  (`PORT=23784 BASE_PATH=/ pnpm run build`), 111 API unit tests, 5 static
  server/analytics tests, policy-assignment and course-booking DB integration
  tests, and all 16 auth tests on `aaecad7`.
- Verified live Clerk development credentials via `pnpm auth:check`
  (`developmentInstanceConfirmed: true`, `keyPairMatches: true`,
  `frontendConfigured: true`) and live browser sign-in through the Preview pane
  into `/workspace` (development first-user admin bootstrap), `/admin/intakes`,
  and `/admin/integrations`, with zero 4xx/5xx API errors logged during those
  sessions.
- Verified `POST /api/integrations/google/intake` end-to-end with
  `GOOGLE_INTAKE_WEBHOOK_SECRET` and `GOOGLE_INTAKE_AUTO_INVITE=false` using
  synthetic payloads only: invalid secret returned 401, valid submission
  returned 201 (`status: "submitted"`, `duplicate: false`) and appeared in
  `/admin/intakes`, and duplicate submission returned 200 (`duplicate: true`).
  All synthetic rows and audit events were removed after verification.

## Not verified / not release-ready

- Automated authenticated browser sweeps across the remaining `/workspace/*`
  and `/admin/*` screens, full invitation redemption, non-admin member UI role
  isolation, session revocation, and end-to-end document/policy browser
  journeys have not yet been exercised.
- Real Replit private object storage sidecar, Replit-connector direct Google
  Sheets polling (`@replit/connectors-sdk` returns 403 outside a Replit Project
  runtime), live Resend email delivery (kept disabled pending a valid `re_...`
  API key), scheduling providers, and CNA Buddy SSO were not exercised. Unit
  tests with controlled transports are not evidence about those live services.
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
