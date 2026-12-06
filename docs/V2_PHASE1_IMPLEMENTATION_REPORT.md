# SignedChange V2: Phase 1 consolidated implementation report (backend and security foundation)

> **Closure correction (Phase 1 closure integrator, 6 Dec 2026, WAT).** The Phase 1 integration candidate described in this file is commit `ee8607f6f0035a32cc0d57da7c223b4846a6221e` on `Gabii2178-patch-1`. It is **pushed**, and GitHub Actions run 47600768734 passed on it. Statements below that the candidate is "uncommitted", "staged" or "not pushed" are historical. Where this banner and the body disagree, this banner and the closure reports (`docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md`, `_AUTH_RECOVERY_CLOSURE.md`, `_RATE_LIMIT_CLOSURE.md`, `_DATA_CLOSURE.md`, `_FINAL_TEST_REPORT.md`) take precedence. No status in this file is ACCEPTED.

This report describes the integration candidate as it was before it was pushed. The final integration commit is `ee8607f` (the "final commit SHA" requested in "Not done" below). The f4f1231 line numbers in the body are historical.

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

Owner briefs: t338u (Phase 1 GO) and t339u (multi-agent mandate). Consolidated by Grok Bot as Phase 1 integrator, acting for the coordinator, 6 Dec 2026 (WAT, UTC+1). Governing documents: `docs/V2_MASTER_SPEC.md`, `docs/V2_PHASE0_BASELINE.md`.

Evidence labels (t339u §7): **Inspected** · **Implemented** · **Tested locally** · Tested in CI · Independently reviewed · Deployed · Verified in the live preview · Accepted by the owner. In this report nothing goes beyond **Tested locally**: no CI, no Inspector stage 2, no deploy, no live-preview verification, no owner acceptance is claimed.

## Done

- Clean integration worktree `/workspace/p1-integration` created from `Gabii2178-patch-1` at `f4f1231a2a7de947cabd158c2993507e8b65ed32` (confirmed with `git ls-remote` before starting).
- Integrated, in the coordinator's order: SC Gatekeeper `auth-session.patch` (incl. flagged `site/app.js`, reviewed and hardened); SC Admin `ratelimit-api.patch` with its three FLAGGED diffs; Gatekeeper's FLAGGED `docs.js` SEC-27 diff plus its test proposal as a real test; SC Messenger `testing.patch` with all four Phase 1 suites registered in `scripts/test-all.mjs`.
- All four Messenger suites pass in the candidate (one test block adapted to the MIG-01 interim, see §11). None was dropped.
- Docs: Scout's revised security review (annotated with the final status of each finding), Agreements' revised migration design (with the MIG-01 interim 409 note), this consolidated report, API/security contract, delivery ledger, gap register, Inspector stage-1 report (its Stage 2 section was added later).
- Fast groups and browser group run on Node 24.22.1 and Node 22.23.5 (§8, §9). Logs: `/workspace/signedchange-reports/phase1-team/integration/` (round 1 in `round1/`).
- **Step 6 (after Inspector stage 2, PASS WITH CONDITIONS):** S2-F1 fixed (tab-scoped marker cleared on every load and on the same-origin path, plus a one-time value; new browser test). S2-F2 recorded as owner decision O1 and gap GAP-REC-OAUTH-1, recovery policy unchanged. SEC-07 browser check (F2) and `ownsData` (F4) kept open with owners. Fast and browser groups rerun on both Nodes (§8). Label for the fix: **Implemented / Tested locally, not re-reviewed**.

## Not done

- **Historical: not committed and not pushed at the time of writing.** [closure correction: now commit ee8607f, pushed; CI run 47600768734 passed] The candidate was staged in `/workspace/p1-integration` on top of `f4f1231`. The coordinator pushes after SC Inspector stage 2.
- No deploy (preview or production), no merge to main, no Cloudflare / KV / DO / D1 / DNS / route / secret change, no PayPal / payment / Gemini / email change, `MAIL_SEND_ENABLED` not set, no pricing or Lifetime change, no customer data touched, no destructive migration.
- Owner decisions not taken (listed in one place in §17): D1-D9, login lockout trade-off, SEC-30 behaviour change.
- Not run: CI, real-browser OAuth (SEC-07, SEC-29), real provider, hosted KV/DO behaviour, `worker/test/live.mjs` (production).
- Open findings are listed in §6.

## SC Inspector independent review

- Stage 1 (review of `f4f1231`): done by SC Inspector, verdict **PASS WITH CONDITIONS**. See `docs/V2_PHASE1_INSPECTOR_REPORT.md`.
- Stage 2 (the integrated candidate, before the step-6 fixes): **Independently reviewed (PASS WITH CONDITIONS)**, all findings Low. The step-6 fixes are Implemented / Tested locally and **not re-reviewed**. The Inspector report carries an "Integrator response" section.

---

## 1. Starting branch and exact starting commit

`Gabii2178-patch-1` at `f4f1231a2a7de947cabd158c2993507e8b65ed32` ("Phase 1: backend security foundation (review, remediations, migration design)"), parent `9a8088ff2f4fdddae4bce149eae93582f1283788`. Verified with `git ls-remote origin refs/heads/Gabii2178-patch-1` on 6 Dec 2026 before the worktree was created; the worktree started clean (0 changed paths).

## 2. Final branch and exact final commit

No new commit exists. Final state at the time of writing: **integration candidate, uncommitted** [closure correction: now commit ee8607f, pushed; CI run 47600768734 passed], in `/workspace/p1-integration` (detached at `f4f1231`, all changes staged). The final commit SHA will exist only after the coordinator's push; it must be recorded then.

## 3. Each bot's assigned task and completion status

| Role (t339u) | Bot | Task | Status (evidence label) | Files delivered / integrated |
|---|---|---|---|---|
| Minibot 1 Security Architect | SC Scout | Independent review of f4f1231; revised security review and vulnerability register | Delivered; Inspected. Review integrated (replaced), annotated | `docs/V2_PHASE1_SECURITY_REVIEW.md`; register in `phase1-team/security-architect/` (not in repo) |
| Minibot 2 Auth & Session Engineer | SC Gatekeeper | Auth/session hardening: MIG-01 interim, SEC-25/26/27/30, SEC-12, F1 split-origin, F3, DEF-1, mail cap, enumeration | Delivered; Implemented, Tested locally; integrated. MIG-03 DEFERRED, D1 pending | `worker/src/accounts.js`, `worker/src/oauth.js`, `site/app.js` (flagged), `worker/test/accounts.mjs`, `worker/test/oauth.mjs`, `worker/test/phase1-security.mjs`; flagged `worker/src/docs.js` (SEC-27) |
| Minibot 3 Rate Limit & API Security | SC Admin | Limit inventory, shared-limiter assessment, H1/H2/M1-M3/L1, SEC-28, DEF-1, DEF-2, Retry-After, Ops review | Delivered; Implemented, Tested locally; integrated. M4, L2-L5 not done | `worker/src/ratelimit.js` (new), `worker/src/request-guard.js` (new), `worker/src/ops/auth.js`, `worker/src/index.js` (flagged), `worker/src/docs.js` (flagged), `scripts/test-all.mjs` (flagged), `worker/test/ratelimit-shared.mjs` (new) |
| Minibot 4 Migration & Recovery | SC Agreements | Migration, recovery and B5 design revision 2 (MIG-01..06, invariants I1-I8, stages S0-S7, D1-D9) | Delivered; Inspected (design only). Integrated (replaced) | `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` |
| Minibot 5 Testing & Regression | SC Messenger | Independent test matrix on f4f1231 (both Nodes); gap suite; expected-failure regressions; defect reproductions | Delivered; Tested locally; integrated and registered | `worker/test/phase1-testing-gaps.mjs`, `phase1-claim-oauth-regressions.mjs`, `phase1-session-race-regressions.mjs`, `phase1-testing-defects.mjs` (all new), `scripts/test-all.mjs` |
| Minibot 6 Independent Inspector | SC Inspector | Stage 1 review of f4f1231; Stage 2 of the integrated candidate | Stage 1 delivered (Independently reviewed: f4f1231 only). Stage 2 delivered later (PASS WITH CONDITIONS; closure correction: it is no longer pending). Final review of the closure commit `00264a1`: PASS WITH CONDITIONS | `docs/V2_PHASE1_INSPECTOR_REPORT.md` (Stage 1 and Stage 2) and `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md` (final review) |
| Coordinator / integrator | Grok Bot | Integration, conflict resolution, consolidated docs, test matrix | Done; pushed as ee8607f (closure correction) | integration edits listed in §4 and §11 |

## 4. Actual files changed by each bot (as integrated)

- **SC Gatekeeper:** `site/app.js`, `worker/src/accounts.js`, `worker/src/oauth.js`, `worker/test/accounts.mjs`, `worker/test/oauth.mjs`, `worker/test/phase1-security.mjs`; plus the one-line `docs.js` `auth()` change (SEC-27, delivered as a flagged diff).
- **SC Admin:** `worker/src/ratelimit.js` (new), `worker/src/request-guard.js` (new), `worker/src/ops/auth.js`, `worker/src/index.js`, `worker/src/docs.js` (Retry-After on three 429s), `worker/test/ratelimit-shared.mjs` (new), `scripts/test-all.mjs`.
- **SC Messenger:** `worker/test/phase1-testing-gaps.mjs`, `worker/test/phase1-claim-oauth-regressions.mjs`, `worker/test/phase1-session-race-regressions.mjs`, `worker/test/phase1-testing-defects.mjs` (all new), `scripts/test-all.mjs`.
- **SC Scout:** `docs/V2_PHASE1_SECURITY_REVIEW.md`.
- **SC Agreements:** `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md`.
- **SC Inspector:** `docs/V2_PHASE1_INSPECTOR_REPORT.md` (new).
- **Integrator (Grok Bot):** `site/app.js` (login-CSRF guard on the `#session=` hand-off; step 6: one-time value, marker cleared on every load), `worker/src/oauth.js` (step 6: `n` validated and stored as `hn`, `done.js` clears the marker on the same-origin path and echoes `n` cross-origin), `site/test/oauth-handoff-browser.mjs` (new, step 6), `worker/test/phase1-security.mjs` and `worker/test/oauth.mjs` (step 6 checks), `worker/test/accounts.mjs` (check 20, SEC-27), `worker/test/phase1-claim-oauth-regressions.mjs` (SEC-27 block adapted, header), `worker/test/phase1-session-race-regressions.mjs` and `phase1-testing-defects.mjs` (header comments only), `scripts/test-all.mjs` (merged registration; step 6: `oauth-handoff-browser` in the browser group), `worker/src/index.js` (two PayPal-route lines restored to f4f1231, see §11), and the docs: this report, `V2_API_SECURITY_CONTRACT.md`, `V2_DELIVERY_LEDGER.md`, `V2_GAP_REGISTER.md`, annotations in the review and design, Stage 2 section in the Inspector report.

Exact `worker/src/index.js` edits in the candidate (coordinator-owned file; all from SC Admin's FLAGGED diff, minus two restored lines):
1. Imports `createLimiter`, `guardLogin`, `guardForgot` (ratelimit.js) and `guardUnauthPost`, `CSRF_GUARDED_ROUTES`, `guardNullBody`, `NULL_BODY_GUARDED_ROUTES` (request-guard.js).
2. The inline `hits` Map limiter is replaced by `createLimiter()`; `rateLimited`, `overLimit`, `retryAfter` keep their names and limits.
3. `DOC_LIMITS.authFailHardPerIp: 60` added; `tooMany(h, key, error)` takes an optional message; new `authFailLimited(h)` (429 + `Retry-After: 60`) for `D.noteAuthFailure`.
4. DEF-2: the `/doc/*` + `/account/*` principal block checks `afh:` before lookup, resolves the caller, and counts `af:`/`afh:` only for a bad credential.
5. SEC-28 `guardUnauthPost` and DEF-1 `guardNullBody` run before the account handlers listed in request-guard.js.
6. `/account/login` → `guardLogin(...)`, `/account/forgot` → `guardForgot(...)` around the existing handlers.
7. Every other `rateLimited` 429 on account and doc routes now returns `tooMany(...)` (same message, plus `Retry-After`). Not changed: `/account/paypal-order`, `/paypal-capture`, `/paypal-sub`, `/redeem`, `/verify`, `/check`.

## 5. Implemented security improvements (candidate; Implemented, Tested locally)

| ID | Improvement | Where |
|---|---|---|
| SEC-24 / MIG-01 | Interim `409 claim-oauth-only`: a provider-only session cannot claim a key; nothing moved, key kept | accounts.js `claim` |
| SEC-30 | Cold OAuth auto-link to a password account clears the password and revokes all sessions (**behaviour change**) | oauth.js `linkIdentity` |
| SEC-25 | `sessrev:` revocation marker and re-read before renewal | accounts.js |
| SEC-26 | Session index re-read/merge; `acct.sva` on revoke-all | accounts.js |
| SEC-27 | Retired account's key refused; claim deletes `kh` on the retired record | docs.js `auth`; accounts.js `claim` |
| SEC-28 | Origin allow-list + JSON Content-Type on `/account/new`, `/register`, `/forgot` | request-guard.js; index.js |
| SEC-29 / F1, S2-F1 | Split-origin OAuth: top-level GET start, allow-listed `return`, `#session=&n=` hand-off, tab-scoped single-use acceptance guard with a one-time value | oauth.js; site/app.js |
| SEC-04 / F3 | Refusal tests prove the bind check (token exchange never called) | phase1-security.mjs |
| SEC-12 | Hash `alg`/`iter`, upgrade on login | accounts.js |
| SEC-11 (part), ADM-H1/H2/M1 | Per-email login (10/15 min) and forgot (3/h) limits, global via the existing `GIFT_LOCK` DO; confirm/reset mail 5/h per email | ratelimit.js; accounts.js `takeMailSlot` |
| ADM-M2/M3 | Expiry-first eviction; IPv6 /64 buckets | ratelimit.js |
| ADM-L1 | 30 s Access-certs failure backoff | ops/auth.js |
| DEF-1 | Non-object JSON body → 400 (router and handler) | request-guard.js; accounts.js |
| DEF-2 | Lookup before `af:`; `afh:` 60/min hard ceiling | index.js |
| Retry-After | On every account/doc 429 (not payment routes) | index.js; docs.js |
| Enumeration | Unverified login: generic 401 + silent resend | accounts.js `login` |

## 6. Unresolved security issues

SEC-09 (anonymous creation, B5), SEC-10 (non-expiring keys), SEC-11 (per-IP limits still per isolate), SEC-13, SEC-14, SEC-15 (payments), SEC-22, SEC-23, SEC-31, SEC-32..34 (Info), MIG-02, MIG-03 / Inspector F4, MIG-04 (Lifetime downgrade; payments excluded), ADM-M4 (`/ipn`, `/paypal-webhook`; payments excluded), ADM-L2..L5, residual races of SEC-25/26 (need a DO), D1 provider copy on claim, real-browser verification of SEC-07 and SEC-29, and **S2-F2 / GAP-REC-OAUTH-1** (a Google-only account has no password-reset path after SEC-30; owner decision O1). Open Inspector conditions with owners: S2-F3 = F2, SEC-07 not browser-checked (owner: coordinator + owner approval of a preview deploy; next: preview verification gate before Phase 2); S2-F4 = F4, `ownsData` trusts the `adoc:` index (owner: SC Gatekeeper + SC Agreements, decision D7; next: Phase 2). Details: gap register §8.

## 7. Migration and recovery design

`docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` (SC Agreements, revision 2): data model at f4f1231, invariants I1-I8, paths A-D, recovery, Phase 2 proposals, owner-set design, stages S0-S7 with validation and rollback, B5/SEC-09 contract, test plan, decisions D1-D9. Integration note at the top: **MIG-01 now has the interim 409** in the candidate. Design only; no migration run, no customer data read or written.

## 8. Automated test results (this candidate, local)

Command: `scripts/test-all.mjs --group worker,payment-local,ops,preview,site` (fast) and `--group browser`, run serially by `/workspace/signedchange-reports/phase1-team/integration/run-tests.sh`. Miniflare and local headless Chrome only; no network to Cloudflare, no email, no payment provider.

| Group | Node 24.22.1 | Node 22.23.5 |
|---|---|---|
| Fast, round 1 (before step 6) (worker, payment-local, ops, preview, site) | 44/44 suites, 1197 checks pass, 0 fail | 44/44 suites, 1197 checks pass, 0 fail (second full run; the first full run was 43/44, 1149 pass: `trust` exited 1 on a local loopback socket error after 107 s, in the same run where `confirming` took 225 s instead of ~2 s; `trust` + `confirming` alone then passed 55 + 6, and the full rerun passed. Both logs kept) |
| Fast, **after step 6** | 44/44 suites, 1201 checks pass, 0 fail | 44/44 suites, 1201 checks pass, 0 fail |
| Browser, round 1 (before step 6) | 8/8 suites, 429 checks pass, 0 fail | 8/8 suites, 429 checks pass, 0 fail |
| Browser, **after step 6** (adds `oauth-handoff-browser`, 8 checks) | 9/9 suites, 437 checks pass, 0 fail | 9/9 suites, 437 checks pass, 0 fail |

Step 6 additions (both Nodes, logs `node24-*`/`node22-*` in the integration folder; round 1 logs in `round1/`): `oauth-handoff-browser` (new browser suite, 8 checks); `phase1-security` 41 (was 38); `oauth` 51 (was 50). The Node 22 fast run passed on the first attempt this time (no `trust` stall).

New suites in the worker group (both Nodes): ratelimit-shared 85, phase1-testing-gaps 60, phase1-claim-oauth-regressions 10, phase1-session-race-regressions 7, phase1-testing-defects 7; accounts 42 (was 41 in Gatekeeper's run; +1 SEC-27 check 20).

Baseline for comparison (not rerun by the integrator): `f4f1231` as delivered, reported by SC Messenger and SC Inspector: fast 39/39 suites, 1008 checks, 0 fail on both Nodes; browser 8/8, 429 checks (Messenger, both Nodes). Before the fixes Messenger's regression suites failed 6/10 (claim-oauth), 4/7 (session-race) and 7/7 (defects) on f4f1231.

Not run: `worker/test/live.mjs` (calls production; excluded by the runner and the brief). Not tested in CI.

## 9. Node 22 and Node 24 results

See §8. Both versions were run: Node 24.22.1 (system `/usr/local/bin/node`) and Node 22.23.5 (`/workspace/tools-node22/node_modules/node/bin/node`). Version files: `node24-version.txt`, `node22-version.txt` in the integration log folder.

## 10. Independent Inspector findings

Stage 1 (f4f1231): PASS WITH CONDITIONS. F1 (SEC-04 fails on the production split origin), F2 (SEC-07 not browser-verified), F3 (two refusal tests not proving the bind check), F4 (`ownsData` trusts `adoc:`), F5 (stale "uncommitted" line). Candidate position (integrator's claim, not Inspector-verified): F1 Implemented/Tested locally; F2 open; F3 addressed; F4 open; F5 corrected (Appendix A.3). Stage 2: **Independently reviewed (PASS WITH CONDITIONS)**: S2-F1 (marker/test gap) fixed at step 6, Implemented / Tested locally, not re-reviewed; S2-F2 (Google-only recovery after SEC-30) deferred to the owner as O1; S2-F3 (= F2, SEC-07 browser check) and S2-F4 (= F4, `ownsData`) open. Details: `docs/V2_PHASE1_INSPECTOR_REPORT.md`, "Integrator response".

## 11. Integration conflicts and how they were resolved

| # | Conflict | Resolution |
|---|---|---|
| C1 | `scripts/test-all.mjs`: Admin added `ratelimit-shared`, Messenger added `phase1-testing-gaps` on the same line (3-way merge conflict) | Merged by hand: both, plus `phase1-claim-oauth-regressions`, `phase1-session-race-regressions`, `phase1-testing-defects` as instructed |
| C2 | `ratelimit-api.patch` already contained the three FLAGGED diffs byte-for-byte | Applied the patch once; confirmed each FLAGGED diff is present with `git apply -R --check` (no double application) |
| C3 | `phase1-claim-oauth-regressions` SEC-27 block failed (2 checks): its setup retired an account by claiming from an OAuth-only session, which Gatekeeper's MIG-01 interim now refuses with 409 | Test adapted, not dropped: (a) asserts the provider-only claim is refused, retires nothing and the key still works; (b) seeds the pre-fix F-05 shape (retired record that kept `kh`) in local KV and asserts 401 on `/account/me` and `/doc/draft`. Now 10/10 |
| C4 | Messenger's three suites said "not registered / expected to fail" | Header comments updated to reflect registration; assertions unchanged |
| C5 | DEF-1 fixed twice (Admin router guard, Gatekeeper handler) | Both kept; same generic `400 Bad request.`; the router guard answers first. Unauthenticated `/account/claim` with a `null` body now gets 400 instead of 401 (reveals nothing) |
| C6 | Mail limits layered: Gatekeeper 5 confirm/reset mails per email per hour (KV `rl:mail:`), Admin forgot 3 per email per hour (DO `rl:forgot:`) | Both kept; effective forgot limit 3/h, verification resend 5/h. Documented in the contract |
| C7 | Admin's M1 note assumed unverified login answers 403; Gatekeeper changed it to the generic 401 | No code conflict: guardLogin refunds only on 200, so both 401 and 403 keep the slot. All ratelimit-shared checks pass |
| C8 | Admin's diff added `Retry-After` to the 429s of `/account/paypal-order`, `/paypal-capture`, `/paypal-sub` | Restored those two router lines to f4f1231 so no payment route changes in Phase 1. No test depends on them |
| C9 | Gatekeeper's `site/app.js` `#session=` hand-off accepted any matching fragment, so a crafted link could sign a victim's browser into the sender's account (login CSRF, INT-1) | Integrator added a `sessionStorage` marker set when this tab starts Google sign-in; the fragment is accepted only with a marker under 10 minutes old, else discarded. Round 1: Inspected only. **Step 6 (S2-F1):** marker cleared on every page load and by `done.js` on the same-origin path; one-time value `n` generated by the tab, validated and stored by the Worker (`hn`), echoed in the fragment and compared; browser test added (8 checks) plus 4 worker checks. Implemented / Tested locally, not re-reviewed |
| C10 | SEC-27 docs.js diff had a comment header | Applied with `git apply` (header ignored); test proposal converted into `accounts.mjs` check 20 |

`site/app.js` safety review (flagged file; updated at step 6): the Google button now navigates top-level to `API + /account/oauth/google/start?return=<origin>/app.html#account`; non-Google providers keep the pending message. The server validates `return` (allow-listed origin, https, `/app.html`, no query, `#account` only), so no open redirect. `done.js` re-validates before navigating. The token travels in a URL fragment (never sent to a server, not in Referer) together with a one-time value `n`, and is removed with `history.replaceState`; the starting tab accepts it only once, only with the matching `n`, and only within 10 minutes. On the preview the API constant is rewritten to the same origin, so the flow stays same-origin there. Residual: SEC-13 (token in localStorage) unchanged.

## 12. Updated delivery ledger

`docs/V2_DELIVERY_LEDGER.md` §10 (Phase 1 multi-agent integration).

## 13. Updated cumulative gap register

`docs/V2_GAP_REGISTER.md` §8 (new gaps SEC-24..34, ADM-*, DEF-1/2, MIG-02..04, INT-1; updates to SEC-11/12/13/22, G10, G11; unresolved risks).

## 14. Unauthorized actions

None by the integrator: no commit, push, merge, deploy, Cloudflare/KV/DO/D1/DNS/route/secret change, PayPal/payment, Gemini, email, `MAIL_SEND_ENABLED`, pricing, Lifetime or customer-data action; no secrets printed or written. The implementer reports state the same for their worktrees (not independently verified here beyond the diffs, which touch only the files listed in §4). Disclosures: (a) the integration worktree was registered with `git worktree add` from `/workspace/sc-deploy-61c464b`'s repository (adds worktree metadata under its `.git`; its working tree and branch were not touched); (b) while restarting the integrator's own test matrix, a broad `pkill -f "scripts/test-all.mjs --group"` was used, which could also have stopped another agent's local test run on the shared box if one was running at that moment (no such process was visible afterwards).

## 15. Does Phase 1 meet its acceptance criteria?

**Not yet.** Local evidence is complete for the candidate (both Node versions, fast and browser groups green, regressions registered). Inspector stage 2 returned PASS WITH CONDITIONS (all Low); the S2-F1 fix is not yet re-reviewed. Still missing before acceptance: CI on the pushed commit; owner decisions in §17; and, before any production deploy, a real-browser check of SEC-07 and SEC-29 on an owner-approved preview deploy.

## 16. Recommended next step

1. Optional: SC Inspector re-reviews the S2-F1 change (small: `site/app.js`, `oauth.js` hand-off, three test files).
2. The coordinator pushes via the cloud agent prompt `phase1-team/integration/push-prompt*.txt` one commit to `Gabii2178-patch-1` (normal push, required HEAD `f4f1231`) and records the SHA and CI result.
3. Owner decisions in §17: D1, O1 (Google-only recovery) and the lockout trade-off first.
4. Stop. Phase 2 and any preview deploy need separate owner approval.

## 17. Owner decisions (one place)

| # | Decision | Source | Default in the candidate |
|---|---|---|---|
| D1 | MIG-01: copy provider identities on claim (recommended) or keep refusing provider-only claims; approve a read-only S0 inventory for existing victims | Agreements | Refuse (interim 409); no inventory run |
| D2 | After path B, keep the bearer key working or retire it | Agreements | Keep (unchanged) |
| D3 | Key and view-link expiry/revocation policy (SEC-10) | Agreements | No expiry (unchanged) |
| D4 | B5: `LEGACY_CREATE_CUTOFF`, transition window, whether `/account/new` stops minting under `enforce` | Agreements | Anonymous creation still allowed |
| D5 | Protect `life` from downgrade in `grantPro` (payment flow; explicit approval needed) | Agreements | Unchanged (MIG-04 open) |
| D6 | Approve path C owner-set merge for Phase 2 | Agreements | Not built |
| D7 | Claim race (MIG-03): DO-serialise claim or accept and document | Agreements | Not built |
| D8 | Retention: 2-year document TTL and `adoc:`/photo TTL misalignment | Agreements | Unchanged |
| D9 | Production fingerprint epoch: deploy-time `sc:fp-epoch:v1` or pin `SC_LEGACY_FP_CUTOFF` | Agreements | Unchanged |
| L1 | **Login lockout trade-off:** 10 attempts per email per 15 minutes means anyone who knows an email can lock it out of password login for up to 15 minutes (OAuth unaffected). Threshold and key shape | SC Admin | 10 / 15 min per email, refund on success |
| O1 | **Google-only account recovery after SEC-30** (Inspector S2-F2; gap GAP-REC-OAUTH-1). After a cold Google link the password is cleared, and `forgot` issues a reset only when a password exists, so the account has no password-reset path; if Google access is lost there is no recovery. Options: (a) allow `forgot` to set a first password (needs a verified-email proof; reintroduces a password credential); (b) Google remains the only recovery path; (c) a support-assisted path (staff action through Ops, audited). **Recovery policy is not changed in the candidate** (boundary 16) | SC Inspector / SC Gatekeeper | Option (b) by default, unchanged code |
| B1 | **SEC-30 behaviour change:** the first *cold* Google sign-in to an existing password account with the same email (verified or not) links Google, **clears the password** and **signs out all other sessions**; the owner then signs in with Google or uses "forgot password". Signed-in linking keeps the password | SC Gatekeeper | Enabled |

---

## Appendix A. First-pass report (f4f1231, owner brief t338u)

Kept for the record. Numbers and statuses in this appendix describe the first pass at f4f1231, not the integrated candidate.

### A.1 Findings

Full detail is in `docs/V2_PHASE1_SECURITY_REVIEW.md`.

| Severity | Count | IDs |
|---|---|---|
| High | 2 | SEC-01 (session owners refused on own PDF/status), SEC-07 (OAuth completion blocked by preview CSP) |
| Medium | 6 | SEC-02 (evicted sessions alive), SEC-04 (OAuth login CSRF), SEC-06 (claim strands data), SEC-09 (anonymous creation, B5), SEC-10 (legacy keys never expire), SEC-11 (per-isolate limits, no per-account login throttle) |
| Low | 9 | SEC-03, SEC-05, SEC-08, SEC-12, SEC-13, SEC-14, SEC-15, SEC-22, SEC-23 |
| Info | 6 | SEC-16 to SEC-21 |

Correction to Phase 0: B13 "no deletion route" is wrong. Deletion exists as `POST /doc/cancel` with `{"action":"delete"}`, owner-checked in the coordinator.

### A.2 Recommendations (not implemented in Phase 1)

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

### A.3 Implemented

These first-pass changes were made on top of 9a8088f and are committed on `Gabii2178-patch-1` as `f4f1231a2a7de947cabd158c2993507e8b65ed32` (corrected at integration; Inspector F5: the earlier text said they were uncommitted).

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

### A.4 Integrated

All changes are wired into the real request path through the existing router. The exact `worker/src/index.js` edits (coordinator-owned file) are:

1. `export default { fetch }` now wraps a new `async function handle(req, env)` in try/catch (SEC-08). The body of `handle` is the previous `fetch` body, unchanged.
2. `/doc/pdf`: `D.pdfResponse(req, url, env, h, ip)` became `D.pdfResponse(req, url, env, h, ip, principal)` (SEC-01).
3. `/doc/status`: `D.docStatus(req, url, env, h, ip)` became `D.docStatus(req, url, env, h, ip, principal)` (SEC-01).
4. New route `GET /account/oauth/done.js` → `Oauth.doneScript()`, placed before the provider regex (SEC-07).

Other wiring:
- `scripts/test-all.mjs`: `phase1-security` added to the worker group.
- `preview-entry.js` was **not** changed. Its CSP stays as strict as before, and `/account/*` already passes through it.

### A.5 Tested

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

### A.6 Rate limiting (brief 2C)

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

### A.7 Outstanding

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

### A.8 Blocked

| Item | Blocked on |
|---|---|
| Real-provider verification of SEC-04 (success path) and SEC-07 | A preview deploy (needs separate owner approval per exact commit) plus an owner-run Google sign-in |
| SEC-11 implementation | Owner approval of the shared-limiter plan |
| SEC-15 | Phase 6 (payments excluded from Phase 1) |
| SC Inspector review | Coordinator, after push |

### A.9 Changed-file list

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

### A.10 Excluded actions: confirmation

- No deployment (preview or production) and no merge to main.
- No change to `signedchange-unlock`, Cloudflare bindings, KV, DO, D1, DNS, routes or secrets. No new infrastructure.
- No PayPal or payment-code change and no charges. No Gemini change. No email sent, and `MAIL_SEND_ENABLED` was not set.
- No pricing change, no Lifetime record touched, and no customer data deleted or reset.
- No full authentication migration and no visual redesign.
- No secret appears in any file, log or prompt produced.
- Phase 2 has not been started.
