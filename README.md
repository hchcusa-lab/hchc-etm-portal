# HCHC ETM Portal

Member and administrator portal for HCHC, imported from the
[Replit prototype](https://replit.com/@hchcusa/hchc-etm-portal).

## Source layout

- `artifacts/portal-hchcusa`: React 19, Vite, Clerk, and member/admin screens.
- `artifacts/api-server`: Express 5 API, authorization, workers, and tests.
- `lib/db`: PostgreSQL/Drizzle schema, legacy migrations, and reference data.
- `lib/api-spec`: OpenAPI contract and Orval code generation.
- `lib/api-client-react` and `lib/api-zod`: committed generated clients/validators.
- `scripts` and `patches`: operational tools, HTTP security, and SDK patches.

## Requirements and installation

Use Node.js 24 and pnpm 10.33.0 on Linux x64. The inherited workspace overrides
exclude native binaries for other platforms; do not assume native Windows/macOS
installation is supported by this lockfile.

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
PORT=23784 BASE_PATH=/ pnpm run build
pnpm --filter @workspace/api-server test
node --test scripts/portal-server.test.mjs artifacts/portal-hchcusa/src/lib/analytics.test.mjs
```

The application does not automatically load a root `.env` file. Supply settings
through your environment or a secrets manager. `.env.example` lists names and
safe non-secret defaults; never commit a populated copy.

## Local development

Use a disposable PostgreSQL database, separate Clerk development credentials,
and test-only provider accounts. No production credentials or data were imported.
Complete the database steps in [the import handoff](docs/source-import.md)
before starting the API.

Start the API with `DATABASE_URL`, `CLERK_PUBLISHABLE_KEY`, and `CLERK_SECRET_KEY`
configured:

```sh
PORT=8080 pnpm --filter @workspace/api-server dev
```

Start the frontend with `VITE_CLERK_PUBLISHABLE_KEY` configured:

```sh
PORT=23784 BASE_PATH=/ pnpm --filter @workspace/portal-hchcusa dev
```

The frontend calls same-origin `/api` routes. Configure your development
ingress to send `/api` to the API and other paths to the frontend; Vite does not
configure that proxy itself. The API health route is `/api/healthz`.
Read [the HTTP security notes](artifacts/api-server/SECURITY.md) before changing
the trusted proxy topology or Clerk proxy settings.

## Authentication checks

The automated authentication suite does not need your Clerk keys. It runs the
real Clerk Express middleware with an ephemeral, in-memory signing key and
synthetic local portal users. It does not sign into Clerk, create Clerk users,
or enable a production authentication bypass. Test `fetch` requests are restricted
to loopback, and the normal API workers are not started.

Provision a **disposable local database named `portal_auth_test`**, then run:

```sh
AUTH_TEST_DATABASE_URL='postgresql://root@localhost/portal_auth_test?host=/var/run/postgresql'
export AUTH_TEST_DATABASE_URL
DATABASE_URL="$AUTH_TEST_DATABASE_URL" pnpm --filter @workspace/db push
pnpm test:auth
```

Replace `root` with your local PostgreSQL role. The example uses the Linux local
socket; a local TCP connection is also accepted. The test rejects production
mode, other database names, remote database hosts, and additional connection
options. It creates only synthetic fixtures, cleans up its own user records,
and does not use the regular `DATABASE_URL` as a fallback.

To check **existing development credentials**, run `pnpm auth:check` in the
environment where those keys already exist. This read-only check confirms that
Clerk accepts the secret key, the instance is development, the public/private
keys identify the same instance, and any configured frontend key matches.
It prints statuses only; no credential values or provider response bodies.
Production keys, redirects, and non-Clerk hosts are rejected.

In Replit, keys saved in a project's Secrets are available to that project's
runtime, not automatically to a separate repository sandbox. Do not repeatedly
request them through an unavailable chat form or copy them through chat.
Browser sign-in, email verification, invitation redemption, and session
revocation still need a reachable frontend/API with that existing development
instance configured and a disposable application database.

## Hosting and private assets

This source import does not change the existing Replit deployment, domains,
authentication settings, integrations, or databases. Replit artifact registrations,
workflows, object-store bindings, and operational configuration were not copied.
Cloning this repository alone does not provision those services.

Private documents and avatar media remain in managed storage. The checked-in
`artifacts/api-server/avatar-assets.json` is metadata, not the media itself.
Builds copy that validated manifest without requiring a large private archive.
To regenerate it from an authorized local copy of the original archive:

```sh
pnpm --filter @workspace/api-server exec node build.mjs --refresh-avatar-manifest
```

That command expects `attached_assets/A_1787860066112.zip`, validates its media,
and updates the manifest. Review the manifest change before committing it.
Do not commit the archive.

## Continuing development

Make focused branches and pull requests against `main`. Keep generated API
clients in sync with the contract using
`pnpm --filter @workspace/api-spec run codegen`. Do not deploy, push database
schemas, send email campaigns, or run media/policy ingestion as part of a source
import. See [the import handoff](docs/source-import.md) for verification limits
and remaining release gates.
