# SignedChange V2 — Delivery ledger

> **Closure correction (Phase 1 closure integrator, 6 Dec 2026, WAT).** The Phase 1 integration candidate described in this file is commit `ee8607f6f0035a32cc0d57da7c223b4846a6221e` on `Gabii2178-patch-1`. It is **pushed**, and GitHub Actions run 47600768734 passed on it. Statements below that the candidate is "uncommitted", "staged" or "not pushed" are historical. Where this banner and the body disagree, this banner and the closure reports (`docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md`, `_AUTH_RECOVERY_CLOSURE.md`, `_RATE_LIMIT_CLOSURE.md`, `_DATA_CLOSURE.md`, `_FINAL_TEST_REPORT.md`) take precedence. No status in this file is ACCEPTED.

The "Phase 1 integration" sections below were written before the push. The closure entries are at the end of this file.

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

Prepared 1 December 2026, 03:01 WAT (Africa/Lagos, UTC+1). Owner request t304u, Phase A documentation. Prepared by SC Scout. This ledger records the state established by the read-only Phase A audit. It is not an acceptance decision.

**Source of truth:** `docs/V2_PHASE_A_ENVIRONMENT_AUDIT.md` (commit `7027982c1196131f8dd21089264f326abe31e507`, SHA-256 `96dad26c47da3a1c5cc8d1e9f05635c2723a0de30719bf0a6e407f48be33adc7`). Supporting evidence: `/workspace/signedchange-reports/phase-a/` (test logs, network audit, screenshots), `docs/v2-traceability-register.md`, `docs/v2-auth-completion-report.md`, and the 30 November 2026 full status report (used only where Phase A itself relied on it).

**Nothing in this ledger is ACCEPTED.** Only the owner can mark a requirement ACCEPTED. No status below is ACCEPTED or DONE.

**No commit, push or deploy was authorised for this documentation task.** These files are local working-tree additions only.

**Current baseline**

| Item | Verified value |
|---|---|
| Authorised branch | `Gabii2178-patch-1` |
| Branch tip of this clone | `7027982c1196131f8dd21089264f326abe31e507` (docs-only commit; Phase A audit report; **not deployed**) |
| Code served by the preview | `b1259558da0494ab717f5a220ff18bb31198de3f`, plus the box-only wrapper `preview-entry.js` |
| Preview Worker | `signedchange-v2-preview` |
| Active preview deployment | `bf7536b1-fdf1-4a4e-97f8-5b23d2394063` / version `e2bfb344-6e9e-4f17-949a-a7fc474b3f28` (number 14), 1 December 2026, 01:42:09 WAT |
| Preview URL | `https://signedchange-v2-preview.signedchange.workers.dev` |
| Production Worker / site | `signedchange-unlock` / `https://signedchange.com` — identification only; settings, secrets and data were not read |

“Visibly verified” means the Phase A auditor saw the behaviour in the live preview browser on 1 December 2026. “Local TESTED” means the named suite was run that day on a fresh clone of `b1259558`. A local test is not a preview test. A successful deployment is not owner acceptance.

Requirement IDs in the first tables come from the Phase A audit. Where `docs/v2-traceability-register.md` describes the same item without an ID, the crosswalk in section 3 records that mapping. Phase A is the independent check; the older register was self-reported by the implementing agent.

---

## 1. Status summary

> **Integration update (t318u, 1 Dec 2026, ~04:45 WAT):** statuses for the integrated working tree are in **section 8**. Sections 1–7 are kept unchanged as the Phase A / Scout record. Nothing is ACCEPTED; nothing new is DEPLOYED.

Primary status is the single bucket used for the counts. Qualifiers (live verification, configuration, integration) are in the table and must not be ignored. Compound rows are not counted twice.

| Primary status | Count | IDs |
|---|---|---|
| DEPLOYED | 15 | A-1, A-2, A-3, A-4, A-5, A-6, O-1, O-4, D-1, D-2, D-3, D-4, D-5, I-1, T-1 |
| BLOCKED (configuration; also deferred by the owner) | 2 | O-2, O-3 |
| IMPLEMENTED, live behaviour NOT VERIFIED | 1 | E-1 |
| IMPLEMENTED, NOT INTEGRATED | 3 | E-2, AD-1, BILL-1 |
| IN PROGRESS | 2 | D-6, REG-1 |
| NOT STARTED | 8 | D-7, PR-1, ISO-1, PAY-PREV-1, CMP-1, PDF-ARCH-1, BK-EXP-1, CI-1 |
| DEFERRED | 1 | PAY-1 |
| **Total requirements in this ledger** | **32** | |

Of the 15 DEPLOYED rows, several still have important limitations (real email and Google login not verified; no preview document was created during the audit; identity has no provider; field comparison exists but a rendered side-by-side view does not). Those limitations are remaining work, not tacit acceptance.

---

## 2. Requirements

### Authentication and accounts

| ID | Requirement | Status | Evidence (Phase A, 1 Dec 2026) | Remaining work | Older register |
|---|---|---|---|---|---|
| A-1 | Email/password registration, PBKDF2-SHA-256 (100000 iterations) | DEPLOYED (local TESTED) | `worker/src/accounts.js` `register`. `node test/accounts.mjs` 26/26. Account form visible EN/FR on the preview. Registration was not submitted on the preview. | Do not treat the preview form as a live delivery test. Submitting it may now send a real provider email. | Email/password registration; Password hashing |
| A-2 | Email verification token and `app.html#verify=` link | DEPLOYED (local TESTED); real delivery NOT VERIFIED | Token stored as a hash; HTTP does not return the token; expiry and replay rejected (`accounts.mjs` 26/26). Link behaviour locally tested. Not exercised in the preview browser. | Prove live delivery after the owner confirms the sending domain is verified and approves a real test email. Sending-domain status is unknown. | Email verification token; Email verification link |
| A-3 | Login and generic auth errors | DEPLOYED (local TESTED) | `accounts.js` `login`. Unknown and wrong passwords share one error. Form visible on the preview. | Unverified accounts cannot log in until mail works. Live login on the preview was not performed. | Login; Generic auth errors |
| A-4 | Forgot password and reset; reset revokes sessions | DEPLOYED (local TESTED); real delivery NOT VERIFIED | `accounts.js` `forgot`/`reset`. Reset is single-use, expires, and revokes sessions. Unknown address gets the same public response. Link visible on the preview. | Same live-delivery proof as A-2. | Forgot password and reset link |
| A-5 | Sessions, expiry, renewal, logout, revocation, device list | DEPLOYED (local TESTED) | Session token `v2s.*`. Renewal inside seven days of expiry. Logout and revoke set `revoked`. `GET /account/sessions` does not include the session secret. Heading “Sessions on this account” visible on the preview. | Exercise a live session on the preview once login can complete. | Sessions, expiry, renewal, logout, revocation; Device list |
| A-6 | Claim an existing bearer key | DEPLOYED (local TESTED) | Claim keeps the old account id and documents. A second verified email cannot take them. The old key stops only after a successful claim. `accounts.mjs`, `access.mjs` 14/14. “Claim an existing key” visible on the preview. | — | Claim existing bearer account |

### Sign-in providers

| ID | Requirement | Status | Evidence (Phase A, 1 Dec 2026) | Remaining work | Older register |
|---|---|---|---|---|---|
| O-1 | Google OAuth (authorization code, PKCE, JWKS, issuer/audience/expiry/nonce, single-use state) | DEPLOYED; configuration present; live login NOT VERIFIED | `worker/src/oauth.js`, `oauth-claims.mjs`. `node test/oauth.mjs` 48/48 (local token server only). Live `GET /account/oauth/providers` returns `google: ready`. Google button enabled on the preview. `/start` was not called (it writes state to KV). | One real Google login on the preview, after owner approval. Redirect URI registration at the provider was not verifiable from the audit. Credentials pasted in chat should be rotated after testing (see GAP-A5-3). | Google authorization-code sign-in; Provider linking (tested locally) |
| O-2 | Apple OAuth | DEPLOYED; BLOCKED (configuration). Credentials are deferred by the owner. | Code and local tests exist (`oauth.mjs` used a generated key, not an Apple key). Preview button shows “configuration pending”. | Do not present Apple as a working option to customers. Do not configure Apple until the owner has membership and authorises it. | Apple authorization-code sign-in; Apple client-secret JWT |
| O-3 | Microsoft OAuth | DEPLOYED; BLOCKED (configuration). Credentials are deferred by the owner. | Code and local tenant-issuer tests exist. Preview button shows “configuration pending”. | Do not present Microsoft as a working option to customers. Configure only when the owner authorises it. | Microsoft authorization-code sign-in; Microsoft tenant issuer |
| O-4 | Fixture OAuth and fake-mail isolation | DEPLOYED, TESTED | Fixture mode requires test-only flags and a test host; `ENVIRONMENT=preview` and `production` do not activate it. Fake mail is ignored for preview/production and for a non-test host. Preview bindings: `ENVIRONMENT=preview`; fixture and fake-mail transport bindings are not set. | Keep this isolation when preview configuration changes. | OAuth fixture isolation |

### Agreements and documents

| ID | Requirement | Status | Evidence (Phase A, 1 Dec 2026) | Remaining work | Older register |
|---|---|---|---|---|---|
| D-1 | Create, draft, send, sign, decline, cancel | DEPLOYED (local TESTED) | `worker/src/docs.js`. lifecycle 23/23, lifecycle-draft 31/31, sign-race 20/20, reliability 33/33, three-fixes 16/16, confirming 6/6. Wizard/catalogue visible EN/FR on the preview. | No document was created on the preview during Phase A (read-only). Preview write tests need owner approval. An older lifecycle flake (22/23 in an earlier addendum) was not proven gone forever; today’s run passed. | Invited signing without an account (related, also D-2) |
| D-2 | Access control and 14-day signing links | DEPLOYED (local TESTED) | `access.mjs` 14/14. Cross-account access returns 404 and does not move the document. Invited signing works without an account in local tests. | Not re-exercised with a live preview document in Phase A. | Cross-account document access; Invited signing without an account |
| D-3 | Field comparison | DEPLOYED (local TESTED) | `worker/src/compare.js`. `phase4.mjs` 14/14. | A rendered side-by-side compare is a separate requirement (CMP-1) and is NOT STARTED. | — |
| D-4 | Content-addressed photos | DEPLOYED (local TESTED) | `phase5.mjs` 12/12. | — | — |
| D-5 | Public verify page | DEPLOYED | `site/verify.html`, `verify.js`, `docs.js verifyDoc`. `m5-audit.mjs` 13/13. Verify page loads on the preview; API calls were same-origin only. | — | — |
| D-6 | Duplicate a signed document | IN PROGRESS; regression suspected | `site/app.js` history/duplicate. `node site/test/m4-browser.mjs` failed twice on 1 Dec 2026: run 1 **153/154**, run 2 **152/154**. Both failed “copying a signed document opens a new form and leaves the finished record signed” (`toast: no-signed`). Prior records showed 154/154. Root cause was not investigated (read-only audit). Run 2 also failed “no non-payment external host” because of a box Chrome extension (`chrome-extension://acfp…`), which is an environment artifact, not a product defect. | Investigate and fix, or explain, the signed-card-not-found failure. Also fix the hardcoded `/opt/cursor/artifacts` path that first crashed the browser suites. | — |
| D-7 | Owner PDF 503 on the preview — root cause and fix | NOT STARTED (root cause) | Earlier preview checks (t277u, summarised in the 30 Nov status report and restated by Phase A): the first owner-PDF request on a newly sent document returned 503; a later document returned a real PDF twice; the other account stayed 404. The failure did not hand another person’s file. Phase A did not reproduce it (a reproduction needs a preview write, which was not approved). Hypothesis only, not proven: a KV visibility lag right after send (`visibility` → 503 via `docs.js pdfResponse` → `lifeHttp` / gate codes `visibility`/`kv`/`coord`). | Reproduce on the preview with a test account after owner approval, then root-cause and fix. Do not treat the hypothesis as a finding. | PDF 503 on the preview |

### Interface, trust, mail, operations, pricing

| ID | Requirement | Status | Evidence (Phase A, 1 Dec 2026) | Remaining work | Older register |
|---|---|---|---|---|---|
| I-1 | English and French interface | DEPLOYED, TESTED | `site/i18n/*`. `i18n-coverage.mjs`: en 435 / fr 435 / 0 missing. `fr-coverage.mjs`: 38 pages, 0 uncovered. `fr-render.mjs`: PASS. French screenshots for all 8 preview pages (desktop and mobile). | — | — |
| T-1 | Display exchange rates and optional identity check | DEPLOYED (local TESTED); identity provider absent | `fx.js`, `identity.js`. trust 55/55, trust-browser 12/12. Preview `/fx/rates` and `/fx/suggest` returned 200. Identity mock binding is off; no provider is connected. Trust-browser: starting the check stays pending and the page cannot mark it verified. “Start optional check” is still visible. | Hide or disable the identity control until a provider exists, or connect a provider when authorised. | — |
| E-1 | Real email delivery for verification and reset | IMPLEMENTED; mail provider key present; NOT VERIFIED | Resend (then Brevo) adapters exist in `accounts.js`. The from-address binding is unset, so the code falls back to `support@signedchange.com`. Sending-domain status is unknown. No real email was sent in Phase A. | Confirm the sending domain is Verified. Then, with owner approval, send one real verification email on the preview. Until then, do not claim delivery works. See also GAP-A5-4. | Real email delivery |
| E-2 | Invitation email (“Email the link”) | IMPLEMENTED, NOT INTEGRATED | `worker/src/mail.js` `deliverInvitation` supports only the fake test transport. The UI button is visible in `app.html` and calls `/doc/invite`, which returns `not-configured` even though a live mail key is now configured for account mail. | Wire invitation mail to the existing live adapter, or hide “Email the link” until it is wired. | (Leftover: live verification and reset mail; invitations implied) |
| AD-1 | Administrator / operations dashboard | IMPLEMENTED (isolated), NOT INTEGRATED | `worker/src/ops/*` and `worker/ops-ui/*` exist but are not imported by `worker/src/index.js`. Preview `/ops/` returns 404. Billing-ops tests were not run (payment boundary). | Integration plan, then preview-only routing with access control. Do not expose it until authorised roles are enforced on both frontend and backend. | Administrator dashboard |
| PR-1 | Pricing presentation: $5 with $9 crossed out, $49/year with $60 crossed out, no Lifetime | NOT STARTED on live pages | Design only: `docs/design-system/16-proposed-pricing.md`, `docs/design-system/preview/pricing-*.html`. Live `pricing.html` still shows **$9/month and $49 one-time Lifetime**, with the note that checkout still charges those amounts. Seen on the preview in EN/FR, desktop and mobile. | Display-only change needs owner approval because it sits next to checkout. Do not change payment provider logic. | Proposed pricing on the live page |
| PAY-1 | Payment checkout | DEFERRED | PayPal, pricing, checkout and Gemini code were not changed in V2 work, by standing instruction. Payment suites were intentionally not run. Buy buttons still render on the preview; PayPal frames are blocked only by the box-only wrapper CSP. | Production checkout stays unchanged until a separate, explicit owner decision. Preview safety is a different requirement (PAY-PREV-1). | Payment checkout |
| REG-1 | Requirements traceability register | IN PROGRESS | `docs/v2-traceability-register.md` exists and is self-reported. This ledger and the Phase A audit are the independent check. There is no CI to enforce the tests. | Keep this ledger, the gap register and deployment history aligned with evidence. Add CI (CI-1). Never mark ACCEPTED except by the owner. | Traceability register (Phase A ID R-1; renamed here to avoid collision with risk R1) |

The Phase A table used ID `R-1` for the traceability register. This ledger uses `REG-1` for that requirement so it is not confused with unresolved risk **R1** (production PayPal on the preview). They are different items.

### Isolation, completeness leftovers, and engineering practice

These IDs are not in the Phase A section 3 table. They are required work called out in Phase A sections 4, 7 and 8, or carried from the leftover register and the earlier completeness audit as restated by Phase A. They are included so the ledger does not silently drop them.

| ID | Requirement | Status | Evidence (Phase A, 1 Dec 2026) | Remaining work |
|---|---|---|---|---|
| ISO-1 | Repository-owned preview isolation | NOT STARTED in the repository. Live preview API, storage and data are isolated by box-only files. | Phase A verified isolated preview KV `PAYMENTS` `a96987e4a2a74374bcd656275c16514b` and DO `GIFT_LOCK` `b326cdc93f244d0684761dcc2e05c909`, distinct from production identifiers. All 32 preview page loads sent SignedChange API calls only to the preview origin (zero requests to signedchange.com, signedchange-app.surge.sh or signedchange-unlock). The rewrite of API constants to `location.origin`, analytics stub, noindex, and `preview-entry.js` (including `frame-src 'none'` / `form-action 'self'`) live **outside Git**. The repository `site/*.js` still defaults to `https://signedchange-unlock.signedchange.workers.dev`. | Commit an environment-driven API origin (same-origin by default), a preview entry or wrangler `[env.preview]`, and a test that fails if built preview assets reference signedchange-unlock, surge.sh, or a live PayPal ID. A deploy built straight from the repo would point preview pages at the production API. |
| PAY-PREV-1 | Preview must not load production PayPal or allow a purchase to be started | NOT STARTED in repository-owned code. Live preview currently depends on the box-only wrapper header. | On all 12 `app.html` combinations (including #account and #create), the page loaded the live PayPal JS SDK twice, using the production client ID hardcoded in `site/app.js`, loaded paypalobjects.com logos, and posted to PayPal’s logger. The live subscription plan ID remains in deployed `app.js`. Monthly plans are created **in the browser** with that live plan ID (`actions.subscription.create`). Frames are blocked by `frame-src 'none'`; the hosted form is blocked by `form-action 'self'`. The Buy section is still visible. Payment routes return `404 "Payments are disabled in this preview."` | Neutralise payment UI in preview mode in committed code: do not load the production PayPal SDK, client ID, plan ID or checkout, and hide or disable Buy. Enforce with automated tests. Preserve production payment behaviour exactly. Owner approval is required before this change is pushed or deployed. |
| CMP-1 | Rendered side-by-side comparison | NOT STARTED | Phase A section 3 (limitation on D-3) and section 4 item 9, from the earlier completeness audit. Only a field change list exists. | Build and verify a rendered side-by-side compare on the preview. |
| PDF-ARCH-1 | Immutable stored PDF archive | NOT STARTED | Phase A section 4 item 9, from the earlier completeness audit. The 30 Nov status report states the PDF is rendered at download time. Not independently re-opened in Phase A beyond that restatement. | Decide whether an archived immutable PDF is still required; if it is, implement and verify it. |
| BK-EXP-1 | Bearer-key expiry and revocation | NOT STARTED | Phase A section 4 item 9, from the earlier completeness audit. The 30 Nov status report: sign-out on a key account only clears this browser; a copied key still works. Email-account sessions can be revoked (A-5). Not independently re-opened in Phase A beyond that restatement. | Add expiry/revocation for bearer keys if the requirement still stands. |
| BILL-1 | Billing package on the running worker | IMPLEMENTED (isolated), NOT INTEGRATED | `worker/src/billing/*` is not imported by the running worker. Payment implementation was not inspected, under the standing payment boundary. | Leave disconnected until a separate, explicit payment or billing authorisation. Not a Phase B authentication task. |
| CI-1 | `npm test` and CI for non-payment suites | NOT STARTED | `package.json` says “no test specified”. There is no CI workflow. Phase A risk R8. | Add `npm test` and a CI workflow that runs the non-payment suites, including a failure if preview isolation or production PayPal wiring regresses. |

---

## 3. Crosswalk to `docs/v2-traceability-register.md`

The older register has no requirement IDs. Phase A independently checked the same items against the live preview at `b1259558`. Where the older register said only IMPLEMENTED / TESTED, Phase A found the code **deployed** on preview version 14, except where noted below. This is not a silent upgrade: it is the later independent audit.

| Older register wording | Ledger ID | Agreement with Phase A |
|---|---|---|
| Email/password registration; Password hashing | A-1 | Agrees, and Phase A adds DEPLOYED |
| Email verification token; Email verification link | A-2 | Agrees that live delivery is not verified |
| Login; Generic auth errors | A-3 | Agrees |
| Forgot password and reset link | A-4 | Agrees that live delivery is not verified |
| Real email delivery | E-1 | Older register: BLOCKED — CONFIGURATION REQUIRED. Phase A: a live mail key is now present, but delivery and domain verification remain NOT VERIFIED. Do not treat this as unblocked. |
| Sessions, expiry, renewal, logout, revocation; Device list | A-5 | Agrees, and Phase A adds DEPLOYED |
| Claim existing bearer account | A-6 | Agrees |
| Invited signing without an account; Cross-account document access | D-2 (and D-1) | Agrees locally; not re-run as a preview write in Phase A |
| Google / Apple / Microsoft authorization-code sign-in | O-1, O-2, O-3 | Agrees that live provider login is not verified. Phase A additionally saw Google marked ready on the preview and Apple/Microsoft still configuration-pending. |
| OAuth fixture isolation | O-4 | Agrees |
| Provider linking; Apple client-secret JWT; Microsoft tenant issuer | O-1 / O-2 / O-3 | Local tests only, as the register said |
| Administrator dashboard | AD-1 | Agrees: not imported / not integrated |
| Proposed pricing on the live page | PR-1 | Agrees: NOT STARTED on live pages |
| PDF 503 on the preview | D-7 | Agrees: root cause NOT STARTED |
| Payment checkout | PAY-1 | Agrees: DEFERRED |

---

## 4. Test evidence recorded by Phase A

Run on 1 December 2026 on a fresh clone of `b1259558` at `/workspace/phaseA-b125955`, after `cd worker && npm ci && npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js`. Logs: `/workspace/signedchange-reports/phase-a/test-logs/`. Payment and production-contact suites were skipped on purpose.

| Command | Result |
|---|---|
| `node test/access.mjs` | 14/14 pass |
| `node test/accounts.mjs` | 26/26 pass |
| `node test/oauth.mjs` | 48/48 pass |
| `node test/phase4.mjs` | 14/14 pass |
| `node test/phase5.mjs` | 12/12 pass |
| `node test/lifecycle.mjs` | 23/23 pass |
| `node test/lifecycle-draft.mjs` | 31/31 pass |
| `node test/reliability.mjs` | 33/33 pass |
| `node test/sign-race.mjs` | 20/20 pass |
| `node test/three-fixes.mjs` | 16/16 pass |
| `node test/confirming.mjs` | 6/6 pass |
| `node test/m5-audit.mjs` | 13/13 pass |
| `node test/trust.mjs` | 55/55 pass |
| `node site/test/i18n-coverage.mjs` | PASS (en 435, fr 435, 0 missing) |
| `node site/test/fr-coverage.mjs` | PASS (38 pages, 0 uncovered) |
| `node site/test/fr-render.mjs` | PASS |
| `node site/test/trust-browser.mjs` | 12/12 pass |
| `node site/test/rc-hardening.mjs` | 17/17 pass |
| `node site/test/v2-acceptance.mjs` | 31/31 pass |
| `node site/test/m4-browser.mjs` | **FAIL** 153/154 (run 1) and 152/154 (run 2). Shared product failure: “copying a signed document…”. |

Passing worker suites in the table above total **311/311**. This ledger does not claim any other worker total. Site suites are reported independently and are not folded into that number.

**Skipped on purpose:** `live.mjs` (contacts the production Worker URL). `run.mjs`, `v2.mjs`, `v3.mjs`, `email.mjs`, `life.mjs`, `gift.mjs`, `smartsub.mjs` and `billing-*.mjs` (payment and billing, standing boundary).

The four browser suites first crashed because of a hardcoded artifact path, `/opt/cursor/artifacts` (EACCES). That directory was created on the box (not in the repository) and the suites were re-run.

Browser network audit: 8 pages × desktop (1440×900) and mobile (390×844) × EN and FR = 32 page loads. Raw data: `/workspace/signedchange-reports/phase-a/browser-network-audit.json`. Screenshots: `shot-{home,pricing,app,account,wizard,verify,sign,features}-{desktop,mobile}-{en,fr}.png` (32 files).

---

## 5. Mandatory A5 records (also in the gap register)

These six items are recorded explicitly, as required. None of them is marked verified beyond what Phase A actually showed.

1. **PayPal preview exposure (GAP-A5-1, risk R1, PAY-PREV-1):** production PayPal SDK, client ID and live plan load on the preview. The only safeguard is the box-only wrapper header. High severity.
2. **Missing repository-owned preview isolation (GAP-A5-2, risk R2, ISO-1):** isolation files are not in Git. A repo-only build would point at the production API. High severity.
3. **Credential rotation recommendation (GAP-A5-3, risk R4):** a Google client secret and a mail-provider key were pasted in chat (t294u). Rotation after testing is recommended. No secret values are recorded here. Medium severity. Owner decision.
4. **Email-delivery uncertainty (GAP-A5-4, risk R3, E-1, E-2):** a live mail key is configured, domain status is unknown, the from-address binding is unset, no real email has been sent, and invitation mail is not wired. Medium severity.
5. **Duplicate-document browser failure (GAP-A5-5, risk R6, D-6):** `m4-browser` failed the signed-document copy check twice (153/154 and 152/154). Root cause not investigated.
6. **PDF 503 uncertainty (GAP-A5-6, risk R7, D-7):** earlier preview 503 is on the record; root cause is not proven; not reproduced in Phase A.

---

## 6. What this ledger does not claim

- It does not mark any requirement ACCEPTED or DONE.
- It does not claim production readiness from preview-only evidence.
- It does not claim that real email was delivered, that Google login was completed, or that the sending domain is verified.
- It does not claim that the PDF 503 cause is known.
- It does not claim that versions 1–9 of the preview Worker, or any production settings, were reviewed in Phase A.
- It does not include the Phase A audit report itself as a requirement to rewrite. That report is preserved unchanged (`docs/V2_PHASE_A_ENVIRONMENT_AUDIT.md`).


---

## 7. SC Scout Phase A update (1 Dec 2026, ~03:35 WAT; working tree only, not committed)

| ID | Status | Evidence | Remaining |
|---|---|---|---|
| ISO-1 | IMPLEMENTED + TESTED locally (uncommitted). Not DEPLOYED. | `preview/wrangler.preview.jsonc` (preview name, preview KV `a96987e4…` re-read via Cloudflare GET 1 Dec, no routes, loopback PayPal stubs, `find_additional_modules: false`), `preview/check-preview-env.mjs`, `docs/V2_PREVIEW_DEPLOY_RUNBOOK.md`; Wrangler 4.169.1 `--dry-run` shows only preview bindings. Guard files from `/workspace/sc-paypal-guard` copied in unmodified for testing. | Commit (with the guard, which the coordinator pushes), owner decision on `GOOGLE_CLIENT_ID` (runbook step 0), approved preview deploy, then deployed-version and live evidence. |
| PAY-PREV-1 | Guard IMPLEMENTED + TESTED locally by the coordinator; SC Scout re-ran 15/15. Live preview still NOT guarded. | Live read-only GET 03:31 WAT: `/preview-build.json` 404, `x-signedchange-preview: throwaway`, `app.html`/`app.js` still reference PayPal and the production API origin (`sc-scout-evidence/live-preview-current.json`). | Deploy the guarded build (approval required). |
| CI-1 | IMPLEMENTED locally (uncommitted), not run on GitHub. | `.github/workflows/preview-guard.yml`; locally `node --test preview/test/*.test.mjs` = 37 pass / 0 fail. | Commit and observe a real CI run. Non-preview suites still not in CI. |


## 8. Integration update — SC Coordinator integration pass (owner brief t318u)

Prepared 1 Dec 2026, ~04:45 WAT (Africa/Lagos, UTC+1). One integrated working tree: `/workspace/sc-integration`, branch
`Gabii2178-patch-1`, base `5c7b8755b01f66ddc253cfc9d2bc194757e27b0b` (verified: that commit contains only
`docs/V2_CONSOLIDATED_COORDINATOR_REPORT.md`). **Uncommitted. Not pushed. Not deployed.** Every "TESTED" below means
the named local suite passed on this one tree in the run `node scripts/test-all.mjs` (log `r15-full.txt`: 42/43 suites,
1335 checks passed, 1 failed). Local TESTED is not preview TESTED. Nothing is ACCEPTED.

| ID | Status now (this tree) | Evidence (suite, local) | Remaining / owner |
|---|---|---|---|
| A-1 | DEPLOYED (older preview code); integrated tree TESTED | accounts 35/35, oauth 48/48 | — |
| A-2 | DEPLOYED (older); integrated TESTED; real delivery NOT VERIFIED | accounts, email-phase-c 32/32, email-r6 21/21 (EN+FR verify mail via shared adapter, fake transport) | Sender-domain verification + approved real-mail test |
| A-3 | DEPLOYED (older); integrated TESTED | accounts | — |
| A-4 | DEPLOYED (older); integrated TESTED; real delivery NOT VERIFIED | accounts, email-r6 (FR reset template) | as A-2 |
| A-5 | DEPLOYED (older); integrated TESTED | accounts (session revocation; token supersession index `ix:`) | — |
| A-6 | DEPLOYED (older); integrated TESTED | accounts, v2, v3 | — |
| O-1 | DEPLOYED (older); integrated TESTED (fixture); live login NOT VERIFIED | oauth 48/48; app.js Google-only (no pending text when Google is ready) | GOOGLE_CLIENT_ID → secret (owner), credential rotation, guarded preview deploy, then live test |
| O-2 / O-3 | DEFERRED (owner). Customer buttons REMOVED from `app.html` markup; backend kept | phase-d-ui check "buttons removed; backend hooks remain" | — |
| O-4 | TESTED | oauth, email suites (fake transport only on local hosts) | — |
| D-1 | TESTED (integrated) | lifecycle 23, lifecycle-draft 31, phase-e 51, v2 37, v3 46, three-fixes 16 | — |
| D-2 | TESTED | access 14, trust 55 | — |
| D-3 | TESTED | phase4 14 | — |
| D-4 | TESTED | reliability 33, v3 (attachment fixture now in repo `worker/test/att.jpg`) | Retention defect, see R11 proposal |
| D-5 | TESTED; legacy label added | phase-e F3–F3e, trust-browser 12 | — |
| D-6 | IMPLEMENTED + TESTED (product fix: hybrid rate limit) | m4-browser shared-IP mode 157/157 on this tree; **control**: same harness against the OLD limiter = 155/157, fails "copying a signed document" with "Too many requests" → limiter was the real cause; rate-limit 13/13 (old limiter 7/13) | Preview verification after deploy |
| D-7 | IN PROGRESS — not reproduced | Approved isolated preview write test 04:28 WAT: 1 test agreement (2 photos) on `signedchange-v2-preview` (bindings confirmed preview KV `a96987e4…`, DO `b326cdc9…`); owner PDF immediately after send and 6 more = **7/7 HTTP 200 application/pdf**, 127–830 ms, no 503 | Root cause still unknown; capture body + cf-ray if it recurs; Workers plan unreadable (403) |
| I-1 | TESTED | i18n-coverage en 449 / fr 449 / missing 0; fr-coverage; fr-render | — |
| T-1 | DEPLOYED (older); identity provider absent | trust | unchanged |
| E-1 | IMPLEMENTED + INTEGRATED (shared adapter `email-adapter.js`, sender `support@signedchange.com`); NOT VERIFIED live | email, email-phase-c, email-r6 | Real mail gated by `MAIL_SEND_ENABLED`; owner sender verification + test approval; rotate Resend key first |
| E-2 | IMPLEMENTED + INTEGRATED + TESTED locally | email-phase-c, email-r6 (invite EN/FR, owner signed/declined notices) | as E-1 |
| AD-1 | IMPLEMENTED + INTEGRATED (`/ops` routed in index.js and preview-entry) + TESTED locally; gate closed on every deployment | ops-access 122/122, ops-integration 16/16, billing-ops 21/22 (22 = box Chrome CLI screenshot hang) | D1 + Access approval (`docs/V2_OPS_D1_ACCESS_DESIGN.md`) |
| PR-1 | NOT STARTED (R13: pricing copy must not change yet) | `pricing.html` diff = nav "Create" href only | Owner pricing decision |
| PAY-1 | DEFERRED | payment files diff empty (paypal-rest.js, billing/, email.js) | — |
| REG-1 | IN PROGRESS | traceability register appended (integration section) | Inspector review |
| ISO-1 | IMPLEMENTED + TESTED locally; NOT DEPLOYED | preview-guard+env 37/37, preview-runtime 23/23, check-preview-env OK, guarded build OK (0 forbidden refs), wrangler 4.169.1 dry-run shows only preview KV | Owner-approved preview deploy |
| PAY-PREV-1 | IMPLEMENTED + TESTED locally; live preview still UNGUARDED | as ISO-1 (runtime guard refuses production origins, real PayPal config, test switches, missing KV) | Preview deploy |
| CMP-1 | IMPLEMENTED + TESTED locally | compare-render 14/14 (signed record unchanged: KV body, history, verify identical); v2-acceptance 25b/25c (browser, 390 px no overflow) | Preview check |
| PDF-ARCH-1 | NOT STARTED (architecture proposal only) | `docs/V2_PDF_ARCHIVE_AND_RETENTION_PROPOSAL.md` | Owner chooses option + approves R2 |
| BK-EXP-1 | NOT STARTED | — | Not in the t318u scope list; still open |
| BILL-1 | IMPLEMENTED (isolated), NOT INTEGRATED | unchanged (payment boundary) | Separate authorisation |
| CI-1 | IMPLEMENTED locally; not run on GitHub | `npm test` → `scripts/test-all.mjs`; workflow job `local-suites` added | Commit + observe a real run |
| R9 rate limit | IMPLEMENTED + TESTED | rate-limit 13/13; m4 retry checks (Retry-After ≤ 8 s, GET only, one retry) | — |
| R10 legacy fingerprints | IMPLEMENTED + TESTED | phase-e F3–F3e; `integrity: legacy-unverifiable` + PDF note; cutoff `2026-12-01T00:00:00Z` | Owner confirms cutoff date |
| R11 retention | IN PROGRESS (policy only) | proposal doc | Owner approval before code/migration |
| R14 public copy | IMPLEMENTED | features.html "no password" fixed (EN+FR); sitemap/robots → signedchange.com | Privacy policy still says no email/password is collected — owner/legal wording needed |

## 9. Phase 1: backend and security foundation (owner brief t338u, 6 Dec 2026, WAT)

Baseline `9a8088f` (origin HEAD confirmed, clean tree). Working tree only: not committed by the implementer, not deployed. **SC Inspector independent review: PENDING.**

| Item | Status | Evidence | Next |
|---|---|---|---|
| Security review (brief 2A) | IMPLEMENTED (document) | `docs/V2_PHASE1_SECURITY_REVIEW.md`: 23 findings (High 2, Medium 6, Low 9, Info 6) | Inspector |
| SEC-01..SEC-08 remediations (brief 2B) | IMPLEMENTED, INTEGRATED, TESTED; not DEPLOYED | `worker/test/phase1-security.mjs` 27/27 after; 17 of 27 fail on unchanged 9a8088f source | Inspector; preview deploy needs separate approval |
| Fast groups, before → after | TESTED | Node 24.22.1 and Node 22.23.5: 38/38 suites 981/0 → 39/39 suites 1008/0 | — |
| Browser group (after, Node 24 only) | TESTED | 8/8 suites, 429 pass, 0 fail (not run before changes or on Node 22) | — |
| Rate-limit inventory and shared-mechanism assessment (brief 2C) | IMPLEMENTED (document) | implementation report §6 | Owner plan for SEC-11 |
| Migration and recovery design (brief 2D) | IMPLEMENTED (design only) | `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` §1-5, 7-8 | Phase 2 |
| B5 boundary and Phase 2/4 contract (brief 2E) | IMPLEMENTED (design only); enforcement NOT STARTED | design §6 | Phase 2 + 4 |
| API/security contract | IMPLEMENTED (document) | `docs/V2_API_SECURITY_CONTRACT.md` | Keep current |
| Destructive migration / account-journey change | NOT STARTED (by instruction) | — | — |

## 10. Phase 1 multi-agent integration (owner brief t339u, 6 Dec 2026, WAT)

Base `f4f1231a2a7de947cabd158c2993507e8b65ed32` (confirmed with `git ls-remote`). Integration candidate in `/workspace/p1-integration`: at that time **staged, uncommitted, not pushed, not deployed** [closure correction: now commit ee8607f, pushed; CI run 47600768734 passed]; still not deployed. Evidence labels per t339u §7; nothing here is tested in CI, deployed, verified on the live preview or accepted. **SC Inspector stage 2: Independently reviewed (PASS WITH CONDITIONS)**, before the step-6 fixes; the step-6 fixes are not re-reviewed.

| Item | Bot | Status (evidence label) | Evidence | Next |
|---|---|---|---|---|
| Revised security review (34 findings: High 3, Medium 9, Low 13, Info 9), annotated with final status | SC Scout + integrator | Inspected; integrated (document) | `docs/V2_PHASE1_SECURITY_REVIEW.md` | Inspector stage 2 |
| Auth/session hardening: MIG-01 interim 409, SEC-25, SEC-26, SEC-27, SEC-30, SEC-12, F1 split-origin OAuth, F3 tests, DEF-1, mail cap, enumeration | SC Gatekeeper | Implemented, Tested locally | accounts.mjs 42, oauth.mjs 50, phase1-security 38 | Owner decisions D1, B1 (SEC-30) |
| Rate limiting and API security: per-email login/forgot limits on the existing DO, IPv6 /64, eviction, SEC-28, DEF-2, Retry-After, Ops certs backoff | SC Admin | Implemented, Tested locally | ratelimit-shared 85 | Owner decision L1 (lockout) |
| Migration, recovery and B5 design revision 2 (MIG-01..06, D1-D9) | SC Agreements | Inspected (design only); integrated (document) | `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` | D1-D9 |
| Independent tests: gap suite, claim/OAuth and session-race regressions, defect reproductions | SC Messenger | Tested locally; registered in test-all | phase1-testing-gaps 60, phase1-claim-oauth-regressions 10, phase1-session-race-regressions 7, phase1-testing-defects 7 | — |
| Inspector stage 1 (f4f1231) | SC Inspector | Independently reviewed (f4f1231 only): PASS WITH CONDITIONS | `docs/V2_PHASE1_INSPECTOR_REPORT.md` | — |
| Inspector stage 2 (integrated candidate, before step 6) | SC Inspector | **Independently reviewed (PASS WITH CONDITIONS)**, all Low: S2-F1..S2-F4 | `docs/V2_PHASE1_INSPECTOR_REPORT.md` Stage 2 | Re-review of the S2-F1 change (optional) |
| Fast groups, candidate (round 1, before step 6) | integrator | Tested locally | Node 24.22.1: 44/44 suites, 1197 checks pass, 0 fail. Node 22.23.5: 44/44 suites, 1197 checks pass, 0 fail (second full run; the first full run was 43/44, 1149 pass: `trust` exited 1 on a local loopback socket error after 107 s, in the same run where `confirming` took 225 s instead of ~2 s; `trust` + `confirming` alone then passed 55 + 6, and the full rerun passed. Both logs kept) | CI after push |
| Browser group, candidate (round 1, before step 6) | integrator | Tested locally | Node 24.22.1: 8/8 suites, 429 checks pass, 0 fail. Node 22.23.5: 8/8 suites, 429 checks pass, 0 fail | — |
| Consolidated report, API/security contract, gap register §8 | integrator | Integrated (documents) | `docs/V2_PHASE1_IMPLEMENTATION_REPORT.md`, `docs/V2_API_SECURITY_CONTRACT.md`, `docs/V2_GAP_REGISTER.md` | Owner review |
| Step 6: S2-F1 fix (marker cleared on every load and on the same-origin path, one-time value `n`, new browser test) | integrator | **Implemented / Tested locally, not re-reviewed** | `site/test/oauth-handoff-browser.mjs` 8/8; phase1-security 41; oauth 51 | Inspector re-review (optional) |
| Step 6: S2-F2 Google-only recovery after SEC-30 | integrator | Deferred to the owner (report §17 O1; gap GAP-REC-OAUTH-1); recovery policy unchanged | — | Owner decision |
| Step 6: Inspector F2 (SEC-07 browser check) and F4 (`ownsData`) | integrator | Kept open, owners and next phase in gap register §8.1 | — | Preview verification gate; Phase 2 (D7) |
| Step 6 test rerun, both Nodes | integrator | Tested locally | Fast Node 24.22.1: 44/44 suites, 1201 checks pass, 0 fail. Node 22.23.5: 44/44 suites, 1201 checks pass, 0 fail. Browser Node 24.22.1: 9/9 suites, 437 checks pass, 0 fail. Node 22.23.5: 9/9 suites, 437 checks pass, 0 fail | CI after push |
| Push / deploy / Phase 2 | — | NOT STARTED (by instruction) | — | Separate owner approval |

## 11. Phase 1 closure (owner prompt t350u, 6 Dec 2026, WAT)

The base is `ee8607f6f0035a32cc0d57da7c223b4846a6221e`, pushed to `Gabii2178-patch-1`. GitHub Actions run 47600768734 passed on it (3 jobs: `preview-guard`, `local-suites (22)`, `local-suites (24)`). This supersedes the §10 row "Push / deploy / Phase 2: NOT STARTED": the **push** is done. Deploy and Phase 2 are still NOT STARTED. The closure commit is `00264a1` (CI run 47702507158 failed on test stability; follow-up commit `20d8839` passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`)). Nothing below is deployed, run against real Google, or accepted by the owner.

| Item | Bot | Status (evidence label) | Evidence | Next |
|---|---|---|---|---|
| Security closure re-review (C1-C6, P1-P5, L1-L7) | SC Scout | Inspected + Tested locally (report) | `docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md` | Owner P1-P5 |
| Auth / recovery closure | SC Gatekeeper | Inspected + Tested locally (report) | `docs/V2_PHASE1_AUTH_RECOVERY_CLOSURE.md` | Owner B1, O1, D1 |
| Rate-limit closure (account DoS) | SC Messenger | Inspected + Tested locally (report) | `docs/V2_PHASE1_RATE_LIMIT_CLOSURE.md` | Owner L1 |
| Data / migration closure (DEF-1..7) | SC Agreements | Inspected + Tested locally (report) | `docs/V2_PHASE1_DATA_CLOSURE.md` | Owner D1, D5, D7, D8, D9; S0 inventory approval |
| Final test report at ee8607f | SC Admin | Tested locally (53/53 suites, 1638 checks, Node 22 and 24); CI run verified via the public API | `docs/V2_PHASE1_FINAL_TEST_REPORT.md` | Re-run on the closure commit |
| Closure code fixes: L3 one origin predicate; SEC-30 audit rows; `ownsData` + `used:`; /64 new-account cap; `noteAuthFailure` on the shared limiter; SEC-14 atomic token spend; DEF-7 `eraseDoc` paging | integrator | **Implemented, Tested locally** (Node 22.23.5 and 24.22.1). Not in CI yet, not re-reviewed | `worker/test/phase1-closure-regressions.mjs` (29 checks; 14 fail against ee8607f) | CI on the closure commit; final inspector review |
| Owner decisions B1, O1, D1-D9, L1 | integrator | Documented, **Awaiting owner** | `docs/V2_PHASE1_OWNER_DECISIONS.md` | Owner |
| Stale-document corrections (six documents) | integrator | Integrated (documents) | closure banners at the top of each | — |
| Final inspector review of `00264a1` | SC Inspector | Delivered: **PASS WITH CONDITIONS** (report only; not owner acceptance) | `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md` | Owner decisions, FI-3 config, CI on the final commit |
| CI on closure commit `00264a1` | GitHub Actions | run 47702507158 **FAILED**: `local-suites (22)` SEC-05 timing flake, `local-suites (24)` fr-render fixed-sleep race; `preview-guard` passed. No code regression found | `docs/V2_PHASE1_FINAL_TEST_REPORT.md` (CI follow-up) | — |
| CI stability fix (test files only) and doc corrections | integrator | Implemented, Tested locally (Node 22 and 24: 54/54 suites, 1668 checks). CI on `20d8839`: run 47713002992 **success** (all three jobs) | `worker/test/phase1-security.mjs`, `site/test/fr-render.mjs` | — |
| Deploy (preview or production), Phase 2 | — | NOT STARTED (by instruction) | — | Separate owner approval |
