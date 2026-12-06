# SignedChange V2: API security contract

Created in Phase 1 (owner brief t338u, 6 Dec 2026, WAT). This file is the reference for every later phase. A change to anything here needs SC Gatekeeper review and the coordinator's sign-off on `worker/src/index.js`.

## 1. Credentials (one architecture, two legacy-compatible transports)

| Credential | Header | Resolved by | Lifetime |
|---|---|---|---|
| Session (email/password or OAuth) | `Authorization: Bearer v2s.<sid>.<secret>` | `accounts.js readSession` | 14 days sliding; **absolute cap 90 days from creation** (Phase 1); revocable (logout, session revoke, password reset, eviction from the newest-20 index) |
| Legacy bearer key | `Authorization: Bearer <acctId>.<key>` | `docs.js auth` | No expiry (GAP-BK-EXP-1); retired by claim |
| Signing link | `d` + `t` in the request (the link fragment) | `loadSignable` (`signHash`) | Until signed, declined, cancelled or expired (14 days) |
| View link | `v` on `/doc/pdf`, `/doc/status` | `canReadDoc` (`viewHash`) | Document lifetime |
| Ops staff | `Cf-Access-Jwt-Assertion` (Cloudflare Access) | `ops/auth.js` | Access policy; `sessions_valid_after` |

Rules:
- The router resolves the principal **once**, as session first and key second (index.js, `/doc/*` and `/account/*` block). Handlers that need the caller receive that principal. They must not re-parse the header with only one of the two resolvers (SEC-01).
- No API credential is ever carried in a cookie. The only cookie is `__Host-sc_oauth`: a short-lived OAuth browser binding with no authority on its own (SEC-04).
- CORS reflects only the exact `SITE_ORIGIN`, with methods `GET, POST, OPTIONS` and headers `Content-Type, Authorization`.
- Secrets (passwords, keys, session secrets, verify/reset tokens, OAuth bind values) are stored only as hashes. They are never logged and never returned after issue.

## 2. Authorisation rules

- Owner-only actions are decided on the server from `doc.acct` / the coordinator's `life.owner`. Hidden UI is never the control. Non-owners get `404 Not found.`, so the existence of a document is not revealed.
- Invited signers act only with the link token, and need no account.
- Claim (`POST /account/claim`) needs a session with a verified email. It is refused with `409 claim-would-strand` if the signed-in account already owns documents or Pro (SEC-06).
- Anonymous creation (B5) is **still allowed** at this baseline. The enforcement contract is in `V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` §6.

## 3. OAuth flow contract

1. `GET /account/oauth/<provider>/start` returns a 302, or `{ok, url}` for JSON callers. Both set `__Host-sc_oauth` (Secure, HttpOnly, SameSite=None, 10 minutes) on real-provider flows. The state row stores the hash of that value.
2. `GET|POST /account/oauth/<provider>/callback`: the state is single-use. The callback is refused unless the binding cookie matches (when the state was bound), the origin and redirect are allow-listed, the PKCE exchange succeeds, the ID token is valid (signature, issuer, audience, expiry, nonce), and linking is safe.
3. The HTML completion page loads `GET /account/oauth/done.js` (same origin, `text/javascript`, `nosniff`). It writes only a `v2s.`-shaped session to `localStorage`. There is no inline script, so it works under `script-src 'self'`.

## 4. Error shapes

| Situation | Status | Body |
|---|---|---|
| Not signed in / bad credential | 401 | `{ok:false, error:'auth'}` |
| Not owner / unknown id | 404 | `{ok:false, error:'Not found.'}` |
| Rate limited | 429 | `{ok:false, error:'Too many …'}`, with `Retry-After` on the hybrid limiter |
| Claim would strand data | 409 | `{ok:false, error:'claim-would-strand', message}` |
| Unexpected server exception | 500 | `{ok:false, error:'Something went wrong on our side. Please try again.'}` with CORS headers. Only the error class name is logged (SEC-08) |
| Coordinator unavailable | 503 | Existing lifecycle messages (unchanged) |

Bodies never contain stack traces, exception text, tokens or secrets.
Known exception: `/account/paypal-sub` (SEC-15, deferred to Phase 6).

## 5. Rate limits

See `V2_PHASE1_IMPLEMENTATION_REPORT.md` §6 for the full route table. Summary:
- In-memory limits are **per Worker isolate**, not global.
- Account minting, free-document allowance and invitation caps are counted globally in the `GIFT_LOCK` Durable Object.
