# Portal source import handoff

## Provenance and scope

Source project: https://replit.com/@hchcusa/hchc-etm-portal

Source revision: `9ef23d77b7a9e53a9e54b3d747557ee0314d3114`.

The initial import preserves the portal, API, shared packages, API contract,
tests, migration files, SDK patches, and public branding. It does not import
the prototype's Git history. Mockup and promotional-video applications,
private uploads, export bundles, screenshots, dependencies, compiled output,
agent memory, and infrastructure bindings are excluded.

Generated API clients remain committed because application packages import
them directly. The avatar asset manifest was captured from the source build;
it contains asset identity/checksum metadata, not private file bytes or access
credentials. Its contents still require the existing authorized storage service
to download media.

The source project's automatic post-merge schema push is deliberately excluded.
There are no deployment or schema-application hooks in this repository import.
Inherited operational documents describe prior project work; their historical
verification results are not evidence that this imported branch was tested.

## Intentional differences from the prototype

- Build from a committed avatar manifest by default, with the original archive
  validation available through `--refresh-avatar-manifest`.
- Pin the package manager and document Node.js 24/Linux x64 requirements.
- Exclude operational data and credential files from source control.
- Prune workspace lockfile entries for the excluded mockup/video applications
  and refresh compatible vulnerable transitive dependencies.
- Add repository setup and import verification documentation.
- Follow-up authentication fix: use Clerk's verified session subject rather
  than an optional custom `userId` claim in portal and invitation guards, with
  offline HTTP regression tests and a read-only development-key check.

Apart from that identity-selection correction, no business workflow,
production schema, provider credential, or live deployment changes are intended.

## Database provisioning

The legacy SQL journal does not describe the complete current schema.
`course_cohorts`, `course_enrollments`, and `policy_assignments` also depend on
the Drizzle declarations. See [the policy assignment handoff](policy-assignment-rollout.md).

For a completely empty, disposable development database, apply the current
Drizzle declarations before starting the API:

```sh
pnpm --filter @workspace/db push
```

The API subsequently runs the retained legacy migration journal and reference
data reconciliation at startup. Never apply these setup instructions to an
existing database without reviewing the generated SQL and the legacy invitation
column differences. Never force-approve drops to get past a schema warning.
An existing production database migration is a separate, explicitly authorized
release task.

Database verification must use synthetic identities and a disposable database:

```sh
pnpm --filter @workspace/api-server run test:policy-assignments
pnpm --filter @workspace/api-server run test:course-bookings
```

These tests are not substitutes for real authenticated browser verification.

## Platform dependencies and release gates

- Clerk development credentials and authorized test identities are needed to
  verify login, invitations, member/admin isolation, and end-to-end policy flows.
- Replit object storage depends on its local credential sidecar. Do not replace
  it with public media or bypass private-document authorization for a preview.
- Google Sheets intake uses Replit's connector SDK. Keep its source unconfigured
  in isolated tests unless explicitly using a test sheet.
- Email, scheduling providers, media ingestion, and existing SSO trust
  relationships need separately configured test services before integration
  verification. Do not reuse live queues or production member records.
- API startup launches polling, cleanup, email, and health workers. Review worker
  concurrency before deploying multiple API instances.
- The inherited graph includes MPL-2.0 `lightningcss` packages, CC-BY-4.0
  `caniuse-lite` data, and four Replit packages without package-declared license
  metadata. Confirm existing product/platform rights and applicable notices
  before distribution or a hosting migration; this import is not legal sign-off.
- Existing Clerk peer warnings for React 19.1.0 remain. Validate the supported
  Clerk/React combination before release rather than treating a successful build
  as proof of authentication compatibility.

Do not merge this baseline as a production release or deploy it until the
outstanding integration, privacy, security, licensing, and browser checks have
been reviewed. A reviewable source-import PR is not release approval.

See [the import verification results](source-import-verification.md) for the
checks performed on this branch and the explicit release blockers.
