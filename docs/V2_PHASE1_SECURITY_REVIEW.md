# SignedChange V2: Phase 1 independent security review

Scope: owner brief t338u, section 2A. Baseline is branch `Gabii2178-patch-1` at `9a8088ff2f4fdddae4bce149eae93582f1283788`. Reviewer: Grok Bot, acting as the Phase 1 backend implementer under SC Gatekeeper's lead (6 Dec 2026, WAT).
**SC Inspector independent review: PENDING.** This document is the implementer's own review. It is not the independent review the spec requires (Part XI 11.2, Phase 1 gate).

Rules applied:
- Every finding cites code at 9a8088f as `file:line` plus the function. Some findings also cite a test run on the baseline or a live read-only GET.
- Where evidence is indirect, the finding says so.
- No finding is claimed without evidence.

Severity scale:
- **High**: breaks a security or ownership guarantee, or locks real users out of their own data.
- **Medium**: an exploitable weakness that needs some precondition.
- **Low**: defence in depth, or a narrow leak.
- **Info**: reviewed and acceptable, recorded so it is not re-audited.

## 1. Summary

| ID | Severity | Area | Title | Phase 1 outcome |
|---|---|---|---|---|
| SEC-01 | High | Authorisation / sessions | Email/OAuth session owners refused on their own PDF and status; valid sessions counted as failed logins | Fixed, tested |
| SEC-07 | High | OAuth / CSP | OAuth completion page relies on an inline script that the preview CSP blocks | Fixed, tested (offline) |
| SEC-02 | Medium | Sessions | Sessions pushed out of the 20-entry index stay valid but cannot be listed, revoked or killed by password reset | Fixed, tested |
| SEC-04 | Medium | OAuth / CSRF | OAuth `state` not bound to the browser (login CSRF) | Fixed, tested (negative paths) |
| SEC-06 | Medium | Ownership / migration | Claiming a legacy key can strand the signed-in account's own documents or Pro | Fixed, tested |
| SEC-09 | Medium | Authorisation | Anonymous document creation through `/account/new` keys (baseline B5) | Not changed (Phase 2/4); contract written |
| SEC-10 | Medium | Tokens | Legacy bearer keys never expire and cannot be revoked server-side | Not changed; design written |
| SEC-11 | Medium | Abuse resistance | Rate limits are per isolate; no per-account login throttle; limiter map clears wholesale | Documented; shared design assessed |
| SEC-03 | Low | Sessions | No absolute session lifetime: sliding renewal can extend a session forever | Fixed, tested |
| SEC-05 | Low | Enumeration | Unknown-email login skips PBKDF2 (timing reveals registered emails) | Fixed, tested |
| SEC-08 | Low | Error handling | Unhandled exceptions return the platform's HTML error page (no JSON, no CORS) | Fixed, tested |
| SEC-12 | Low | Password hashing | PBKDF2-SHA256 at 100,000 iterations and no hash version field | Outstanding (needs a runtime check) |
| SEC-13 | Low | Token storage | Session and bearer keys live in `localStorage` | Outstanding (CSP-dependent) |
| SEC-14 | Low | Token single use | KV eventual consistency weakens single use and revocation for up to about 60 s | Outstanding |
| SEC-15 | Low | Error leakage | `/account/paypal-sub` returns a fragment of the exception text | Deferred to Phase 6 (payments excluded) |
| SEC-22 | Low | Enumeration | Register and forgot-password take visibly different time for known and unknown emails | Outstanding |
| SEC-23 | Low | Passwords | Length-only password policy (10–200), no breached-password check | Outstanding (Phase 2) |
| SEC-16 | Info | Logging | Coordinator warnings log up to 200 chars of error text; no token or secret paths found | Acceptable |
| SEC-17 | Info | CSRF / Origin | API uses Authorization bearer headers, not cookies, and CORS allows only `SITE_ORIGIN` | Acceptable |
| SEC-18 | Info | OAuth | State single use, PKCE S256, nonce, issuer/audience, origin allow-list, verified-email linking | Acceptable (+SEC-04, SEC-07) |
| SEC-19 | Info | Ops Console | Deny by default, Access JWT, staff row per request, revocation by `sessions_valid_after` | Acceptable (not reachable on preview) |
| SEC-20 | Info | Webhooks | IPN postback and REST signature verification, amount/currency/receiver checks, idempotency | Acceptable (payments unchanged) |
| SEC-21 | Info | Document ownership | Owner checks enforced server-side in the coordinator Durable Object and KV paths | Acceptable; corrects Phase 0 B13 |

Counts:
- All findings: High 2, Medium 6, Low 9, Info 6.
- Fixed in Phase 1: 8 (SEC-01 to SEC-08).
- Deferred to a named later phase: 3 (SEC-09, SEC-10, SEC-15).
- Outstanding: 6 (SEC-11, SEC-12, SEC-13, SEC-14, SEC-22, SEC-23).

## 2. Findings in detail

### SEC-01 (High): session principals refused by owner PDF/status

- **Evidence:**
  - At 9a8088f, `worker/src/docs.js` `canReadDoc` (1203-1207) resolves the owner with `auth()` (1206). `auth()` parses only legacy bearer keys of the form `<id>.<key>` (docs.js:32-42). `blockedAuth` (43-48) feeds the same `auth()` result into `noteAuthFailure`.
  - `pdfResponse` (1304) and `docStatus` (1316, 1323) use both of these.
  - The router has already resolved session-or-key into `principal` (index.js:236-243), but did not pass it on.
  - `site/app.js:146` sends `Bearer v2s.…` when a session exists.
  - **Test on baseline** (new suite, see `phase1-security-on-baseline.log`): the session owner gets **404** on own PDF and status. Twelve status polls returned `404,429`, so the valid session was counted as a failed login.
- **Impact:** email- or Google-signed-in owners cannot download their own PDF, cannot poll status (including the "confirming" poll in app.js:288), and can lock their IP out for a minute. Accounts reached by a legacy key are unaffected.
- **Remediation:**
  - The router now passes `principal` to `pdfResponse`/`docStatus`.
  - `canReadDoc` and `blockedAuth` use it when given.
  - The router's own `af:` auth-failure bucket still applies to bad bearer values.

### SEC-07 (High): OAuth completion page blocked by the preview CSP

- **Evidence:**
  - `worker/src/oauth.js` `doneHtml` (113-116) returns a page whose only logic is an inline `<script>` that writes the session to `localStorage`.
  - `worker/src/preview-entry.js:26-27` defines `script-src 'self'` with no `'unsafe-inline'`, and lines 79-81 apply it to every `/account/*` response.
  - Live read-only GET on 6 Dec 2026 (WAT): `/account/oauth/providers` on `signedchange-v2-preview` carries `content-security-policy: default-src 'self'; script-src 'self'; …`.
- **Impact:** after a successful Google sign-in on the preview, the account is created or linked on the server, but the browser is never signed in. The page stays on "Signing you in."
- **Limits of the evidence:** this follows from standard CSP behaviour and the live header. It was **not** reproduced with a real Google login, because the brief forbids logins. Phase 0 matrix row A-05 (Google login "DEPLOYED") is corrected in the gap register.
- **Remediation:**
  - The completion page carries the session in a `data-session` attribute (HTML-escaped) and loads same-origin `/account/oauth/done.js`.
  - `done.js` accepts only a `v2s.<id>.<secret>`-shaped value and is served as `text/javascript` with `nosniff`.
  - No CSP relaxation was needed.

### SEC-02 (Medium): evicted sessions stay alive and invisible

- **Evidence:** `accounts.js` `createSession` keeps only `ix.slice(-20)` (142). `claim` does the same (292). `revokeAll` (212), `sessions` and `revokeSession` walk only that index. `readSession` (146-163) does not consult the index, and sliding renewal (156-159) keeps a used session alive.
- **Test on baseline:** after 22 logins, sessions #1 and #2 still answered **200**. After a password reset, some sessions still answered **200**.
- **Impact:** someone who signed in more than 20 times ago keeps a working session that the user cannot see or revoke. "Reset password signs out other sessions" is not true for those sessions.
- **Remediation:** `trimSessionIndex` revokes every session that falls out of the newest-20 index (`revokedReason: 'evicted'`). It is used by both `createSession` and `claim`.

### SEC-04 (Medium): OAuth login CSRF

- **Evidence:** `oauth.js` `start` (157-187) stores the state row keyed only by the state value. `callback` (375-408) accepts any browser that presents a valid `state` and `code`. Nothing ties the state to the browser that began the flow.
- **Impact:** an attacker completes Google sign-in with their own Google account, stops before the callback, and sends the callback URL to a victim. The victim's browser is then signed into the attacker's SignedChange account, and documents the victim creates are readable by the attacker.
- **Remediation:**
  - `start` (real-provider path only) sets `__Host-sc_oauth=<random>; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=None` on both the 302 and the JSON start that the app uses. It stores only `sha256('oauth-bind-v1:'+value)` in the state row.
  - `callback` refuses a bound state unless the same cookie is presented. The state is spent either way.
  - `SameSite=None` is required because Apple's `form_post` callback is a cross-site POST.
  - Fixture (local-test) states are unbound.
  - Assumption (already made by `doneHtml`): the OAuth routes and `/app.html` share one origin.
- **Test limit:** the success path with a correct cookie needs a real provider token exchange, so it is unit-tested through the pure helpers only. The refusal paths are exercised end to end.

### SEC-06 (Medium): claim can strand the signed-in account's data

- **Evidence:** `accounts.js` `claim` (261-298) copies credentials onto the legacy record, then sets `current.retiredInto` (281) and moves the session. `readSession` refuses retired accounts (162). Documents indexed under `adoc:<current id>:` and a `pro` on the current record are not moved.
- **Impact:** a user who created documents (or bought Pro) while signed in by email, and then claims an old key, loses access to everything the email account owned.
- **Remediation:** `claim` now refuses with 409 `claim-would-strand` and changes nothing when the signed-in account owns any `adoc:` entry or a `pro` field (`ownsData`). A proper merge belongs to the Phase 2 migration (design §5).

### SEC-09 (Medium): anonymous document creation (baseline B5)

- **Evidence:**
  - index.js:246 `/account/new` mints an anonymous key, with no credential required and limited only by a global Durable Object counter of 5 per IP-hash per day (docs.js:13, 49-56).
  - index.js:265-268 then accepts any principal for `/doc/create` (280), `/doc/draft` and `/doc/send`.
- **Impact:** this contradicts spec 4.4 and acceptance gate B ("Unauthenticated document creation is blocked").
- **Remediation:** deliberately not changed in Phase 1. The brief says not to change the account-creation journey or strand legacy users. The boundary and the Phase 2/4 contract are in `V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` §6.

### SEC-10 (Medium): legacy bearer keys never expire

- **Evidence:** `docs.js` `auth` (32-42) accepts `acct.kh` indefinitely. The only server-side revocation is deleting `kh` during claim (accounts.js:277). Already registered as GAP-BK-EXP-1.
- **Remediation:** design §4 (expiry and revocation after claim or link, with no data movement). Not implemented in Phase 1.

### SEC-11 (Medium): rate limiting and abuse resistance

- **Evidence:**
  - `index.js` `hits` Map (10-19): per isolate, cleared in full at 5,000 keys (17).
  - Login is limited only to 8 per minute per IP per isolate (index.js:258 at baseline numbering). There is no per-account or per-email failure counter.
- **Impact:** distributed password guessing against one account is limited only by PBKDF2 cost. A flood of distinct keys resets every bucket in that isolate.
- **Remediation:** see the route inventory and shared-mechanism assessment in `V2_PHASE1_IMPLEMENTATION_REPORT.md` §6. No new binding was added.

### SEC-03 (Low): no absolute session lifetime

- **Evidence:** `readSession` renews `exp` to now + 14 days whenever under 7 days remain (156-159), without bound.
- **Remediation:** `SESSION_MAX_AGE_MS` = 90 days from `created`. Renewal is capped at that age, and older sessions are refused.

### SEC-05 (Low): login timing enumeration

- **Evidence:** `login` (123): when no account exists, `passwordOk` is never reached, so no PBKDF2 runs.
- **Baseline test:** wrong-password logins averaged about 15 ms; unknown-email logins about 2 ms.
- **Remediation:** `passwordOk` runs the same PBKDF2 against a fixed dummy record when there is no stored hash. Error bodies were already identical.

### SEC-08 (Low): unhandled exceptions

- **Evidence:** the `export default { fetch }` in index.js had no try/catch.
- **Baseline test:** a missing Durable Object binding returns the platform 500 without the JSON body or the CORS header.
- **Remediation:** a wrapper returns `{ok:false,error:'Something went wrong on our side. Please try again.'}` with CORS headers, and logs only the error class name.

### SEC-12 (Low): password hashing configuration

- **Evidence:** `accounts.js:10` `ITER = 100000`, PBKDF2-SHA256, 16-byte random salt, 256-bit output, constant-time compare (26-34). There is no algorithm or iteration field on the record.
- **Notes:**
  - OWASP currently recommends 600,000 iterations for PBKDF2-SHA256.
  - The hosted Workers runtime is widely reported to reject more than 100,000 iterations. **Local workerd accepted 600,000 in this review** (box test), so the hosted limit is unverified.
- **Recommendation:**
  - Add a hash-version field (`hv`) and re-hash on next login.
  - Confirm the hosted limit on the preview before choosing the target.

### SEC-13 (Low): tokens in localStorage

- **Evidence:** `site/app.js:145-146` reads `sc_session` and the key pair from `localStorage`. Any XSS on the app origin could read them.
- **Mitigation present:** the preview CSP `script-src 'self'` (preview-entry.js:26).
- **Recommendation:** keep an equivalent CSP on every V2 origin. HttpOnly-cookie sessions would be a second auth transport, so they are not proposed.

### SEC-14 (Low): eventual consistency of single-use and revocation

- **Evidence:** `verify` (174), `reset` and the OAuth state (`oauth.js:387`) delete a KV key to enforce single use. `logout`/`revokeSession` write `revoked:true` to KV. Workers KV reads can be stale at other locations for up to about 60 s.
- **Recommendation:** accept, and document it in user-facing session copy. Move to a Durable Object only if Inspector judges the window material.

### SEC-15 (Low): exception text returned by `/account/paypal-sub`

- **Evidence:** `paypal-rest.js:49` returns `code: String(e.message).slice(…)`.
- **Status:** payment code is excluded from Phase 1. Deferred to Phase 6 (billing).

### SEC-22 (Low): register and forgot timing

- **Evidence:**
  - `register` (97-114) returns early for an existing email, before PBKDF2 and the KV writes.
  - `forgot` (179-190) does token issue and mail work only for known accounts.
- **Recommendation:** do the expensive work in both branches, or move delivery to `ctx.waitUntil` (Phase 2).

### SEC-23 (Low): password policy

- **Evidence:** `passwordShape` checks only length 10–200 (accounts.js).
- **Recommendation:** Phase 2 should add a breached-password check (k-anonymity range API) behind owner approval, since it adds an external call.

### Info items (reviewed and acceptable)

- **SEC-16 logging:**
  - The only `console.*` calls in the request path are `docs.js:651` and `:1085/:1088` (coordinator 503 diagnostics; action name plus up to 200 chars of error text) and the new `sc-unhandled` (class name only).
  - Tokens are hashed before use as KV keys.
  - `observability.enabled` is false on the preview (`preview/wrangler.preview.jsonc`).
- **SEC-17 CSRF/Origin:**
  - API credentials travel only in the `Authorization` header (app.js:146). `cors()` (index.js:44-54) reflects only the exact `SITE_ORIGIN`. Browsers do not attach bearer headers cross-site, so classic CSRF does not apply.
  - The single cookie in the system is the new OAuth binding cookie (SEC-04). It carries no authority by itself.
- **SEC-18 OAuth:**
  - State is single-use (deleted before validation), with a 10-minute expiry. Redirect and origin come from an allow-list.
  - PKCE S256, nonce check, and exact issuer and audience checks (`oauth-claims.mjs`).
  - Provider tokens are never returned.
  - Auto-linking by email happens only when the provider asserts `email_verified` and the local account's email is verified (oauth.js:348-358). This is a standard trade-off that depends on the provider's verification.
- **SEC-19 Ops Console:** `ops/auth.js` `opsGate` requires all of:
  - `OPS_CONSOLE=preview-enabled`
  - `ENVIRONMENT=preview`
  - Access team and audience configured
  - an `OPS_DB` binding
  - an allow-listed, non-production host
  - no fixture flag

  Beyond the gate:
  - JWT RS256 is verified, with checks on `aud`, `iss`, `exp` and `nbf`.
  - The staff row is read on every request, and `sessions_valid_after` handles revocation.
  - `ops/roles.js` grants deny by default. No role reads agreement content, and `super_admin` cannot be assigned in-band.
  - Unreachable on the preview (no D1).
- **SEC-20 Webhooks:**
  - IPN (index.js:137-198): PayPal postback `VERIFIED`, receiver email, amount, currency and period checks, duplicate-txn idempotency, refund revocation. The `custom` account id is payer-chosen, so a payer can grant Pro to any account id; this is by design.
  - REST webhook (paypal-rest.js:59-89): `verify-webhook-signature`, then re-reads state from PayPal.
  - Disabled on the preview by preview-entry. Not modified.
- **SEC-21 Ownership:**
  - Cancel, delete, history, accept, counter and invite enforce owner identity inside the coordinator (`docs.js` `runLifecycle`, owner checks near 857-893) and the KV paths (`readDraft` 541-545, `inviteDoc` 559-566).
  - Signing needs the link token; its hash is compared server-side (`loadSignable`). Stale signing is rejected by hash (docs.js:724).
  - **Correction to Phase 0 B13:** deletion exists as `POST /doc/cancel` with `{"action":"delete"}` (docs.js `cancelDoc`).

## 3. What this review does not cover

- No dynamic scanning, fuzzing or third-party pentest.
- No real-browser or real-provider runs.
- No review of `site/*` beyond the auth calls.
- No payment-flow changes (excluded).
- SC Inspector's independent review is **PENDING**.
