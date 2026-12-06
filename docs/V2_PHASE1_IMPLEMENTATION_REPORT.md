# SignedChange V2: Phase 1 implementation report (backend and security foundation)

Owner brief: t338u (Phase 1 GO). Baseline: `Gabii2178-patch-1` at `9a8088ff2f4fdddae4bce149eae93582f1283788`, confirmed as the origin HEAD and a clean tree before any change. Prepared by Grok Bot as the single backend implementer under SC Gatekeeper's Phase 1 lead. The coordinator owns the `worker/src/index.js` integration. 6 Dec 2026, WAT.
Governing documents: `docs/V2_MASTER_SPEC.md`, `docs/V2_PHASE0_BASELINE.md`.

## Done

- **Security review:** 23 findings, each with file, function and line evidence. High 2, Medium 6, Low 9, Info 6. See `docs/V2_PHASE1_SECURITY_REVIEW.md`.
- **Fixes:** 8 minimal backend remediations, SEC-01 to SEC-08 (sections 3 and 4). Each has a security regression test in the new suite `worker/test/phase1-security.mjs` (27 checks).
- **Proof the new tests catch the bugs:** run against the unchanged 9a8088f code, the new suite **fails 17 of 27** checks. It passes 27/27 with the fixes.
- **Fast test groups**, before and after, on Node 24.22.1 and Node 22.23.5:
  - Before: 38/38 suites, 981 checks, 0 fail on both.
  - After: 39/39 suites, 1008 checks, 0 fail on both.
  - No existing check regressed. Two OAuth assertions were updated for the new completion-page markup.
- **Rate-limit inventory:** every route and limit, with its limitations, plus an assessment of a shared mechanism (section 6). No binding was added.
- **Migration, recovery and B5 design:** `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md`, including the Phase 2/4 creation contract.
- **New contract:** `docs/V2_API_SECURITY_CONTRACT.md`.
- **Registers updated:** delivery ledger and cumulative gap register (Phase 1 sections appended).

## Not done

- No deploy, merge, push, Cloudflare, KV, DO, D1, DNS, route or secret change.
- No PayPal, payment, Gemini or email change, and `MAIL_SEND_ENABLED` was not set. No pricing or Lifetime change, and no customer data touched.
- No authentication migration was performed, and the account-creation journey is unchanged. B5 is **not** enforced; it is designed only.
- No redesign. The only browser-facing change is the OAuth completion page markup (SEC-07), which has no visual change.
- No real Google login or real-browser OAuth test. SEC-07 was found from the CSP semantics and the live header, and was fixed and tested offline.
- The browser group was run only after the changes, and only on Node 24 (8/8, 429 pass).
- SC Inspector's independent review has not happened (see below).

## SC Inspector independent review: PENDING

The coordinator will obtain the review after the push. Nothing in this report claims it.

---

## 1. Findings

Full detail is in `docs/V2_PHASE1_SECURITY_REVIEW.md`.

| Severity | Count | IDs |
|---|---|---|
| High | 2 | SEC-01 (session owners refused on own PDF/status), SEC-07 (OAuth completion blocked by preview CSP) |
| Medium | 6 | SEC-02 (evicted sessions alive), SEC-04 (OAuth login CSRF), SEC-06 (claim strands data), SEC-09 (anonymous creation, B5), SEC-10 (legacy keys never expire), SEC-11 (per-isolate limits, no per-account login throttle) |
| Low | 9 | SEC-03, SEC-05, SEC-08, SEC-12, SEC-13, SEC-14, SEC-15, SEC-22, SEC-23 |
| Info | 6 | SEC-16 to SEC-21 |

Correction to Phase 0: B13 "no deletion route" is wrong. Deletion exists as `POST /doc/cancel` with `{"action":"delete"}`, owner-checked in the coordinator.

## 2. Recommendations (not implemented in Phase 1)

| ID | Recommendation | Proposed phase / owner |
|---|---|---|
| SEC-09 | Enforce authenticated creation through `CREATE_AUTH_MODE` off → warn → enforce, with legacy grandfathering (design §6) | Phase 2 (Gatekeeper) + Phase 4 (Agreements/Designer); owner approves each flip |
| SEC-10 | Key rotation endpoint; keep `khRetired` so claims can be reversed; no forced expiry without owner decision | Phase 2 |
| SEC-11 | Per-account and per-email login/forgot throttle in the existing `GIFT_LOCK` DO namespace (no new binding), with a TTL on counters | Phase 2, owner-approved plan |
| SEC-12 | Add a hash-version field and re-hash on login. Verify the hosted Workers PBKDF2 iteration limit on the preview first | Phase 2 |
| SEC-13 | Keep `script-src 'self'` CSP on every origin that serves V2 | Phase 3/8 |
| SEC-14 | Accept and document KV propagation for revocation and single use; DO only if Inspector requires it | Inspector decision |
| SEC-15 | Stop returning exception text from `/account/paypal-sub` | Phase 6 (billing) |
| SEC-22 | Equal work for known and unknown emails in register and forgot (or `waitUntil`) | Phase 2 |
| SEC-23 | Breached-password check (owner approval for the external call) | Phase 2 |
| Path C | Owner-set account join (design §5) | Phase 2, owner approval |

## 3. Implemented

All changes are in the working tree of `/workspace/sc-deploy-61c464b` on top of 9a8088f. None is committed or pushed.

| ID | Change | File / function |
|---|---|---|
| SEC-01 | `pdfResponse` and `docStatus` take an optional `principal`. `canReadDoc` and `blockedAuth` use it when the router supplies it (session **or** key). Without it, behaviour is identical to before | `worker/src/docs.js`: `blockedAuth`, `canReadDoc`, `pdfResponse`, `docStatus` |
| SEC-02 | `trimSessionIndex` keeps the newest `SESSION_INDEX_MAX`=20 session ids and **revokes** the evicted ones (`revokedReason:'evicted'`) | `worker/src/accounts.js`: `createSession`, `claim`, new `trimSessionIndex` |
| SEC-03 | `SESSION_MAX_AGE_MS` = 90 days from `created`. Older sessions are refused, and renewal is capped at that age | `accounts.js`: `readSession`, new `sessionTooOld` |
| SEC-04 | OAuth browser binding: random value in a `__Host-sc_oauth` cookie (Secure, HttpOnly, SameSite=None, 600 s). Only its hash goes in the state row, and the callback requires the match. Real-provider flows only | `worker/src/oauth-bind.mjs` (new, pure helpers); `worker/src/oauth.js`: `start`, `callback` |
| SEC-05 | `passwordOk` runs PBKDF2 against a dummy record when there is no stored hash, so `login` does the same work for unknown emails | `accounts.js`: `passwordOk`, `login` |
| SEC-06 | `claim` refuses with 409 `claim-would-strand`, changing nothing, if the signed-in account owns any `adoc:` entry or `pro` | `accounts.js`: `claim`, new `ownsData` |
| SEC-07 | The OAuth completion page has no inline script. The session goes in an HTML-escaped `data-session` attribute, and the logic is served by `GET /account/oauth/done.js` (same origin, nosniff, accepts only `v2s.`-shaped values). The completion response also clears the binding cookie | `oauth.js`: `doneHtml`, new `doneScript` |
| SEC-08 | A top-level try/catch returns a generic JSON 500 with CORS headers and logs only the error class name | `worker/src/index.js`: `default.fetch` → `handle` |

Preservation:
- Account ids, `doc.acct`, the `adoc:` index, signing links, versions, fingerprints, `txn:`/`sub:`/`gift:` and `acct.pro` are not written by any change.
- Legacy bearer-key access is unchanged. The SEC-01 tests show a key owner still downloads their PDF and a wrong key still hits the auth-failure limit.
- The `payment-local` suites (life 21, smartsub 21, billing 126) and the ops suites (138) are unchanged before and after.

## 4. Integrated

All changes are wired into the real request path through the existing router. The exact `worker/src/index.js` edits (coordinator-owned file) are:

1. `export default { fetch }` now wraps a new `async function handle(req, env)` in try/catch (SEC-08). The body of `handle` is the previous `fetch` body, unchanged.
2. `/doc/pdf`: `D.pdfResponse(req, url, env, h, ip)` became `D.pdfResponse(req, url, env, h, ip, principal)` (SEC-01).
3. `/doc/status`: `D.docStatus(req, url, env, h, ip)` became `D.docStatus(req, url, env, h, ip, principal)` (SEC-01).
4. New route `GET /account/oauth/done.js` → `Oauth.doneScript()`, placed before the provider regex (SEC-07).

Other wiring:
- `scripts/test-all.mjs`: `phase1-security` added to the worker group.
- `preview-entry.js` was **not** changed. Its CSP stays as strict as before, and `/account/*` already passes through it.

## 5. Tested

Commands were run on the box, in `/workspace/sc-deploy-61c464b`. Logs are in `/workspace/signedchange-reports/phase1/`.
- Fast groups: `node scripts/test-all.mjs --group worker,payment-local,ops,preview,site`.
- Node 24 = `/usr/local/bin/node` v24.22.1. Node 22 = `/workspace/tools-node22` v22.23.5.

| Run | Node 24.22.1 | Node 22.23.5 |
|---|---|---|
| Before changes (9a8088f) | 38/38 suites, **981 pass, 0 fail** | 38/38 suites, **981 pass, 0 fail** |
| After changes | 39/39 suites, **1008 pass, 0 fail** | 39/39 suites, **1008 pass, 0 fail** |

Suites the brief names, with checks before → after (identical on both Node versions):

| Area | Suites |
|---|---|
| Accounts / sessions / token and recovery | accounts 35 → 35 |
| OAuth | oauth 48 → 48 (2 assertions updated for the SEC-07 markup) |
| Access control / ownership | access 14 → 14; lifecycle 23 → 23; lifecycle-draft 31 → 31; phase-e 51 → 51; v3 49 → 49 |
| Ops permissions | ops-access 122 → 122; ops-integration 16 → 16 |
| Rate limit | rate-limit 13 → 13 |
| Regression | reliability 33, sign-race 20, trust 55, phase-g 37, preview-guard+env 38, preview-runtime 23, all unchanged |
| **New: phase1-security** | — → **27/27** |

Security regression evidence:
- `phase1-security-on-baseline.log`: the new suite against the unchanged 9a8088f source **passes 10 of 27 and fails 17**:
  - SEC-01 ×3 (404 / 404 / `404,429`)
  - SEC-02 ×2
  - SEC-03 ×2
  - SEC-05 timing (15 ms vs 2 ms)
  - SEC-06 ×4
  - SEC-04 ×2
  - SEC-07 ×2
  - SEC-08 ×1
- The 10 that pass on baseline are invariants that must keep holding:
  - non-owners refused
  - legacy key PDF works
  - wrong-key lockout
  - session-list size
  - identical login error bodies
  - the 3 pure OAuth helper checks
  - the 2 OAuth refusal paths, which also refuse at baseline for other reasons
- The SEC-06 "fresh claim" failure at baseline is a knock-on effect: the unguarded first claim had already consumed the key.

Browser group (Node 24.22.1, **after changes only**): `node scripts/test-all.mjs --group browser` gave **8/8 suites, 429 pass, 0 fail**. The suites were rc-hardening 17, trust-browser 12, v2-acceptance 33, phase-d-ui 22, owner-approval 25, preview-network 6, m4-browser 157 and m4-browser-shared-ip 157. The browser group was not run before the changes or on Node 22, to save time and credits.

Note: running the new suite against the *baseline* code made one outbound token-exchange attempt to Google with the fake test client id `preview-client` and the code `x`. The baseline had no binding check to stop it first. It was rejected; it carried no real credential and was not a login. The fixed code refuses before any exchange.

Not testable offline (stated plainly):
- The SEC-04 success path with a real provider.
- SEC-07 in a real browser on the preview.
- Hosted-runtime PBKDF2 limits (SEC-12).

## 6. Rate limiting (brief 2C)

**Mechanism A: in-memory, per Worker isolate** (`index.js` `hits` Map, 60 s fixed window, `rateLimited`/`overLimit`). Each isolate counts on its own. Counts are lost when an isolate is recycled, and the whole map is cleared once it holds more than 5,000 keys (index.js:17).

| Route(s) | Bucket key | Limit / 60 s |
|---|---|---|
| every `/doc/*` and `/account/*` request | `dip:<ip>` | 300 (ceiling, counted first) |
| …with a Bearer value that fails to authenticate | `af:<ip>` | 8 failures, then refused before lookup |
| …authenticated (session or key) | `da:<account>` | 120 |
| …anonymous | `d:<ip>` | 60 |
| `/doc/get`, `/doc/sign`, `/doc/decline`, `/doc/counter` | `s:<ip>` (shared) | 20 |
| `/doc/pdf` | `pdf:<ip>` | 30 |
| `/doc/history`, `/doc/compare` | `hc:<ip>` | 60 |
| `/doc/verify` | `vf:<ip>` | 30 |
| `/doc/create`, `/doc/send` | `c:<ip>` (shared) | 15 |
| `/doc/draft` POST | `draf:<ip>` | 30 |
| `/doc/invite` | `inv:<ip>` | 8 |
| `/account/register` | `reg:<ip>` | 5 |
| `/account/login` | `login:<ip>` | 8 |
| `/account/forgot` | `forgot:<ip>` | 5 |
| `/account/reset` | `reset:<ip>` | 8 |
| `/account/verify` | `ver:<ip>` | 8 |
| `/account/oauth/<p>/start|callback` | `oauth:<ip>` | 20 |
| `/account/link` | `l:<ip>` | 10 |
| `/account/paypal-order|capture` / `paypal-sub` | `o:<ip>` / `p:<ip>` | 10 / 10 (blocked on the preview) |
| `/redeem` | `r:<ip>` | 5 |
| `/fx/suggest`, `/fx/rates` | `fx:<ip>` | 30 |
| `/verify`, `/check` (legacy Pro token) | `<ip>` | 20 |

Also:
- A second per-isolate map, `docs.js` `noteAuthFailure` (8 per minute per IP), is used by `/doc/counter`, `/doc/history` and `blockedAuth` when no router principal is passed.
- Routes with only the hybrid limits above: `/doc/status`, `/doc/templates`, `/doc/draft` GET, `/doc/cancel`, `/doc/accept`, `/account/me`, `/sessions`, `/session/revoke`, `/logout`, `/claim`, `/identity*`, `/account/oauth/providers`, `/account/oauth/done.js`, `/account/new`.
- `/ops/*`: no limiter; it sits behind Cloudflare Access.
- `/ipn`, `/paypal-webhook`: no limiter; they rely on upstream verification and are blocked on the preview.

**Mechanism B: global, Durable Object `GIFT_LOCK` counters** (consistent across isolates):

| Counter | Limit |
|---|---|
| `newacct:<ipHash>:<day>` | 5 new key accounts per network per day |
| `used:<acct>` | 3 free documents |
| `freeip:<ipHash>:<month>` | 10 free documents per network per month |
| `invdoc:<doc>` | 5 recipients per document |
| `invday:<acct>:<day>` | 20 invitations per account per day |

Limitations of mechanism A:
1. An attacker spread across Cloudflare locations or isolates gets the limit once per isolate.
2. Limits reset when an isolate is evicted.
3. A flood of distinct keys clears every bucket in that isolate.
4. Keys are per IP: NAT users share a bucket, and IPv6 rotation evades it.
5. Login has no per-account or per-email limit (SEC-11).

**Assessment of a shared mechanism:**
- A DO-backed limiter is **justified for the low-volume, security-sensitive routes only**:
  - login failures per email hash
  - forgot/verify resend per email hash
  - optionally register per network
- It is **not justified** for general `/doc/*` traffic, because of a DO round-trip per request.
- It can reuse the existing `GIFT_LOCK` namespace with time-bucketed names, with **no new binding**. It needs a small `GiftLock` change (an expiry alarm, so counters do not accumulate) and costs one DO call per login attempt.
- Cloudflare's Rate Limiting binding would be a new binding, so it is not proposed.
- **Nothing was implemented.** An owner-approved plan is required (brief 2C).

## 7. Outstanding

- **SEC-09:** enforce authenticated creation (Phase 2/4 per the design §6 contract).
- **SEC-10:** key rotation, `khRetired`, claim reversal.
- **SEC-11:** shared login throttle (owner plan).
- **SEC-12:** password-hash versioning, after verifying the hosted iteration limit.
- **SEC-13:** CSP on every V2 origin.
- **SEC-14:** KV propagation accepted or moved to a DO.
- **SEC-22:** constant work in register and forgot.
- **SEC-23:** breached-password check.
- **Path C:** owner-set join.
- Phase 0 corrections are recorded in the gap register:
  - A-05 Google login was not end-to-end functional on the preview before SEC-07.
  - B13 deletion exists.

## 8. Blocked

| Item | Blocked on |
|---|---|
| Real-provider verification of SEC-04 (success path) and SEC-07 | A preview deploy (needs separate owner approval per exact commit) plus an owner-run Google sign-in |
| SEC-11 implementation | Owner approval of the shared-limiter plan |
| SEC-15 | Phase 6 (payments excluded from Phase 1) |
| SC Inspector review | Coordinator, after push |

## 9. Changed-file list

The exact list with byte sizes and SHA-256 is in the push manifest (`/workspace/signedchange-reports/phase1/push-prompt.txt`).

| Path | Status |
|---|---|
| `worker/src/index.js` | M |
| `worker/src/docs.js` | M |
| `worker/src/accounts.js` | M |
| `worker/src/oauth.js` | M |
| `worker/src/oauth-bind.mjs` | A |
| `worker/test/phase1-security.mjs` | A |
| `worker/test/oauth.mjs` | M (2 assertions updated for SEC-07 markup) |
| `scripts/test-all.mjs` | M (suite registered) |
| `docs/V2_PHASE1_SECURITY_REVIEW.md` | A |
| `docs/V2_PHASE1_IMPLEMENTATION_REPORT.md` | A |
| `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` | A |
| `docs/V2_API_SECURITY_CONTRACT.md` | A |
| `docs/V2_DELIVERY_LEDGER.md` | M (Phase 1 section appended) |
| `docs/V2_GAP_REGISTER.md` | M (Phase 1 section appended) |

## 10. Excluded actions: confirmation

- No deployment (preview or production) and no merge to main.
- No change to `signedchange-unlock`, Cloudflare bindings, KV, DO, D1, DNS, routes or secrets. No new infrastructure.
- No PayPal or payment-code change and no charges. No Gemini change. No email sent, and `MAIL_SEND_ENABLED` was not set.
- No pricing change, no Lifetime record touched, and no customer data deleted or reset.
- No full authentication migration and no visual redesign.
- No secret appears in any file, log or prompt produced.
- Phase 2 has not been started.
