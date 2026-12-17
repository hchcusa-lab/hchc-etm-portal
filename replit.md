# HCHC ETM Portal

Member and administrator portal for HCHC. See `README.md` and
`docs/source-import.md` for repository setup and source-import limitations.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `PORT=23784 BASE_PATH=/ pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

_Populate as you build — non-obvious choices a reader couldn't infer from the code (3-5 bullets)._

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Policy assignment schema rollout and non-destructive development verification:
  see `docs/policy-assignment-rollout.md`. New managed schema changes use the
  development-schema/release handoff, not additional startup migrations.

_Populate as you build — sharp edges, "always run X before Y" rules._

## Repository safety

- This repository has no automatic deployment or schema-application hooks.
- Use isolated credentials and a disposable database for verification.
- Do not run a schema push against an existing database without reviewing SQL;
  never force-approve drops of legacy invitation columns.
- The original Replit project's database lifecycle and deployment configuration
  are not provisioned by cloning this repository.
