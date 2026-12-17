# HTTP security rollout

## Serving and headers

The API and portal share `scripts/http-security.mjs`. Vite adds the development
policy to Preview responses. The published portal uses its small Node static
server instead of the platform's separate static handler, so real HTTP headers
also protect HTML, SPA deep links and assets. Only compiled public files are
served; dotfiles, source files, traversal and symlinks outside that tree fail
closed. The API continues to own `/api`; no application data was moved.

The published policy blocks inline/eval scripts, plugins and foreign forms.
Clerk, Google fonts, Cloudflare's challenge and the existing YouTube carousel
have narrow source allowances. Local blob workers are permitted for Clerk's
session checks. Inline styles remain necessary for Clerk and
React components. Development alone permits inline refresh/instrumentation
scripts and Replit Preview framing; the published policy permits same-origin
framing only. HSTS excludes `includeSubDomains` to avoid affecting separately
managed services.

## Request budgets

Current budgets are per API process. Existing stricter endpoint budgets remain
in place. Scaling horizontally multiplies these in-memory allowances; these
are not an account-wide/global quota or a replacement for provider-side limits.
Before a multi-instance traffic rollout, use a shared rate-limit store if a
deployment-wide numerical ceiling is required.

| Layer | Budget |
| --- | --- |
| Every `/api` request, including Clerk proxy | 600 per minute per network |
| Clerk non-read requests other than session refresh | 30 per 10 minutes per network |
| Clerk session-token refresh | 120 per 5 minutes per network |
| Application mutations | 60 per minute per verified Clerk user, network for anonymous callers |
| Provider summary reads | 30 per minute per verified Clerk user |

Denied requests return JSON with 429, `Retry-After` and standard rate-limit
headers. These checks precede paid/downstream work. API JSON is capped at
100 KiB and form bodies at 32 KiB/100 parameters; existing raw upload streaming
and file-specific size limits are unchanged. Static public asset requests do
not consume API budgets.

Replit ingress is the **one trusted reverse-proxy hop**. The key uses Express's
rightmost trusted client address with IPv6 /56 grouping, not the leftmost
caller-controlled `X-Forwarded-For`, `Forwarded`, `X-Real-IP` or submitted
account IDs. Clerk receives that same interpreted address. Production service
ports must remain private behind ingress; exposing them directly would invalidate
this topology. Verify the real edge preserves this append/overwrite assumption
when changing hosts/proxies.

## MFA gate

Headers and request limits **do not enable or require Clerk MFA**. Managed
Clerk MFA methods and enforcement must be configured through the supported
dashboard with authorized access, separately for the intended environment.
Verify enrollment/recovery and an actual second-factor challenge, not just an
enabled method or a roster flag. Do not disable authentication, bypass the
managed dashboard or alter existing identities to work around missing access.

This security stage must remain open while required ETM/Admin MFA cannot be
configured and verified. The office-provisioning and push stages must not advance.
Publishing was not performed as part of this change.

## Checks

Run the API tests/typecheck and `node --test scripts/portal-server.test.mjs`.
Build the portal using its managed `PORT` and `BASE_PATH` settings, then verify
the real sign-in flow, page/API headers and ingress interpretation. Published
behavior still needs confirmation after an authorized publish; Preview is not
evidence about the currently live revision.
