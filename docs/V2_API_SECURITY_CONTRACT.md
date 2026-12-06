# SignedChange V2: API security contract

Created in Phase 1 (owner brief t338u, 6 Dec 2026, WAT). This file is the reference for every later phase. A change to anything here needs SC Gatekeeper review and the coordinator's sign-off on `worker/src/index.js`.

## 1. Credentials (one architecture, two legacy-compatible transports)

| Credential | Header | Resolved by | Lifetime |
|---|---|---|---|
| Session (email/password or OAuth) | `Authorization: Bearer v2s.<sid>.<secret>` | `accounts.js readSession` | 14 days sliding; **absolute cap 90 days from creation** (Phase 1); revocable (logout, session revoke, password reset, eviction from the newest-20 index) |
| Legacy bearer key | `Authorization: Bearer <acctId>.<key>` | `docs.js auth` | No expiry (GAP-BK-EXP-1); retired by claim. **Integration candidate:** refused (treated as an invalid key) when the account record has `retiredInto` (SEC-27); claim also deletes `kh` on the retired record |
| Signing link | `d` + `t` in the request (the link fragment) | `loadSignable` (`signHash`) | Until signed, declined, cancelled or expired (14 days) |
| View link | `v` on `/doc/pdf`, `/doc/status` | `canReadDoc` (`viewHash`) | Document lifetime |
| Ops staff | `Cf-Access-Jwt-Assertion` (Cloudflare Access) | `ops/auth.js` | Access policy; `sessions_valid_after` |

Rules:
- The router resolves the principal **once**, as session first and key second (index.js, `/doc/*` and `/account/*` block). Handlers that need the caller receive that principal. They must not re-parse the header with only one of the two resolvers (SEC-01).
- No API credential is ever carried in a cookie. The only cookie is `__Host-sc_oauth`: a short-lived OAuth browser binding with no authority on its own (SEC-04). In the integration candidate it is set by the Worker on a top-level navigation to its own origin, so it also works when the site and the API are on different origins (SEC-29 / Inspector F1).
- CORS reflects only the exact `SITE_ORIGIN`, with methods `GET, POST, OPTIONS` and headers `Content-Type, Authorization`.
- Secrets (passwords, keys, session secrets, verify/reset tokens, OAuth bind values) are stored only as hashes. They are never logged and never returned after issue.

## 2. Authorisation rules

- Owner-only actions are decided on the server from `doc.acct` / the coordinator's `life.owner`. Hidden UI is never the control. Non-owners get `404 Not found.`, so the existence of a document is not revealed.
- Invited signers act only with the link token, and need no account.
- Claim (`POST /account/claim`) needs a session with a verified email. It is refused with `409 claim-would-strand` if the signed-in account already owns documents or Pro (SEC-06).
- **Integration candidate:** claim from a signed-in account with no password hash (provider-only) is refused with `409 claim-oauth-only`; nothing moves and the key keeps working (MIG-01 / SEC-24 interim; the provider-copy fix is owner decision D1).
- **Integration candidate (behaviour change, SEC-30):** a cold OAuth sign-in whose verified provider email matches an existing password account (verified or not) links the provider to that account, **clears its password fields and revokes all its sessions**. Linking while already signed in keeps the password.
- **Integration candidate (SEC-28):** `/account/new`, `/account/register` and `/account/forgot` refuse a foreign or `null` `Origin` (403 `Request rejected.`) and any Content-Type other than `application/json` (415 `Unsupported request.`). A POST with neither body nor Content-Type is allowed (bare `/account/new`). Allowed origins: `SITE_ORIGIN` exactly, plus https entries of `OAUTH_ALLOWED_ORIGINS`; a missing `Origin` is allowed.
- Anonymous creation (B5) is **still allowed** at this baseline. The enforcement contract is in `V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` §6.

## 3. OAuth flow contract

1. `GET /account/oauth/<provider>/start[?return=<url>][&n=<one-time value>]` returns a 302, or `{ok, url}` for JSON callers. **Integration candidate:** `return` must be an allow-listed site origin (`SITE_ORIGIN` / `OAUTH_ALLOWED_ORIGINS`, https only, no credentials) with path `/app.html`, no query, and hash empty or `#account`; otherwise `400`. Missing `return` defaults to `SITE_ORIGIN/app.html#account`. It is stored in the state row. The callback `redirect_uri` origin must be an allowed origin, a configured `WORKER_ORIGIN`/`API_ORIGIN`, or a `*.workers.dev` host serving the Worker. Both set `__Host-sc_oauth` (Secure, HttpOnly, SameSite=None, 10 minutes) on real-provider flows. The state row stores the hash of that value.
2. `GET|POST /account/oauth/<provider>/callback`: the state is single-use. The callback is refused unless the binding cookie matches (when the state was bound), the origin and redirect are allow-listed, the PKCE exchange succeeds, the ID token is valid (signature, issuer, audience, expiry, nonce), and linking is safe.
3. The HTML completion page loads `GET /account/oauth/done.js` (same origin, `text/javascript`, `nosniff`). It writes only a `v2s.`-shaped session to `localStorage`. There is no inline script, so it works under `script-src 'self'`.
4. **Integration candidate (split origin):** if the stored `return` is on another origin than the Worker, `done.js` re-checks it (http/https, no credentials, `/app.html`, no query) and navigates to `<return>#session=<v2s token>&n=<one-time value>`. The one-time value `n` is generated by the starting tab (18 random bytes), sent as `&n=` on `/start` (the Worker accepts only `^[\w-]{16,64}$`, otherwise 400), stored in the state row as `hn` and echoed only on the cross-origin fragment. `site/app.js` stores `{t, n}` in `sessionStorage` key `sc_oauth_pending` when it starts Google sign-in, **reads and removes it on every page load**, and accepts the fragment only if `n` equals the stored value and `t` is less than 10 minutes old; the marker is therefore single use. On the same-origin path `done.js` also clears the marker. A `#session=` link without a matching marker and value is discarded (login-CSRF guard, INT-1 / S2-F1). Tested locally in headless Chrome against the local harness; not verified on a real preview or production split origin.

## 4. Error shapes

| Situation | Status | Body |
|---|---|---|
| Not signed in / bad credential | 401 | `{ok:false, error:'auth'}` |
| Not owner / unknown id | 404 | `{ok:false, error:'Not found.'}` |
| Rate limited | 429 | `{ok:false, error:'Too many …'}`. **Candidate:** every account and doc 429 carries `Retry-After` (bucket reset; 60 for auth-failure limits; seconds to the UTC day rollover for the `/account/new` daily cap). `/redeem`, `/verify`, `/check` are unchanged (payments area) |
| Claim would strand data | 409 | `{ok:false, error:'claim-would-strand', message}` |
| Claim from a provider-only account (candidate) | 409 | `{ok:false, error:'claim-oauth-only', message}` |
| Non-object JSON body on login, register, forgot, reset, verify, claim (candidate, DEF-1) | 400 | `{ok:false, error:'Bad request.'}` |
| Foreign / `null` Origin on unauthenticated POST (candidate, SEC-28) | 403 | `{ok:false, error:'Request rejected.'}` |
| Wrong Content-Type on unauthenticated POST (candidate, SEC-28) | 415 | `{ok:false, error:'Unsupported request.'}` |
| OAuth start with a non-allow-listed `return` or a malformed `n` (candidate) | 400 | generic rejection |
| Unexpected server exception | 500 | `{ok:false, error:'Something went wrong on our side. Please try again.'}` with CORS headers. Only the error class name is logged (SEC-08) |
| Coordinator unavailable | 503 | Existing lifecycle messages (unchanged) |

Bodies never contain stack traces, exception text, tokens or secrets.
Known exception: `/account/paypal-sub` (SEC-15, deferred to Phase 6).

## 5. Rate limits

See `V2_PHASE1_IMPLEMENTATION_REPORT.md` §6 for the full route table. Summary:
- In-memory limits are **per Worker isolate**, not global.
- Account minting, free-document allowance and invitation caps are counted globally in the `GIFT_LOCK` Durable Object.

Integration candidate additions (`/workspace/p1-integration`, local tests only, not deployed):
- `worker/src/ratelimit.js` `createLimiter` replaces the inline limiter: IPv6 callers are bucketed by /64; overflow evicts expired buckets first and keeps blocked ones (no clear-all).
- `POST /account/login`: **10 attempts per email per 15 minutes**, counted globally in the existing `GIFT_LOCK` Durable Object (`rl:login:<sha256(email)>:<window>`); refunded on a 200; per-isolate fallback if the DO call fails. Trade-off for the owner: anyone can lock an email out of login for up to 15 minutes.
- `POST /account/forgot`: **3 per email per hour** (same DO, counted for unknown emails too).
- Confirm/reset mail: at most **5 per email per hour** (`rl:mail:` row in `PAYMENTS`, accounts.js `takeMailSlot`).
- Bearer failures: the credential is resolved first; a bad credential counts `af:<ip>` (8/min, then 429) and `afh:<ip>` (60/min hard ceiling, refused before any lookup). A valid credential is not blocked by `af:` (DEF-2).
- No new binding, namespace, database or external service. Full table: SC Admin `limit-table.md` (phase1-team/ratelimit-api/).
