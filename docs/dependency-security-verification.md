# Dependency security verification

Verified on 2026-11-24 against the current workspace lockfile.

## Outcome

**Zero unresolved high or critical dependency advisories.** The compatible parent
upgrades were already present when this verification began; no additional
dependency changes or major-version upgrades were needed. This report completes
the dependency tracing, license review, and verification of those existing fixes.
It does not authorize publishing or certify other launch requirements.

| Scanner | Status | Critical | High | Moderate | Low |
| --- | --- | ---: | ---: | ---: | ---: |
| Dependency audit (OSV) | Completed | 0 | 0 | 0 | 1 |
| Static analysis | Completed, not incomplete | 0 | 0 | 0 | 0 |
| Privacy/security dataflow | Completed | 0 | 0 | 0 | 0 |

The remaining low finding is `GHSA-474x-hrwr-fgx4` /
`CVE-2026-126066`: quadratic CPU consumption in `fast-xml-parser@5.11.0`
when parsing unterminated stop-node tags with the non-default `stopNodes` option.
The audit identifies `5.12.0` as the first fixed version.
Both the API server and scripts receive it through `@google-cloud/storage@8.4.0`.
This is disclosed, not suppressed, and is outside the high/critical remediation
target. The scan is a point-in-time result, not a guarantee against future
advisories.

## Original dependency paths and their resolution

Historical paths were reconstructed from the lockfile immediately before commit
`abf5e0d` (the parent-dependency upgrade), including every workspace importer.
Equivalent paths through multiple Orval generators are collapsed below.

| Original affected package | Direct dependency and workspace | Historical path | Current resolution |
| --- | --- | --- | --- |
| `brace-expansion@5.0.8` | `orval@8.23.0`, `lib/api-spec` | Orval directly, or through `@orval/*` → `@orval/core`, pulls `typedoc@0.28.20` → `minimatch@10.2.5` → brace-expansion. Orval's TypeDoc plugins also lead to that same chain. | `orval@8.46.0` removes the TypeDoc/minimatch chain; no brace-expansion package remains in the lockfile. |
| `fast-uri@3.1.4` | `orval@8.23.0`, `lib/api-spec` | `@scalar/openapi-parser@0.28.10` → `ajv@8.20.0` → fast-uri, including AJV through `ajv-draft-04` and `ajv-formats`. | `orval@8.46.0` → Scalar parser/validator → AJV → `fast-uri@3.1.9`. |
| `js-yaml@4.3.0` | `orval@8.23.0`, `lib/api-spec` | Orval → js-yaml. | `orval@8.46.0` → `js-yaml@4.3.2`. |
| `uuid@9.0.1` | `@google-cloud/storage@8.0.1`, `artifacts/api-server`; `@google-cloud/storage@7.22.0`, `scripts` | Storage → `gaxios@6.7.1` → uuid, also via `google-auth-library@9.15.1` and its `gcp-metadata`/`gtoken` dependencies. Scripts additionally pulled `teeny-request@9.0.0` directly and through `retry-request@7.0.2` → uuid. | Both workspaces resolve `@google-cloud/storage@8.4.0`; no uuid package remains in the lockfile. |

The API manifest pins storage to `8.4.0`; scripts declares `^8.4.0` and locks
`8.4.0`. The storage and teeny-request lifecycle patches remain applied and their
real-SDK transport regression tests pass. Do not upgrade those parents blindly
just to replace an already-fixed dependency path.

## Firewall and install integrity

- `pnpm install --frozen-lockfile` succeeded without changing the lockfile.
- The existing registry/firewall configuration was not changed or bypassed.
- The one-day `minimumReleaseAge: 1440` policy and its existing exclusions were
  preserved; no new exclusions, advisory ignores, or security overrides were added.
- No packages were downloaded manually and no lifecycle-script allowlist was
  expanded. pnpm reported that the existing `@clerk/shared@3.47.8` build script
  remained ignored.

## License review

Ran `pnpm licenses list --json` over the installed workspace graph and matched
every new package/version in the current lockfile against the pre-upgrade
lockfile. This includes the broader dependency refresh that accompanied the
original parent upgrades, rather than reviewing only the two direct parents.

All **56 added or changed package/version entries** had declared license
metadata. None were missing, unknown, unlicensed, or newly copyleft.
The license expressions were MIT (49), Apache-2.0 (2), BSD-3-Clause (3),
ISC (1), and `(MIT OR CC0-1.0)` (1).

| Declared license | Added or changed package/version entries |
| --- | --- |
| MIT | `@esbuild/linux-x64@0.28.1`; `@orval/angular@8.46.0`; `@orval/axios@8.46.0`; `@orval/core@8.46.0`; `@orval/effect@8.46.0`; `@orval/fetch@8.46.0`; `@orval/hono@8.46.0`; `@orval/mcp@8.46.0`; `@orval/mock@8.46.0`; `@orval/pinia-colada@8.46.0`; `@orval/query@8.46.0`; `@orval/solid-start@8.46.0`; `@orval/swr@8.46.0`; `@orval/zod@8.46.0`; `@scalar/helpers@0.16.4`; `@scalar/json-magic@0.16.1`; `@scalar/json-magic@0.17.0`; `@scalar/json-schema-validator@0.1.17`; `@scalar/openapi-parser@0.29.19`; `@scalar/openapi-types@0.9.8`; `@scalar/openapi-upgrader@0.4.6`; `@scalar/openapi-validator@0.1.17`; `@scalar/types@0.26.0`; `acorn@8.19.0`; `body-parser@2.4.0`; `content-disposition@2.0.1`; `content-type@2.1.0`; `esbuild@0.28.1`; `express-rate-limit@8.7.3`; `express@5.3.0`; `fast-copy@4.3.1`; `get-tsconfig@4.14.3`; `globals@17.14.0`; `ip-address@10.7.5`; `js-yaml@4.3.2`; `nanoid@3.3.20`; `nanoid@5.1.16`; `orval@8.46.0`; `pino-pretty@13.2.0`; `postcss-selector-parser@6.1.5`; `proxy-addr@2.0.8`; `sonic-boom@5.0.2`; `tagged-tag@1.0.0`; `tsx@4.23.15`; `undici@7.30.1`; `undici@8.12.3`; `vite@7.3.7`; `zod@4.6.6`; `zod@4.6.7` |
| Apache-2.0 | `@google-cloud/storage@8.4.0`; `typescript@6.0.3` |
| BSD-3-Clause | `fast-uri@3.1.9`; `qs@6.17.1`; `source-map-js@1.2.2` |
| ISC | `yaml@2.9.1` |
| MIT OR CC0-1.0 | `type-fest@5.10.0` |

This is a review of package-declared licenses, not a legal opinion. Preserve
upstream license and notice files when redistributing dependencies.

## Project verification

- Full `pnpm run typecheck` passed, including composite libraries, all four
  artifacts, and scripts.
- `pnpm -r --if-present test` passed: **85 tests, zero failures or skips**,
  including the real installed storage SDK's concurrent ranged reads,
  cancellation, truncation, and backpressure checks.
- All four artifact builds passed using their configured non-secret routing
  values:

  ```sh
  pnpm --filter @workspace/api-server build
  PORT=23784 BASE_PATH=/ pnpm --filter @workspace/portal-hchcusa build
  PORT=24018 BASE_PATH=/hchc-etm-portal-video/ pnpm --filter @workspace/hchc-etm-portal-video build
  PORT=8081 BASE_PATH=/__mockup pnpm --filter @workspace/mockup-sandbox build
  ```

- A bare root `pnpm run build` passed its full typecheck phase but could not
  build the Vite artifacts without workflow-provided `PORT` and `BASE_PATH`.
  The explicit per-artifact builds above verified all build targets without
  weakening configuration validation.
- Portal build warnings about Zod pure-comment annotations and a large output
  chunk, plus API bundle-size warnings, were non-fatal.
- All three platform security scanners completed successfully with the results
  shown above. No authenticated browser flow was changed, so no additional
  sign-in or data-mutating browser tests were needed.
- The managed API and portal workflows started successfully. The proxied
  `/api/healthz` returned `{"status":"ok"}`, and a preview screenshot confirmed
  that the public landing page rendered. No startup errors were observed;
  normal development-key and browser graphics warnings remain.

No publishing was performed.
