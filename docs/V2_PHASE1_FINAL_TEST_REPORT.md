# V2 Phase 1 final test report (Minibot 5, Testing and CI Engineer)

Report-only. Nothing was committed, pushed, deployed, or sent. No Cloudflare, PayPal, Gemini, email or live account was touched. No secret was printed or read.
To be committed later as `docs/V2_PHASE1_FINAL_TEST_REPORT.md` and **re-run on the final commit**; every number below describes commit `ee8607f` only.

## 1. Summary: what was and was not verified

**Verified (local, this commit, both Node versions):**
- `scripts/test-all.mjs` (all 6 groups: worker, payment-local, ops, preview, site, browser) ran on Node 22.23.5 and Node 24.22.1: **53/53 suites pass, 1638 counted checks pass, 0 fail, on both**. The two Node runs match suite for suite and check for check.
- GitHub Actions for `ee8607f`: run 47600768734 (`preview-guard`, push) has `head_sha` = `ee8607f6f0035a32cc0d57da7c223b4846a6221e` and conclusion **success**. It has 3 jobs, all success: `preview-guard`, `local-suites (22)`, `local-suites (24)`. It is the only workflow run for that SHA. Checked through the public GitHub API, not through the GitHub web UI.

**NOT verified (do not claim):**
- Nothing here exercised a live provider: no real Google/Apple/Microsoft OAuth, no real PayPal, no real email delivery, no real Cloudflare Access, no real Workers KV/D1/Durable Object consistency, no deployed preview or production.
- "Browser" suites use real headless Chrome 156 but only against a local Miniflare Worker plus a local static server. They are not a deployed-preview browser check.
- `worker/test/live.mjs` (hits production) is excluded by design and was not run. `worker/src/ops/tests/ops-browser-check.py` is not part of `test-all.mjs` and was not run.
- The 1638 figure counts every `PASS` line; it includes `m4-browser` twice (157 + 157, once with `SC_M4_SHARED_IP=1`), so distinct checks are about 1481.
- Counts are self-reported by the suites (the runner counts `PASS`/`FAIL` lines, TAP totals, or a printed ratio). I did not independently audit that each assertion is meaningful.

## 2. Environment

| Item | Value |
|---|---|
| Commit tested | `ee8607f6f0035a32cc0d57da7c223b4846a6221e` (detached; equals `origin/Gabii2178-patch-1` HEAD on GitHub at the time of the check) |
| Commit subject | Phase 1: multi-agent integration (auth/session, rate limiting, migration design, tests, inspector stage 2) |
| Working copy | `<box-scratch>/admin-tests` (`cp -a` of `<read-only ee8607f checkout>`; base not edited; `git status` clean in both after the runs, `worker/node_modules`, `worker/dist` and `.test-artifacts` are git-ignored) |
| Dependencies | `npm ci` in `worker/` (lockfile; esbuild 0.28.2, miniflare, wrangler 4.169.1, workerd). npm skipped install scripts; esbuild and workerd still ran fine |
| Node A | v22.23.5 (`<node22>/bin`, prepended to PATH) |
| Node B | v24.22.1 (system node) |
| Browser | Google Chrome 156.0.8078.47 (`/usr/bin/google-chrome`); playwright-core 1.65.1 at `<playwright-tools>` (the harness default; same pinned version CI installs) |
| OS | Debian GNU/Linux 13 (trixie), Linux 6.12.113+ x86_64 |
| Runs | One run per Node version, sequential (suites use fixed local ports). No flaky failure occurred, so no re-run was needed |

## 3. Commands

```
cd <box-scratch>/admin-tests/worker && npm ci
export SC_ARTIFACT_DIR=<tmp>
# Node 24 (system node)
node scripts/test-all.mjs --json <reports>/phase1-closure/testing/logs/node24-all.json   > logs/node24-all.log
# Node 22
PATH=<node22>/bin:$PATH \
node scripts/test-all.mjs --json <reports>/phase1-closure/testing/logs/node22-all.json   > logs/node22-all.log
```
Run from the repo root of the copy. No `--group` flag: all groups in one invocation (worker, payment-local, ops, preview, site, browser), including the build of `worker/dist/worker.js` from `worker/src/index.js`. CI runs the same suites in two invocations (`--group worker,payment-local,ops,preview,site`, then `--no-build --group browser`); the suite list is identical.
Logs and JSON: `<reports>/phase1-closure/testing/logs/` (`node22-all.log|json`, `node24-all.log|json`, `node*-version.txt`, and the GitHub API responses `ci-*.json`).

## 4. Results per suite

### Node 22.23.5
| Group | Suite | Status | Pass | Fail | Time |
|---|---|---|---:|---:|---:|
| worker | run | PASS | 18 | 0 | 1s |
| worker | accounts | PASS | 42 | 0 | 3s |
| worker | oauth | PASS | 51 | 0 | 4s |
| worker | access | PASS | 14 | 0 | 1s |
| worker | lifecycle | PASS | 23 | 0 | 3s |
| worker | lifecycle-draft | PASS | 31 | 0 | 1s |
| worker | reliability | PASS | 33 | 0 | 2s |
| worker | confirming | PASS | 6 | 0 | 1s |
| worker | phase4 | PASS | 14 | 0 | 2s |
| worker | phase5 | PASS | 12 | 0 | 2s |
| worker | trust | PASS | 55 | 0 | 3s |
| worker | three-fixes | PASS | 16 | 0 | 1s |
| worker | m5-audit | PASS | 13 | 0 | 1s |
| worker | phase-e | PASS | 51 | 0 | 4s |
| worker | email | PASS | 12 | 0 | 1s |
| worker | email-phase-c | PASS | 32 | 0 | 1s |
| worker | email-r6 | PASS | 21 | 0 | 1s |
| worker | rate-limit | PASS | 13 | 0 | 2s |
| worker | compare-render | PASS | 14 | 0 | 1s |
| worker | v2 | PASS | 37 | 0 | 1s |
| worker | v3 | PASS | 49 | 0 | 1s |
| worker | gift | PASS | 6 | 0 | 1s |
| worker | phase-g | PASS | 37 | 0 | 3s |
| worker | phase1-security | PASS | 41 | 0 | 4s |
| worker | ratelimit-shared | PASS | 85 | 0 | 4s |
| worker | phase1-testing-gaps | PASS | 60 | 0 | 3s |
| worker | phase1-claim-oauth-regressions | PASS | 10 | 0 | 1s |
| worker | phase1-session-race-regressions | PASS | 7 | 0 | 1s |
| worker | phase1-testing-defects | PASS | 7 | 0 | 1s |
| worker | sign-race | PASS | 20 | 0 | 2s |
| payment-local | life | PASS | 21 | 0 | 1s |
| payment-local | smartsub | PASS | 21 | 0 | 1s |
| payment-local | billing-d1 | PASS | 30 | 0 | 5s |
| payment-local | billing-phase2 | PASS | 48 | 0 | 0s |
| payment-local | billing-phase5 | PASS | 24 | 0 | 2s |
| payment-local | billing-ops | PASS | 24 | 0 | 3s |
| ops | ops-access | PASS | 122 | 0 | 3s |
| ops | ops-integration | PASS | 16 | 0 | 2s |
| preview | preview-guard+env | PASS | 38 | 0 | 3s |
| preview | preview-runtime | PASS | 23 | 0 | 5s |
| preview | check-preview-env | PASS | 1 | 0 | 0s |
| site | i18n-coverage | PASS | 1 | 0 | 0s |
| site | fr-coverage | PASS | 1 | 0 | 0s |
| site | fr-render | PASS | 1 | 0 | 17s |
| browser | rc-hardening | PASS | 17 | 0 | 6s |
| browser | trust-browser | PASS | 12 | 0 | 8s |
| browser | v2-acceptance | PASS | 33 | 0 | 20s |
| browser | phase-d-ui | PASS | 22 | 0 | 51s |
| browser | owner-approval | PASS | 25 | 0 | 10s |
| browser | preview-network | PASS | 6 | 0 | 18s |
| browser | oauth-handoff-browser | PASS | 8 | 0 | 5s |
| browser | m4-browser | PASS | 157 | 0 | 83s |
| browser | m4-browser-shared-ip (SC_M4_SHARED_IP=1) | PASS | 157 | 0 | 83s |
| | **Total** | **53/53 suites pass** | **1638** | **0** | 382s |

### Node 24.22.1
| Group | Suite | Status | Pass | Fail | Time |
|---|---|---|---:|---:|---:|
| worker | run | PASS | 18 | 0 | 1s |
| worker | accounts | PASS | 42 | 0 | 4s |
| worker | oauth | PASS | 51 | 0 | 4s |
| worker | access | PASS | 14 | 0 | 1s |
| worker | lifecycle | PASS | 23 | 0 | 3s |
| worker | lifecycle-draft | PASS | 31 | 0 | 1s |
| worker | reliability | PASS | 33 | 0 | 2s |
| worker | confirming | PASS | 6 | 0 | 1s |
| worker | phase4 | PASS | 14 | 0 | 2s |
| worker | phase5 | PASS | 12 | 0 | 3s |
| worker | trust | PASS | 55 | 0 | 3s |
| worker | three-fixes | PASS | 16 | 0 | 1s |
| worker | m5-audit | PASS | 13 | 0 | 1s |
| worker | phase-e | PASS | 51 | 0 | 4s |
| worker | email | PASS | 12 | 0 | 1s |
| worker | email-phase-c | PASS | 32 | 0 | 1s |
| worker | email-r6 | PASS | 21 | 0 | 1s |
| worker | rate-limit | PASS | 13 | 0 | 2s |
| worker | compare-render | PASS | 14 | 0 | 1s |
| worker | v2 | PASS | 37 | 0 | 1s |
| worker | v3 | PASS | 49 | 0 | 1s |
| worker | gift | PASS | 6 | 0 | 1s |
| worker | phase-g | PASS | 37 | 0 | 3s |
| worker | phase1-security | PASS | 41 | 0 | 4s |
| worker | ratelimit-shared | PASS | 85 | 0 | 4s |
| worker | phase1-testing-gaps | PASS | 60 | 0 | 2s |
| worker | phase1-claim-oauth-regressions | PASS | 10 | 0 | 1s |
| worker | phase1-session-race-regressions | PASS | 7 | 0 | 1s |
| worker | phase1-testing-defects | PASS | 7 | 0 | 1s |
| worker | sign-race | PASS | 20 | 0 | 2s |
| payment-local | life | PASS | 21 | 0 | 1s |
| payment-local | smartsub | PASS | 21 | 0 | 1s |
| payment-local | billing-d1 | PASS | 30 | 0 | 5s |
| payment-local | billing-phase2 | PASS | 48 | 0 | 0s |
| payment-local | billing-phase5 | PASS | 24 | 0 | 2s |
| payment-local | billing-ops | PASS | 24 | 0 | 5s |
| ops | ops-access | PASS | 122 | 0 | 3s |
| ops | ops-integration | PASS | 16 | 0 | 2s |
| preview | preview-guard+env | PASS | 38 | 0 | 3s |
| preview | preview-runtime | PASS | 23 | 0 | 6s |
| preview | check-preview-env | PASS | 1 | 0 | 0s |
| site | i18n-coverage | PASS | 1 | 0 | 0s |
| site | fr-coverage | PASS | 1 | 0 | 0s |
| site | fr-render | PASS | 1 | 0 | 17s |
| browser | rc-hardening | PASS | 17 | 0 | 6s |
| browser | trust-browser | PASS | 12 | 0 | 8s |
| browser | v2-acceptance | PASS | 33 | 0 | 20s |
| browser | phase-d-ui | PASS | 22 | 0 | 53s |
| browser | owner-approval | PASS | 25 | 0 | 10s |
| browser | preview-network | PASS | 6 | 0 | 18s |
| browser | oauth-handoff-browser | PASS | 8 | 0 | 5s |
| browser | m4-browser | PASS | 157 | 0 | 84s |
| browser | m4-browser-shared-ip (SC_M4_SHARED_IP=1) | PASS | 157 | 0 | 83s |
| | **Total** | **53/53 suites pass** | **1638** | **0** | 389s |

Group totals (identical on both): worker 30 suites / 830 checks; payment-local 6 / 168; ops 2 / 138; preview 3 / 62; site 3 / 3; browser 9 / 437 (incl. the shared-IP rerun of m4-browser).
`i18n-coverage` and `check-preview-env` are single exit-code checks (1 each), so those groups understate assertion counts.

## 5. CI verification (GitHub Actions)

Method: `curl` to the public API (`gh` is not logged in on the box). Raw responses saved in `logs/ci-*.json`.

| Check | Result |
|---|---|
| Run 47600768734 | name `preview-guard`, workflow `.github/workflows/preview-guard.yml`, event `push`, branch `Gabii2178-patch-1`, run_number 11, attempt 1 |
| `head_sha` | `ee8607f6f0035a32cc0d57da7c223b4846a6221e`, **matches** |
| Status / conclusion | completed / **success** (2026-12-06 02:57:01Z to 03:04:01Z, i.e. 03:57 to 05:04 Africa/Lagos) |
| Branch head on GitHub | `ee8607f...`, so this run is for the current head |
| Other runs for that SHA | none (`total_count` 1) |
| Job `preview-guard` | success (config check, `node --test preview/test/*.test.mjs`, guarded preview build) |
| Job `local-suites (22)` | success; steps 7 (worker, payment-local, ops, preview, site) and 8 (browser) both success |
| Job `local-suites (24)` | success; steps 7 and 8 both success |
| Check-runs API for the SHA | same 3 check runs, all success |

Limits of this verification: I read job and step conclusions, not the uploaded `test-results-node22/24` artifacts (artifact download needs auth), so GitHub's per-suite check counts were not confirmed. Success on steps 7 and 8 means `test-all.mjs` exited 0 on the runner, which is consistent with my local 53/53. The CI browser step runs on the GitHub runner's system Chrome against local servers; it is not a deployed-preview test. The workflow comment itself says earlier that CI had never been observed; this run is the first observed evidence on this SHA.

## 6. Coverage map

Suite files are in `worker/test/` unless a path is given. IDs are the labels printed by the suites (`PASS <label>`). All of these run in Miniflare unless noted. Counts per suite are in section 4.

### 6.1 Authentication and authorisation
- `accounts.mjs` (42): email accounts, sessions, bearer-key login, wrong credentials.
- `access.mjs` (14): 1 missing/malformed/wrong key rejected and not echoed; 2 other account cannot read status, PDF, history or delete; signing link is not an account credential; 6 repeated wrong keys limited.
- `phase1-security.mjs` (SEC-01): session owner downloads/reads own; another session and no credential get 404; valid-session reads are not counted as failed logins; wrong bearer key still hits the limit. SEC-05: unknown and wrong-password login give one answer, comparable hashing work. SEC-08: internal exception is a generic 500.
- `phase1-testing-gaps.mjs`: SESS-1..4 forged token, token in query/cookie/custom header not accepted; LEG-1..7 legacy key checks; INPUT 201-char password refused.
- `phase1-claim-oauth-regressions.mjs` SEC-28 and `ratelimit-shared.mjs` C1..C19: Origin allow-list and JSON Content-Type guard on `/account/new|register|forgot`.
- `trust.mjs`, `reliability.mjs`, `three-fixes.mjs`, `phase-g.mjs`, `email-*`: further route-level 401/403/400 behaviour.
- Browser: `site/test/m4-browser.mjs` (157), `v2-acceptance.mjs` (33), `rc-hardening.mjs` (17).

### 6.2 Google OAuth initiation and callback (fixture-based, see section 7)
- `oauth.mjs` (51), groups 1-10: providers `configuration-pending` without credentials; start does not redirect when pending; fixture flags do nothing in preview or production; preview host uses the real authorize URL; foreign origin cannot choose redirect URI; valid code opens a session; code exchanged with stored redirect and PKCE; state cannot be reused; browser-supplied id token ignored; id-token validation (bad signature, unknown key, forbidden/HMAC alg, wrong audience/issuer/nonce, expired, not-yet-valid, wrong authorized party); state from another provider/expired/other origin/substituted redirect/malformed refused; unverified provider email does not take over a password account; JWKS failure rejected and refetch accepted; browser callback stores only the session; Apple form callback does not echo the body.
- `phase1-security.mjs`: SEC-04 binding cookie (`__Host-`, Secure, HttpOnly, SameSite=None) and callback from a different browser refused; F1/F3 missing or mismatched bind cookie refused before token exchange; open-redirect, query string and non-`/app.html` return URLs refused; S2-F1 hand-off value validation; SEC-07 completion script same-origin with nosniff and session-shaped value only.
- Browser: `site/test/oauth-handoff-browser.mjs` (8): the hand-off in real Chrome against the fixture.
- Not covered: a real Google consent screen or token endpoint (section 8).

### 6.3 Account claiming
- `accounts.mjs` (claim of a bearer-key account into a session account).
- `phase1-security.mjs` SEC-06: claim into an account that owns documents refused and nothing moved; claim into a fresh account works and keeps the legacy id; after claim the session owner can download the legacy PDF.
- `phase1-claim-oauth-regressions.mjs`: SEC-24 legacy document still reachable after claim plus logout, owner never locked out; SEC-27 provider-only claim refused and retires nothing; SEC-30 attacker cannot take a victim's account after claim.
- `phase1-testing-gaps.mjs` LEG-4/5/6: claim needs a signed-in verified session; malformed values are 4xx not 5xx. `phase1-testing-defects.mjs` DEF-1: JSON `null` body to `/account/claim` is 400.
- `oauth.mjs` group 6: linking keeps the bearer-key account and its document.

### 6.4 Session create, renew and revoke
- `phase1-security.mjs`: SEC-02 sessions evicted from the index are revoked, at most 20 live sessions, password reset leaves no session alive; SEC-03 90-day absolute age refused, sliding renewal capped at 90 days from creation.
- `phase1-testing-gaps.mjs`: SESS-5 Bob cannot revoke Alice's session; SESS-6 89 days accepted (boundary); SESS-7 unreadable creation time fails closed; SESS-8 after logout the old token loses PDF, account and publish access.
- `phase1-session-race-regressions.mjs`: SEC-25 logged-out/revoked session not resurrected by a stale renewal; SEC-26 parallel logins then password reset leaves no session alive (mock layer and black-box layer).
- `ops-access.test.mjs` V5-V7: staff sessions invalidated by role change and sign-out.
- Browser: `oauth-handoff-browser.mjs`, `m4-browser.mjs`.

### 6.5 Password recovery and verification
- `phase1-testing-gaps.mjs` REC-1..8: verification token cannot reset a password and vice versa; altered/case-changed/padded tokens rejected; weak password rejected; token still usable after a weak-password refusal; reset token cannot be replayed; no token in clear text in stored records; unknown address answers 200 with no token; response never contains the token.
- `accounts.mjs`, `email-phase-c.mjs` (32), `email-r6.mjs` (21), `email.mjs`: verify/forgot/reset flows with `MAIL_TRANSPORT=fake`.
- `ratelimit-shared.mjs` B10-B12: forgot is limited to 3 per email per hour, unknown email identical.
- `phase1-security.mjs` SEC-02 (reset kills sessions), `phase1-claim-oauth-regressions.mjs` SEC-30 (provider takeover drops the attacker password).
- Browser: `trust-browser.mjs`, `m4-browser.mjs`.

### 6.6 Document ownership
- `phase1-testing-gaps.mjs` OWN-1..10: other session cannot read history, status, delete or cancel; Bob cannot act on Alice's drafts; legacy key account cannot touch a session account's documents; forged pagination cursor naming another account; `/doc/get` without a signing token does not disclose the agreement.
- `access.mjs` (2, 3, 5), `phase-e.mjs` (304 lines, lifecycle ownership), `lifecycle-draft.mjs`, `lifecycle.mjs`, `phase-g.mjs`, `reliability.mjs`, `phase1-security.mjs` SEC-01/SEC-06, `oauth.mjs` 5 (the other account cannot read the document).

### 6.7 Rate limits
- `rate-limit.mjs` (13), `run.mjs` (rate limit returns 429), `access.mjs` 6.
- `ratelimit-shared.mjs` (A1..A12 key normalisation (IPv6 /64, mapped IPv4), bounded map, Retry-After, ops certs outage backoff; B1..B15 per-email login throttle 10 per 15 min, 429 body/Retry-After, forgot 3/hour, IPv6 /64, fallback when the shared counter is unreachable; D1..D8 failed-credential bucket, DEF-2 ordering, 60/min hard ceiling, Retry-After on 429s, DEF-1).
- `phase1-testing-gaps.mjs` RATE (IP lockout, per IP, bogus-credential 429) and `phase1-testing-defects.mjs` DEF-1/DEF-2.
- `trust.mjs`, `phase-g.mjs`, `billing-*`, browser `m4-browser.mjs` (also the `SC_M4_SHARED_IP` variant).

### 6.8 V1 compatibility
- `access.mjs`, `run.mjs` (payment token, `/check`, refund revokes, IPN validate), `lifecycle.mjs` (existing pending link), `v2.mjs`, `v3.mjs`, `three-fixes.mjs`, `compare-render.mjs`.
- `phase1-security.mjs` SEC-01 legacy bearer-key owner still downloads own PDF; `phase1-testing-gaps.mjs` LEG-1..7; `ops-integration.test.mjs` P3 existing route still works with the routing change.
- Browser: `m4-browser.mjs`, `v2-acceptance.mjs`.
- Note: there is no checked-in test of a V1 client bundle or old-link set from before Phase 1; "V1 compatibility" here means legacy key and token behaviour against the current Worker.

### 6.9 Operations Console authorisation
- `src/ops/tests/ops-access.test.mjs` (U1-U6 unauthenticated/customer/unknown/inactive/unknown-role staff get the generic 404; R0 role matrix matches the documented matrix, R per role per route; M1-M3 method checks; AG1-AG8 agreement metadata allow-list, reason required, audited, no content leak; PD1/PD2 payments disabled; L1-L4 account lookup needs a reason, audited, signing links redacted; S1-S4 redaction; C1-C9 staff management guards, self-action, super_admin protection, cross-site POST rejected, audited; V1-V7 revocation and role-change effect on the next request; I1-I4 audit table immutable, no tokens in audit, fail-closed when audit write fails; F1-F2 fixtures off on deployed config; G1-G5 gate; J1-J10 Cloudflare Access JWT validation: audience, issuer, expiry, signature, alg none, kid, customer email, revoked staff; UI1/UI2 UI asset sync, no credentials in URL or storage).
- `src/ops/tests/ops-integration.test.mjs` (P1-P3 production config answers every `/ops` path like an unknown route and makes no outbound call; V1-V8 preview: unauthenticated and customer bearer key get the generic 404, verified staff get the UI, support_agent allowed/denied by role, deactivated staff refused next request, audit rows written; F1 fixtures set means console stays closed).
- `billing-ops.mjs` (billing console pieces), `ratelimit-shared.mjs` A11/A12 (ops Access certs outage), `preview/test/preview-guard.test.mjs`, `preview-runtime.test.mjs`.
- Not run: `ops-browser-check.py` (manual, Playwright, not in the runner).

### 6.10 Lifetime preservation
- `life.mjs` (lifetime order, capture, `/account/me` shows lifetime, idempotent capture, refund webhook revokes lifetime), `v2.mjs` (verified $49 IPN grants lifetime Pro, refund revokes, wrong amount ignored), `smartsub.mjs`.
- `billing-phase5.mjs`: 2 new lifetime purchases rejected; 3 existing lifetime entitlement remains valid; 4 existing lifetime customer is not converted to a subscription; 17 refund of a historical lifetime purchase revokes it and keeps history. `billing-phase2.mjs`, `billing-d1.mjs`, `billing-ops.mjs` cover D1 billing records.
- All PayPal calls are stubs (section 7).

## 7. Mocked, simulated, or fixture-based tests

**None of the following may be represented as real-browser, live-provider, or deployed verification.**

| Area | What is simulated | Suites |
|---|---|---|
| Runtime | All worker/payment/ops suites run the bundled Worker in local **Miniflare (workerd)** with in-process KV, D1 (Miniflare SQLite files) and Durable Object (GIFT_LOCK) namespaces, not Cloudflare. Consistency, latency, limits and billing quotas differ from production | all `worker/test/*`, `ops/*`, `billing-*` |
| Google/Apple/Microsoft OAuth | `OAUTH_FIXTURE=test-only` with a **loopback provider on 127.0.0.1** (token endpoint, JWKS, signed ID tokens minted in the test). `GOOGLE_CLIENT_SECRET` values are fake. No call to accounts.google.com | `oauth.mjs`, `phase1-claim-oauth-regressions.mjs`, `phase1-security.mjs` (F1/F3/S2), `trust.mjs`, `oauth-handoff-browser.mjs` |
| Email | `MAIL_TRANSPORT=fake`; tokens are read from stored KV records, no mail sent or delivered | `accounts`, `email*`, `phase-e`, `phase1-*`, `ratelimit-shared` |
| PayPal | `PAYPAL_VERIFY_URL` and PayPal hosts point to loopback stubs; IPN, orders, captures and webhooks are fabricated | `run`, `life`, `v2`, `smartsub`, `billing-*`, browser suites (hosts pinned to 127.0.0.1) |
| Cloudflare Access | Access certs fetched through an **injected fake**; JWTs signed with locally generated keys; `OPS_STAFF_FIXTURES` fixtures in some suites | `ops-access.test.mjs`, `ops-integration.test.mjs`, `ratelimit-shared.mjs` A11/A12 |
| Workers KV staleness and latency | `phase1-session-race-regressions.mjs` layer A uses an **in-memory KV mock that models staleness** (labels marked "(mock)"). Layer B is black-box against Miniflare. Real KV eventual-consistency is not tested | SEC-25, SEC-26 |
| Fault injection | `SC_TEST_FAULT` and `IDENTITY_MOCK` test-only env switches | `trust`, `phase4`, `lifecycle`, `confirming`, `reliability`, `phase5`, `phase-e`, `ratelimit-shared` |
| Exchange rates | stubbed in-test (no internet) | `trust.mjs` |
| PBKDF2 | local workerd accepts iterations above the hosted cap of 100000; SEC-12 only records this | `phase1-security.mjs` SEC-12 |
| Browser UI mocks | `sessionStorage 'sc-mock'` injects offline, 401, 409, 503 and slow-sign responses inside the page; results marked "(mock)" or "injected response" are not server behaviour | `m4-browser.mjs` (both runs) |
| Browser | **Real headless Chrome 156** (CDP or playwright-core), not jsdom; no suite uses jsdom. But it loads the local static `site/` and local Miniflare Worker, with analytics and payment hosts pinned to 127.0.0.1. Not a deployed preview; Chrome only (no Firefox/Safari/mobile device) | `rc-hardening`, `trust-browser`, `v2-acceptance`, `phase-d-ui`, `owner-approval`, `preview-network`, `oauth-handoff-browser`, `m4-browser*`, `fr-render` |
| Static / config | `preview-guard`, `preview-env`, `check-preview-env` check files and env values only; `preview-runtime` runs the preview entry locally | `preview/test/*`, `preview/check-preview-env.mjs` |

## 8. Coverage gaps

1. **No live-provider test**: a real Google sign-in (consent, real JWKS, real redirect URI registration) has never been run by these suites; the real Google client is only represented by a loopback fixture. Same for PayPal and email delivery.
2. **No deployed-preview run**: no suite tests a deployed Worker, real Workers KV/D1/DO consistency, the real Cloudflare Access login, or `/ops/` behind Access on the preview host. The preview-only integration plan has not been exercised end to end.
3. **KV staleness and concurrency (SEC-25/26)** are proven only against a mock and local Miniflare; the real-KV race is unmeasured. Shared limiter behaviour across real isolates is also untested (in-process).
4. **Operations Console UI in a real browser** is not in `test-all.mjs` (`ops-browser-check.py` is manual and was not run). The console UI is covered by HTTP and static checks (UI1/UI2) only.
5. **CI counts not independently confirmed**: GitHub job success is verified, but the per-suite counts on the runner were not read from artifacts.
6. **No load, soak or DoS test**: rate-limit tests check thresholds, not throughput, memory or the Workers CPU limit.
7. **Single browser engine and viewports** (Chrome 156, a few desktop and mobile sizes); no accessibility audit tooling, no cross-browser, no real-device run.
8. **No migration/upgrade test from a real V1 data snapshot** and no restore/recovery drill; V1 compatibility is tested with synthetic legacy keys. The Phase 1 migration and recovery design is not exercised by a test.
9. **No test of the deploy pipeline** itself (wrangler deploy, secrets bindings, `ratelimit`/GIFT_LOCK binding presence on the real environment).
10. **Counting caveat**: the runner counts `PASS` lines; there is no per-requirement traceability or mutation testing, and the duplicated `m4-browser` run inflates the total by 157. `site` group's `i18n-coverage` is a single pass/fail.
11. **No negative-path run of the CI itself** (for instance proving the workflow goes red on a failing suite). Not asserted anywhere.

## 9. Statuses (standard vocabulary: NOT STARTED, IN PROGRESS, IMPLEMENTED, INTEGRATED, TESTED, DEPLOYED, ACCEPTED, BLOCKED, DEFERRED)

| Item | Status | Basis |
|---|---|---|
| Full local suite on Node 22.23.5 at `ee8607f` | TESTED (local, 53/53, 1638/0) | section 4 |
| Full local suite on Node 24.22.1 at `ee8607f` | TESTED (local, 53/53, 1638/0) | section 4 |
| GitHub Actions on `ee8607f` (`preview-guard`, `local-suites` 22 and 24) | TESTED (3/3 jobs success, run 47600768734) | section 5; artifacts not read |
| Auth/authz, OAuth (fixture), claiming, sessions, recovery, ownership, rate limits, V1 compatibility, Ops authz, Lifetime preservation | TESTED locally against Miniflare and fixtures only | sections 6 and 7 |
| Live Google OAuth, real PayPal, real email, Cloudflare Access | NOT STARTED (no live test exists) | section 8 |
| Deployed preview verification | NOT STARTED | section 8 |
| Ops Console real-browser check | NOT STARTED in the runner (manual script not run) | section 8 |
| Final-commit re-run | Done on `20d8839` (the follow-up commit): Node 22 and Node 24, 54/54 suites, 1668 checks, 0 fail (see "CI follow-up"); CI run 47713002992 success | |

Nothing is marked ACCEPTED; acceptance needs the owner.

## Integrator note: re-run on the Phase 1 closure candidate (6 Dec 2026, WAT)

Added by the closure integrator (Grok Bot). SC Admin's text above is unchanged except that absolute box paths were replaced with placeholders. All of SC Admin's numbers describe `ee8607f`. The numbers below describe the **closure candidate**: `ee8607f` plus the closure changes, uncommitted at the time of the run. The closure commit is `00264a1`.

**Command:** `node scripts/test-all.mjs --group worker,payment-local,ops,preview,site`, then `node scripts/test-all.mjs --group browser --no-build`. Run serially on Node 24.22.1 (system) and Node 22.23.5. Each fast run rebuilds `worker/dist/worker.js` from `worker/src`.

| Group | Node 22.23.5 | Node 24.22.1 |
|---|---|---|
| worker | 31/31 suites, 859 pass, 0 fail | 31/31 suites, 859 pass, 0 fail |
| payment-local | 6/6, 168 pass, 0 fail | 6/6, 168 pass, 0 fail |
| ops | 2/2, 138 pass, 0 fail | 2/2, 138 pass, 0 fail |
| preview | 3/3, 62 pass, 0 fail | 3/3, 62 pass, 0 fail |
| site | 3/3, 3 pass, 0 fail | 3/3, 3 pass, 0 fail |
| browser (local headless Chrome, local Miniflare) | 9/9, 437 pass, 0 fail | 9/9, 437 pass, 0 fail |
| **Total** | **54/54 suites, 1667 counted checks, 0 fail** | **54/54 suites, 1667 counted checks, 0 fail** |

Compared with SC Admin's baseline (53 suites, 1638 checks), there is one new suite, `worker/test/phase1-closure-regressions.mjs`, with 29 checks (+29). Two existing suites were adapted, and no check was dropped:
- In `phase1-security.mjs`, the split-origin F1 environment now lists the Worker origin in `OAUTH_ALLOWED_ORIGINS`, because `start` shares the `callback` origin rule (L3).
- In `phase1-session-race-regressions.mjs`, the SEC-26 mock env gained a minimal `GIFT_LOCK` model, because reset now spends its token on the DO. The suite header anticipated this.

**Failing-before evidence:** the new suite was run against `ee8607f`'s worker build and source. It gave 15/29 pass and 14 fail: AUD 3, OWN 2, NEW 1, NAF 2, TOK (KV-window model) 3, ERA 1, L3 2. The black-box Miniflare token race passes even at ee8607f, because local KV is consistent. That is why the KV-window model is the proof for SEC-14. The log is kept with the integrator's evidence, outside the repository.

**Status by evidence axis (closure candidate):**
- Local tests: passed, as in the table above.
- GitHub Actions on the closure commit `00264a1`: run 47702507158 **FAILED** (two test-stability failures, see "CI follow-up" below). GitHub Actions on the follow-up commit `20d8839` (adds the stability fix): run 47713002992 **success**, all three jobs (see "CI follow-up").
- Mocked OAuth: the fixture IdP and the mocked Google token endpoint passed locally.
- Real Google: **not performed**.
- Real browser: local headless Chrome only (including `oauth-handoff-browser`, 8 checks).
- Preview deploy: **not performed**.
- Owner acceptance: **not given**.

`worker/test/live.mjs` was not run, by design.

The final inspector review of `00264a1`, `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`, is delivered: PASS WITH CONDITIONS.

## CI follow-up: run 47702507158 FAILED on `00264a1` (6 Dec 2026, WAT)

Added by the closure integrator. This section records a failed CI run. Section 5 above ("success") describes `ee8607f` only, not `00264a1`.

**What failed.** GitHub Actions run 47702507158 (workflow `preview-guard`, head `00264a1`, branch `Gabii2178-patch-1`): the `preview-guard` job passed; `local-suites (22)` and `local-suites (24)` each failed one suite. Logs were read through the read-only GitHub connector (job ids 146249521257 for Node 22 and 146249521378 for Node 24).

| Job | Failing suite | Failure | Cause |
|---|---|---|---|
| `local-suites (22)` | `phase1-security` | `FAIL SEC-05 unknown-email login does comparable hashing work (known 147 ms, unknown 28 ms)` | Timing flake in the test. The check averaged 4 samples with no warm-up, so the first (cold) "known" sample carried the JIT, module and PBKDF2 start-up cost. The suite took about 12 s on that runner against 3 to 4 s normally, which is a loaded runner. |
| `local-suites (24)` | `fr-render` (`site`) | exit 1; the page language was still `en` when `fr` was expected | Race in the test. It used fixed 300 ms and 80 ms sleeps after load, before `site/i18n.js` had applied the stored language. |

**Regression, flake, or environment?** The evidence points to test flakiness on shared runners, not a code regression. It does not prove that no regression exists in some other path.
- The failures crossed Nodes: SEC-05 failed only on Node 22 and `fr-render` only on Node 24, with the same commit and the same tests on both.
- Both tests passed on `ee8607f` (run 47600768734) and on the earlier successful runs 47586052481 (`f4f1231`), 47582173646 (`9a8088f`), 47256992597 and 47227061186. Neither test had failed in CI before.
- The closure changes do not touch `site/` or the unknown-email login path's hashing. `passwordOk` still derives a dummy PBKDF2 hash for an unknown email. The new deterministic check below confirms this on the actual code.
- The pushed tree equals the tree that passed 45/45 locally.

**Fix (test files only; no change under `worker/src`, no workflow change, no policy change):**
1. `worker/test/phase1-security.mjs`, SEC-05:
   - New deterministic check: it bundles `src/accounts.js`, spies on `crypto.subtle.deriveBits`, and requires a wrong-password login for a known email and a login for an unknown email to call PBKDF2 the same number of times (at least 1, both returning 401). This is the guarantee "the unknown path performs the hash", independent of wall time.
   - The timing check is kept: 1 warm-up known login and 1 warm-up unknown login, then 7 interleaved samples (unknown first), compared by **median**, with the same `unknown >= known * 0.5` threshold. It was not loosened.
   - The "share one answer" check now uses a dedicated verified account, because 9 attempts on one email stay under the 10-per-15-minute login limit.
2. `site/test/fr-render.mjs`: the fixed sleeps are replaced with polling (`waitFor`, 15 s timeout, 5 s for the French text and language). Assertions are unchanged. Nothing was skipped or deleted.

**Validation of the fix (local):**
- Mutation test: with the dummy hash removed from the unknown-email path, the new deterministic check fails, as intended.
- Under about 3x CPU oversubscription, the old `fr-render` failed 9 checks and the new one passed; the new SEC-05 test passed 3/3 under the same load.

**Local re-run after the fix** (`phase1-closure/integration/logs/followup/`, kept outside the repository):

| Group | Node 22.23.5 | Node 24.22.1 |
|---|---|---|
| worker | 31/31 suites, 860 pass, 0 fail | 31/31 suites, 860 pass, 0 fail |
| payment-local | 6/6, 168 pass, 0 fail | 6/6, 168 pass, 0 fail |
| ops | 2/2, 138 pass, 0 fail | 2/2, 138 pass, 0 fail |
| preview | 3/3, 62 pass, 0 fail | 3/3, 62 pass, 0 fail |
| site | 3/3, 3 pass, 0 fail | 3/3, 3 pass, 0 fail |
| browser (local headless Chrome) | 9/9, 437 pass, 0 fail | 9/9, 437 pass, 0 fail (see note) |
| **Total** | **54/54 suites, 1668 counted checks, 0 fail** | **54/54 suites, 1668 counted checks, 0 fail** |

The total is one check higher than the closure-candidate table above (1667) because of the new SEC-05 deterministic check. Notes on the browser runs:
- A first browser run was invalidated by a port collision (`EADDRINUSE` on 8765, taken by another process on the shared box; 0 assertion failures). It was re-run.
- On Node 24, the re-run passed 7 suites, then `m4-browser` ended with exit 1 after 37 passing checks and `fail=0`: an `ECONNRESET` from Miniflare's `dispatchFetch`. The box had little free memory, and the next suite took 454 s instead of the usual 84 s. I treat this as box contention, not a code failure, but I did not find a root cause beyond that. `m4-browser` and `m4-browser-shared-ip` were then re-run alone on Node 24 and passed (157 checks each, 82 s and 83 s). The Node 24 browser figure above combines those two runs; it is not one uninterrupted run. All logs, including the failed one, are kept.

**CI on the follow-up commit `20d8839`: SUCCESS.** Run 47713002992 (https://github.com/Gabii2178/SignedChange/actions/runs/47713002992), workflow `preview-guard`, `head_sha` `20d8839f191068f59fd9e11e9ead5b4a2c9b7aee`, event `push`, attempt 1, completed with conclusion success (started 23:55 WAT on 6 Dec 2026, finished 00:02 WAT on 7 Dec 2026). All three jobs succeeded: `preview-guard`, `local-suites (22)`, `local-suites (24)` (fast and browser steps). The final Inspector delta review of `20d8839` read the same run independently. This records the result on `20d8839` only. A later docs-only commit (this edit) is not itself covered by that run; its own run is recorded outside these documents.

**Evidence axes after the follow-up:** local tests passed (above); GitHub Actions on `ee8607f` success, on `00264a1` FAILED (flakes, above), on the follow-up commit `20d8839` success (run 47713002992); mocked OAuth passed locally; real Google not performed; real browser local headless Chrome only; preview deploy not performed; owner acceptance not given.
