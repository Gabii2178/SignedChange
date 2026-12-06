# SignedChange V2: API security contract

> **Closure correction (Phase 1 closure integrator, 6 Dec 2026, WAT).** The Phase 1 integration candidate described in this file is commit `ee8607f6f0035a32cc0d57da7c223b4846a6221e` on `Gabii2178-patch-1`. It is **pushed**, and GitHub Actions run 47600768734 passed on it. Statements below that the candidate is "uncommitted", "staged" or "not pushed" are historical. Where this banner and the body disagree, this banner and the closure reports (`docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md`, `_AUTH_RECOVERY_CLOSURE.md`, `_RATE_LIMIT_CLOSURE.md`, `_DATA_CLOSURE.md`, `_FINAL_TEST_REPORT.md`) take precedence. No status in this file is ACCEPTED.

Contract changes in the closure candidate (the body is updated in place where marked "Closure"):
- OAuth `start` accepts as `redirect_uri` origin only `SITE_ORIGIN`, `OAUTH_ALLOWED_ORIGINS` or the fixture host: the same set `callback` enforces.
- Verify and reset tokens are single use under concurrency.
- `/account/new` is capped at 5 per day per network (IPv6 /64).

| Evidence axis | State at the time of this correction |
|---|---|
| Local tests, ee8607f | 53/53 suites, 1638 counted checks, 0 fail on Node 22.23.5 and 24.22.1 (SC Admin, `docs/V2_PHASE1_FINAL_TEST_REPORT.md`) |
| Local tests, closure candidate and CI-stability follow-up | 54/54 suites on Node 22.23.5 and 24.22.1 (1667 counted checks at the closure candidate; 1668 after the follow-up, +1 deterministic SEC-05 check). See the integrator section and the "CI follow-up" section of `docs/V2_PHASE1_FINAL_TEST_REPORT.md` |
| GitHub Actions | ee8607f: run 47600768734 (`preview-guard` workflow; jobs `preview-guard`, `local-suites (22)`, `local-suites (24)`), conclusion success. Closure commit `00264a12ba2434e271684d2a9a3b33ffcf03b2bf`: run 47702507158 (`preview-guard` workflow) **FAILED**: `preview-guard` job ok; `local-suites (22)` failed `phase1-security` SEC-05 (timing); `local-suites (24)` failed `fr-render` (fixed-sleep race). Both were test-stability failures, not code regressions (see `docs/V2_PHASE1_FINAL_TEST_REPORT.md`, "CI follow-up"). The follow-up commit `20d8839` ("Phase 1 closure: CI stability fix, inspector report, doc corrections") passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`). A later docs-only commit records that result; its own CI run is not recorded in these documents |
| Mocked OAuth | Fixture IdP and mocked Google token endpoint, local Miniflare only: tested locally |
| Real Google | **NOT performed** |
| Real browser | Local headless Chrome against local Miniflare only (e.g. `site/test/oauth-handoff-browser.mjs`). No real-browser run against a deployed site |
| Preview deploy | **NOT performed** |
| Owner acceptance | **NOT given** |

Closure code changes (commit `00264a1`; CI failed on test stability, fixed in the follow-up commit; details in the "Integrator note" of each closure report):
- OAuth `start` and `callback` use one origin predicate, `isOAuthOriginAllowed`, so `start` no longer accepts any `*.workers.dev` host (L3/C1). A split-origin deployment must list the Worker origin in `OAUTH_ALLOWED_ORIGINS`.
- The SEC-30 cold auto-link is audited as `oauth-autolink` (with `passwordCleared`), and a signed-in link as `oauth-link`.
- `ownsData` also reads the durable `used:<id>` counter and fails closed (DEF-1 / F4 / MIG-03).
- The `/account/new` 5-per-day cap is keyed per IPv6 /64. `noteAuthFailure` uses the shared limiter (/64, no clear-all; still per isolate).
- Verify and reset tokens are spent atomically on the existing `GIFT_LOCK` DO before use (SEC-14).
- `eraseDoc` pages through `adoc:` (DEF-7).
- New suite: `worker/test/phase1-closure-regressions.mjs` (29 checks; 14 fail against ee8607f).
Owner decisions (B1, O1, D1-D9, L1) are in `docs/V2_PHASE1_OWNER_DECISIONS.md`, all **Awaiting owner**. The final inspector review of `00264a1`, `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`, is delivered: PASS WITH CONDITIONS.

There is no `site/done.js` file. "done.js" in Phase 1 documents means the Worker route `GET /account/oauth/done.js`, served from the `DONE_JS` constant in `worker/src/oauth.js` (`doneScript`). The S2-F1 client half is in `site/app.js`.

Line references at the closure candidate (`worker/src/`; the body of this file keeps the references of the commit it was written against):
- accounts.js: `audit` 81, `issueToken` 142, `register` 164, `login` 188, `readSession` 295, `verify` 323, `forgot` 341 (reset gate 350), `reset` 358, `revokeAll` 379, `legacyOk` 422, `ownsData` 438, `claim` 445-492 (`claim-would-strand` 460, `claim-oauth-only` 465).
- oauth.js: `isOAuthOriginAllowed` 106, `validateReturnUrl` 111, `doneHtml` 148, `DONE_JS` 156, `doneScript` 157, `start` 200, `linkIdentity` 374 (SEC-30 cold branch 403-423), `callback` 440.
- docs.js: `docsUsed` 26, `spendOnce` 35, `noteAuthFailure` 49, `auth` 52, `newAccount` 73, `grantPro` 98, `createDoc` 332, `adoc:` writes 398 and 563, `saveDraft` 516, `eraseDoc` 791, `canReadDoc` 1238, `me` 1412.
- index.js: `DOC_LIMITS` 27, `linkToken` 194, SEC-28 guard 262, `/account/new` 268, `/account/login` 280, `/account/claim` 297, `/doc/create` 303, `/doc/draft` POST 305, `/doc/send` 306.

---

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

1. `GET /account/oauth/<provider>/start[?return=<url>][&n=<one-time value>]` returns a 302, or `{ok, url}` for JSON callers. **Integration candidate:** `return` must be an allow-listed site origin (`SITE_ORIGIN` / `OAUTH_ALLOWED_ORIGINS`, https only, no credentials) with path `/app.html`, no query, and hash empty or `#account`; otherwise `400`. Missing `return` defaults to `SITE_ORIGIN/app.html#account`. It is stored in the state row. The callback `redirect_uri` origin must be an allowed origin (`SITE_ORIGIN`, `OAUTH_ALLOWED_ORIGINS`, or the fixture host). **Closure:** `start` and `callback` share one predicate (`isOAuthOriginAllowed`). The former `WORKER_ORIGIN`/`API_ORIGIN`/`*.workers.dev` allowance in `start` is removed, so a split-origin deployment lists the Worker origin in `OAUTH_ALLOWED_ORIGINS`. Both set `__Host-sc_oauth` (Secure, HttpOnly, SameSite=None, 10 minutes) on real-provider flows. The state row stores the hash of that value.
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
