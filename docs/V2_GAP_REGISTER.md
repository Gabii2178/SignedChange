# SignedChange V2 — Gap register

> **Closure correction (Phase 1 closure integrator, 6 Dec 2026, WAT).** The Phase 1 integration candidate described in this file is commit `ee8607f6f0035a32cc0d57da7c223b4846a6221e` on `Gabii2178-patch-1`. It is **pushed**, and GitHub Actions run 47600768734 passed on it. Statements below that the candidate is "uncommitted", "staged" or "not pushed" are historical. Where this banner and the body disagree, this banner and the closure reports (`docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md`, `_AUTH_RECOVERY_CLOSURE.md`, `_RATE_LIMIT_CLOSURE.md`, `_DATA_CLOSURE.md`, `_FINAL_TEST_REPORT.md`) take precedence. No status in this file is ACCEPTED.

The Phase 1 integration section below was written before the push. Gaps added at closure, and status changes, are at the end of this file. No existing ID is dropped or downgraded.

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

Prepared 1 December 2026, 03:01 WAT (Africa/Lagos, UTC+1). Owner request t304u, Phase A documentation. Prepared by SC Scout.

**Source of truth:** `docs/V2_PHASE_A_ENVIRONMENT_AUDIT.md`. This register records unresolved issues from that audit. It does not rewrite the audit, and it does not upgrade any unverified item to verified. No gap is ACCEPTED or closed in this pass.

Related documents: `docs/V2_DELIVERY_LEDGER.md`, `docs/V2_DEPLOYMENT_HISTORY.md`. Evidence paths are on the box under `/workspace/signedchange-reports/phase-a/` unless noted.

**Owner field:** resolution is assigned to the owner or to the phase bot that should propose the fix. Assignment is not authorisation to push, deploy, send mail, or change production.

Severity labels **high / medium / low** on GAP-A5-1, GAP-A5-2, GAP-A5-3, GAP-A5-4 and GAP-R5 are taken from Phase A section 7. Where Phase A did not assign a severity, this register gives a working severity and marks it as assigned here, not in the audit.

---

## 1. Mandatory A5 records

These six issues must remain visible until they are actually resolved and the owner reviews the evidence.

### GAP-A5-1 — PayPal preview exposure

| Field | Record |
|---|---|
| Severity | High (Phase A risk R1) |
| Related IDs | R1, PAY-PREV-1, PAY-1 |
| Status | Open. Not fixed in repository-owned code. |
| Summary | The live preview frontend still loads production PayPal. A visitor could start a real $9/month subscription that the preview could never unlock, if the box-only safeguard is lost. |
| Evidence | Phase A section 2 and section 4 item 11, 1 December 2026. Headless Chrome, 32 page loads. On all 12 `app.html` combinations (desktop/mobile, EN/FR, including #account and #create) the page loaded the live PayPal JS SDK twice, using the production client ID hardcoded in `site/app.js`, loaded paypalobjects.com logos, and sent POSTs to PayPal’s logger. Deployed `app.js` still contains the live subscription plan ID and `SITE='https://signedchange-app.surge.sh'` as the return URL of the legacy hosted form. Monthly subscription creation happens **in the browser** (`actions.subscription.create`). PayPal button iframes were blocked by the preview wrapper header `frame-src 'none'`. The hosted form is blocked by `form-action 'self'`. The “Buy” section is still visible. Payment routes `/ipn`, `/paypal-webhook`, `/account/paypal-order` and `/account/paypal-sub` return `404 "Payments are disabled in this preview."` Raw capture: `browser-network-audit.json`. |
| What is not verified | Whether any visitor has already interacted with the Buy section. The production client ID and plan ID values are not repeated in this register. |
| Owner | SC Scout (Phase A preview safety containment), then owner review before any push or preview deploy |
| Recommended resolution | In committed preview mode, do not load the production PayPal SDK, client ID, plan ID or checkout, and prevent all purchase actions from being started. Add tests that fail if those production payment resources reappear in a preview build. Preserve production payment behaviour exactly. Do not treat the current wrapper header as sufficient. |

### GAP-A5-2 — Missing repository-owned preview isolation

| Field | Record |
|---|---|
| Severity | High (Phase A risk R2) |
| Related IDs | R2, ISO-1 |
| Status | Open. Live preview API and storage are isolated; the isolation mechanism is not in the repository. |
| Summary | Preview isolation depends on box-only files. The repository still points at the production Worker by default. A deploy built straight from the repo would aim preview pages at the production API. |
| Evidence | Phase A sections 2, 4 item 10, and 7 (R2). `preview-entry.js`, `build-public.mjs` (API rewrite, analytics stub, noindex) and the deploy script are not in Git. Repository `site/*.js` defaults to `https://signedchange-unlock.signedchange.workers.dev`. Live isolation that *does* exist today: preview KV `PAYMENTS` `a96987e4a2a74374bcd656275c16514b` vs production `5c355c98162342beba5b66c3f7c6b438`; preview DO `GIFT_LOCK` `b326cdc93f244d0684761dcc2e05c909` vs production `4b85e9b1b0f84b54bc39cfad5f1e5e51`; no Worker routes on the preview hostname other than `signedchange-v2-preview.signedchange.workers.dev`; every SignedChange API call in the 32-load network audit went to the preview origin. |
| What is not verified | The audit could not prove that the superseded 1 December 01:37 “config only” re-upload of `ede2b68` was byte-identical to the 21 November bundle (different script etag). That does not change the current isolation gap. |
| Owner | SC Scout |
| Recommended resolution | Move isolation into the repository: environment-driven API origin (same-origin by default), a committed preview entry or wrangler `[env.preview]`, and a test that fails if built preview assets reference signedchange-unlock, surge.sh, or a live PayPal ID. |

### GAP-A5-3 — Credential rotation recommendation

| Field | Record |
|---|---|
| Severity | Medium (Phase A risk R4) |
| Related IDs | R4, O-1, E-1 |
| Status | Open. Owner decision. No rotation has been performed in this task. |
| Summary | The Google client secret and the Resend key were pasted in chat (t294u) and remain in the chat history and in a search index on the box. They should be rotated after testing. |
| Evidence | Phase A section 7 (R4). Phase A also recorded that no copy of those values exists in `/workspace` files (grep checked). This register does not include, quote or reconstruct the secret values. |
| What is not verified | Whether any third party obtained the pasted values. Whether Google or Resend shows later use of those keys. |
| Owner | Owner (Nchung Gabriel) |
| Recommended resolution | After preview testing that still needs the current keys, rotate the Google client secret and the Resend key on the preview only, with a separate explicit authorisation. Do not paste new secrets into chat. Do not overwrite the existing token-signing secret. Do not put values in the repository, in reports, or in shell history. |

### GAP-A5-4 — Email-delivery uncertainty

| Field | Record |
|---|---|
| Severity | Medium (Phase A risk R3) |
| Related IDs | R3, E-1, E-2, A-2, A-4 |
| Status | Open. Configuration is present; delivery is NOT VERIFIED. Invitation mail is not integrated. |
| Summary | The preview now has a live Resend key, so registration and forgot-password on the public preview URL would call Resend. It is unknown whether the sending domain is verified. No email has been sent yet in Phase A. Invitation mail still cannot use Resend. |
| Evidence | Phase A sections 2, 3 (E-1, E-2), 4 items 1 and 7, and 7 (R3). The Resend key binding is set on the preview. The from-address binding is not set; the code falls back to `support@signedchange.com`. The fake-mail transport binding is not set, so fake mail cannot run on the preview (`accounts.mjs` covers that isolation). Invitation path: `mail.js` `deliverInvitation` supports only the fake test transport; the “Email the link” button is visible and `/doc/invite` returns `not-configured`. |
| What is not verified | Resend domain / sender verification status. Whether a message would be accepted or bounce. Live Google login is separately unverified. |
| Owner | SC Messenger, with Owner (Nchung Gabriel) for domain confirmation and for any real test email |
| Recommended resolution | Confirm in the Resend dashboard that the sending domain is Verified (owner). Hide or keep blocked any preview action that would surprise a real inbox until that is known. Wire invitation mail to the existing Resend adapter, or hide “Email the link” until it is wired. Then, only with explicit owner approval, send one verification email to a test account. Do not use fake mail as evidence of real delivery. |

### GAP-A5-5 — Duplicate-document browser failure

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register; Phase A risk R6 had no severity label) |
| Related IDs | R6, D-6 |
| Status | Open. Reproduced twice. Root cause not investigated. |
| Summary | The automated check “copying a signed document opens a new form and leaves the finished record signed” failed on both Phase A runs. Earlier records showed a full pass, so this may be a regression or a flake that reproduced twice. |
| Evidence | Phase A section 3 (D-6), section 5 and section 7 (R6). Command: `node site/test/m4-browser.mjs`. Run 1: **153/154**. Run 2: **152/154**. Both logs, `/workspace/signedchange-reports/phase-a/test-logs/site-m4-browser.log` and `site-m4-browser-run2.log`, record: `FAIL copying a signed document opens a new form and leaves the finished record signed ({"toast":"no-signed","hash":"#docs","status":"","desc":"","edit":true})`. The signed card was not found in history. The second run’s extra failure, “no non-payment external host”, was a box Chrome extension (`chrome-extension://acfp…`) and is an environment artifact, not a product defect. The suites first crashed on a hardcoded path `/opt/cursor/artifacts` (EACCES) until that directory was created on the box. |
| What is not verified | Root cause. Whether the failure appears on the live preview (Phase A was read-only and did not create a document there). |
| Owner | SC Agreements |
| Recommended resolution | Investigate the history/duplicate path in `site/app.js`, add or repair a regression test, and fix the hardcoded `/opt/cursor/artifacts` path so the suite does not depend on a box-only directory. |

### GAP-A5-6 — PDF 503 uncertainty

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register; Phase A risk R7 had no severity label) |
| Related IDs | R7, D-7 |
| Status | Open. Root cause NOT STARTED. Not reproduced in Phase A. |
| Summary | An owner-PDF request on the preview has previously returned 503. The cause is not known. A hypothesis exists and is not proven. |
| Evidence | Phase A section 3 (D-7), section 4 item 6, and section 7 (R7), drawing on the 30 November 2026 full status report of the t277u preview checks: the first owner-PDF request on a newly sent document returned 503; a later document returned a real PDF (body starting `%PDF-`) twice; the other account stayed 404. The failure did not hand another person’s file. It was not reproduced on the next document. Code path noted as hypothesis only: `docs.js pdfResponse` → `lifeHttp` / gate codes `visibility`/`kv`/`coord` → 503, possibly a KV visibility lag right after send. |
| What is not verified | The hypothesis. Current preview behaviour, because Phase A did not perform a write and did not reproduce the 503. |
| Owner | SC Agreements |
| Recommended resolution | After owner approval for preview writes, reproduce with a test account and a test agreement, then root-cause and fix. Do not ship a speculative fix. Do not claim the issue is gone because it was intermittent. |

---

## 2. Other unresolved issues from the Phase A audit

### Disconnected functionality

### GAP-DISC-1 — Invitation email not integrated

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register) |
| Related IDs | E-2, GAP-A5-4, Phase A section 4 item 1 and item 14 |
| Status | Open |
| Summary | “Email the link” is visible but cannot send a real invitation, even though Resend is now configured for account mail. |
| Evidence | `mail.js` refuses unless the transport is the fake test adapter, so `/doc/invite` returns `not-configured`. Button visible in `app.html` on the preview. |
| Owner | SC Messenger |
| Recommended resolution | Wire invitation delivery to the existing Resend adapter, or hide the button until it works. Test with a test recipient only, after owner approval. |

### GAP-DISC-2 — Operations console not integrated

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register) |
| Related IDs | AD-1, Phase A section 4 item 2 |
| Status | Open |
| Summary | Admin/ops code and UI exist but are not on the request path. |
| Evidence | `worker/src/ops/*` and `worker/ops-ui/*` are not imported by `worker/src/index.js`. Preview `/ops/` returns 404. Billing-ops tests were not run (payment boundary). |
| Owner | SC Admin |
| Recommended resolution | Phase F integration on the preview only, with a role and permission matrix and tests that an ordinary user is denied in both frontend and backend. Do not expose an unguarded console. |

### GAP-DISC-3 — Optional identity check has no provider

| Field | Record |
|---|---|
| Severity | Low (assigned in this register) |
| Related IDs | T-1, Phase A section 4 items 3 and 14 |
| Status | Open |
| Summary | “Start optional check” is visible, but no identity provider is connected, so the check cannot become verified. |
| Evidence | `identity.js` needs a test-only mock binding for a mock; that binding is off. trust-browser 12/12: starting the check stays pending and the page cannot mark it verified. |
| Owner | SC Designer (hide or explain the control) or SC Agreements (provider work), subject to owner direction |
| Recommended resolution | Hide or disable the control until a provider exists, or connect a provider when authorised. Do not enable an identity mock on the public preview. |

### GAP-DISC-4 — Billing package not imported

| Field | Record |
|---|---|
| Severity | Low for current preview safety (assigned in this register); payment work remains out of scope |
| Related IDs | BILL-1, PAY-1, Phase A section 4 item 4 |
| Status | Open; deferred as product billing until separately authorised |
| Summary | `worker/src/billing/*` exists and is not imported by the running worker. |
| Evidence | Phase A section 4 item 4. Payment implementation was not inspected. |
| Owner | Owner (Nchung Gabriel) to authorise any future billing integration; not a current Phase A/B task |
| Recommended resolution | Leave disconnected. Do not connect it as a side effect of authentication or isolation work. |

### Missing functionality

### GAP-PR-1 — New pricing presentation not on live pages

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register) |
| Related IDs | PR-1, Phase A section 4 items 5 and 12 |
| Status | Open; NOT STARTED on live pages |
| Summary | The live pricing page and Buy section still advertise $9/month and $49 Lifetime, which conflicts with the required $5 / $49-year presentation and “no Lifetime”. |
| Evidence | Preview screenshots of `pricing.html` in EN and FR, desktop and mobile, 1 December 2026. Design mockups exist only under `docs/design-system/`. The page notes that checkout still charges the old amounts. |
| Owner | SC Designer, after owner approval of a display-only change |
| Recommended resolution | Update the live presentation only, with checkout unchanged, when the owner approves. Do not migrate the payment provider or change plan IDs in the same step. |

### GAP-MISS-LIVE — Real Google login, real email, and Resend domain checks not performed

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register; overlaps GAP-A5-4) |
| Related IDs | O-1, E-1, Phase A section 4 item 7 |
| Status | Open; NOT VERIFIED. These tests were correctly not run: they need owner approval. |
| Summary | Phase A did not perform a real Google login, a real verification email, or a Resend domain verification check. |
| Evidence | Phase A standing limits and section 4 item 7. `/account/oauth/providers` shows Google ready, but `/start` was not called and no live provider login was completed. Redirect URI registration at the provider was not verifiable from the audit. |
| Owner | SC Gatekeeper (Google), SC Messenger (email), Owner (Nchung Gabriel) for approval and dashboard confirmation |
| Recommended resolution | After GAP-A5-1 and GAP-A5-2 are contained, and after the owner confirms the Resend domain and approves the tests, run one real Google login and one real verification email on the preview only, using test accounts. |

### GAP-OAUTH-DEFER — Apple and Microsoft credentials deferred

| Field | Record |
|---|---|
| Severity | Low for current customer exposure if the buttons stay “configuration pending” (assigned in this register) |
| Related IDs | O-2, O-3, Phase A section 4 item 8 |
| Status | Open; BLOCKED on configuration; deferred by the owner |
| Summary | Apple and Microsoft sign-in are not configured. The owner has deferred both (Apple because there is no Apple Developer membership; Microsoft to a later time). |
| Evidence | Preview `/account/oauth/providers` returns `apple: configuration-pending`, `microsoft: configuration-pending`. Buttons show that state. |
| Owner | Owner (Nchung Gabriel) |
| Recommended resolution | Keep the buttons in a non-working “configuration pending” state. Do not present unfinished Apple or Microsoft options as available. Do not configure them until the owner authorises it. |

### GAP-CMP-1 — Rendered side-by-side compare missing

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register) |
| Related IDs | CMP-1, D-3, Phase A section 4 item 9 |
| Status | Open; NOT STARTED |
| Summary | Field comparison exists; a rendered side-by-side compare does not. |
| Evidence | Phase A limitation on D-3, restating the earlier completeness audit. `phase4.mjs` 14/14 covers the field change list only. |
| Owner | SC Agreements |
| Recommended resolution | Implement and verify a rendered side-by-side compare on the preview. |

### GAP-PDF-ARCH-1 — Immutable stored PDF archive missing

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register) |
| Related IDs | PDF-ARCH-1, Phase A section 4 item 9 |
| Status | Open; NOT STARTED. Carried from the earlier completeness audit; not independently re-opened beyond Phase A’s restatement. |
| Summary | There is no stored, immutable PDF archive. The 30 November status report states the PDF is rendered at download time. |
| Evidence | Phase A section 4 item 9; 30 Nov full status report. |
| Owner | SC Agreements, after the owner confirms the requirement still stands |
| Recommended resolution | Confirm the requirement, then implement and verify an immutable archive if it is still in scope. |

### GAP-BK-EXP-1 — Bearer-key expiry and revocation missing

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register) |
| Related IDs | BK-EXP-1, Phase A section 4 item 9 |
| Status | Open; NOT STARTED. Carried from the earlier completeness audit; not independently re-opened beyond Phase A’s restatement. |
| Summary | Bearer keys are not expired or revoked as a stored credential. Sign-out on a key account only clears this browser; a copied key still works. Email-account sessions can already be revoked (A-5). |
| Evidence | Phase A section 4 item 9; 30 Nov full status report. |
| Owner | SC Gatekeeper or SC Agreements, after the owner confirms the requirement still stands |
| Recommended resolution | Add expiry and revocation for bearer keys if the requirement remains in scope. |

### Incorrectly exposed behaviour (not already covered above)

### GAP-SURGE-1 — Leftover surge.sh and dormant welcome-mail defaults

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register) |
| Related IDs | ISO-1, PAY-PREV-1, Phase A section 4 item 13 |
| Status | Open |
| Summary | Deployed `app.js` still sets `SITE='https://signedchange-app.surge.sh'`. `worker/src/email.js` defaults to the surge.sh site and `termschange@gmail.com` support. Welcome mail is Brevo-only and dormant. |
| Evidence | Phase A section 2 (static grep of the deployed frontend) and section 4 item 13. The 32-load network audit observed zero requests to surge.sh; the leftover is in source and in the hosted-form return URL, not in observed API traffic. |
| Owner | SC Scout (isolation / preview safety) and SC Messenger (email defaults) |
| Recommended resolution | Remove or gate the production/surge defaults in preview builds, and review dormant welcome-mail defaults so they cannot surprise a real inbox. Do not print any newly discovered secrets. |

### GAP-UI-HDR-1 — Header button text clipped

| Field | Record |
|---|---|
| Severity | Low (assigned in this register) |
| Related IDs | Phase A section 4 item 15 |
| Status | Open |
| Summary | On app pages, the header button “Create a change record” is clipped at the top. |
| Evidence | Seen in the Phase A desktop screenshots of app pages (`shot-app-desktop-en.png`, `shot-app-desktop-fr.png`, and related app/account/wizard captures under `/workspace/signedchange-reports/phase-a/`). |
| Owner | SC Designer |
| Recommended resolution | Fix the header layout and re-check desktop and mobile, English and French, on the preview. |

### Other Phase A risks

### GAP-R5 — Leftover deploy artifacts on the box

| Field | Record |
|---|---|
| Severity | Low (Phase A risk R5) |
| Related IDs | R5 |
| Status | Open. These files are on the shared box, not in the repository. |
| Summary | `/workspace/sc-v2-cfpreview-*/secret/` holds short-lived Cloudflare asset-upload session tokens and deploy scripts. |
| Evidence | Phase A section 7 (R5). Phase A reported that no API keys were found in them. This register does not quote any token. |
| Owner | SC Scout, with Owner (Nchung Gabriel) if deletion of box artifacts needs confirmation |
| Recommended resolution | Delete the leftover session material from the box after confirming it is not the only copy of a needed deploy script. Do not commit those directories. |

### GAP-R8 — Traceability is self-reported and there is no CI

| Field | Record |
|---|---|
| Severity | Medium (assigned in this register; Phase A risk R8 had no severity label) |
| Related IDs | R8, REG-1, CI-1 |
| Status | Open. This documentation pass improves the independent record but does not add CI. |
| Summary | The older traceability register was written by the implementing agent. There is no `npm test` script and no CI workflow to enforce the non-payment suites or preview isolation. |
| Evidence | Phase A sections 3 (R-1 / REG-1), 5 and 7 (R8). `package.json` says “no test specified”. |
| Owner | SC Scout to propose CI; SC Inspector to require it in release evidence |
| Recommended resolution | Keep this register and the delivery ledger updated from evidence. Add `npm test` and CI for the non-payment suites, including isolation and PayPal-preview guards once those tests exist. |

---

## 3. Findings carried from the 30 November 2026 status report

Phase A could not locate the prior audit file `/cursor/stores/user/grok-bot/agents/55e0a72d…/assets/01M7Y1ARKXPEA6228DR3JM1CXC.md`. It took some earlier findings from the 30 November full status report. The items below are recorded so they are not silently dropped. They are **not independently re-verified** in Phase A, except where a later Phase A test is noted.

| ID | Item | Phase A follow-up | Working severity | Owner |
|---|---|---|---|---|
| GAP-CF-LIFE | Earlier lifecycle flake (22/23 in an addendum run). Later recorded runs, including Phase A, were 23/23. The flake is not proven gone forever. | Phase A: `lifecycle.mjs` 23/23. Still not proven gone. | Low | SC Agreements |
| GAP-CF-LIMIT | Rate limiting is per process, not global, and resets if the isolate restarts or the map is cleared. | Not re-examined in Phase A. | Medium | SC Agreements / SC Inspector |
| GAP-CF-PHOTO | Photo object time-to-live and related storage notes from the earlier report (including a two-year TTL mention). | Not re-examined in Phase A. | Low, pending review | SC Agreements |

Unavailable evidence also includes: Resend domain status, Google Cloud redirect registration, and real provider behaviour. Those remain listed under GAP-A5-4 and GAP-MISS-LIVE.

---

## 4. Register index

| ID | Short name | Severity | Source severity | Owner |
|---|---|---|---|---|
| GAP-A5-1 | PayPal preview exposure | High | Phase A | SC Scout |
| GAP-A5-2 | Missing repository-owned preview isolation | High | Phase A | SC Scout |
| GAP-A5-3 | Credential rotation recommendation | Medium | Phase A | Owner (Nchung Gabriel) |
| GAP-A5-4 | Email-delivery uncertainty | Medium | Phase A | SC Messenger / Owner (Nchung Gabriel) |
| GAP-A5-5 | Duplicate-document browser failure | Medium | Assigned here | SC Agreements |
| GAP-A5-6 | PDF 503 uncertainty | Medium | Assigned here | SC Agreements |
| GAP-DISC-1 | Invitation email not integrated | Medium | Assigned here | SC Messenger |
| GAP-DISC-2 | Operations console not integrated | Medium | Assigned here | SC Admin |
| GAP-DISC-3 | Optional identity check has no provider | Low | Assigned here | SC Designer / SC Agreements |
| GAP-DISC-4 | Billing package not imported | Low (out of scope) | Assigned here | Owner (Nchung Gabriel) |
| GAP-PR-1 | Pricing presentation not on live pages | Medium | Assigned here | SC Designer |
| GAP-MISS-LIVE | Real Google, email and domain checks not performed | Medium | Assigned here | SC Gatekeeper / SC Messenger / Owner (Nchung Gabriel) |
| GAP-OAUTH-DEFER | Apple and Microsoft credentials deferred | Low | Assigned here | Owner (Nchung Gabriel) |
| GAP-CMP-1 | Rendered side-by-side compare missing | Medium | Assigned here | SC Agreements |
| GAP-PDF-ARCH-1 | Immutable stored PDF archive missing | Medium | Assigned here | SC Agreements |
| GAP-BK-EXP-1 | Bearer-key expiry and revocation missing | Medium | Assigned here | SC Gatekeeper / SC Agreements |
| GAP-SURGE-1 | Leftover surge.sh and email.js defaults | Medium | Assigned here | SC Scout / SC Messenger |
| GAP-UI-HDR-1 | Header button text clipped | Low | Assigned here | SC Designer |
| GAP-R5 | Leftover deploy artifacts on the box | Low | Phase A | SC Scout |
| GAP-R8 | No CI; register was self-reported | Medium | Assigned here | SC Scout / SC Inspector |
| GAP-CF-LIFE | Historical lifecycle flake | Low | Assigned here | SC Agreements |
| GAP-CF-LIMIT | Rate limit is per process | Medium | Assigned here | SC Agreements / SC Inspector |
| GAP-CF-PHOTO | Photo TTL notes not re-examined | Low | Assigned here | SC Agreements |

**Counts:** 23 open gaps. Severity (working labels): 2 high, 14 medium, 7 low. No gap is marked closed or ACCEPTED.

Phase A section 4 listed 15 disconnected, missing or incorrectly exposed items. Mapping: 1 → GAP-DISC-1; 2 → GAP-DISC-2; 3 → GAP-DISC-3; 4 → GAP-DISC-4; 5 and 12 → GAP-PR-1; 6 → GAP-A5-6; 7 → GAP-MISS-LIVE and GAP-A5-4; 8 → GAP-OAUTH-DEFER; 9 → GAP-CMP-1, GAP-PDF-ARCH-1, GAP-BK-EXP-1; 10 → GAP-A5-2; 11 → GAP-A5-1; 13 → GAP-SURGE-1; 14 → GAP-DISC-1 and GAP-DISC-3; 15 → GAP-UI-HDR-1. Section 7 risks R1–R8 map to GAP-A5-1, GAP-A5-2, GAP-A5-4, GAP-A5-3, GAP-R5, GAP-A5-5, GAP-A5-6 and GAP-R8.


---

## 5. SC Scout Phase A update (1 Dec 2026, ~03:35 WAT; working tree only, not committed)

- **GAP-A5-2**: repo-owned preview config, checker, CI workflow and runbook now exist in a working tree (`/workspace/sc-scout`), status IMPLEMENTED + TESTED locally; still Open until committed and a guarded deploy is verified live.
- **GAP-R8**: CI workflow drafted (`.github/workflows/preview-guard.yml`); Open until it runs on GitHub.
- **New, GAP-ENV-1 (Medium)**: a config-driven deploy replaces dashboard vars, so the preview's plain-text `GOOGLE_CLIENT_ID` would be dropped. Owner decision: store it as a secret first (runbook step 0).
- **New, GAP-ENV-2 (Low)**: `preview-entry.js` runtime check accepts a non-PayPal but non-loopback `PAYPAL_API`, a set `PAYPAL_CLIENT_ID`/`PAYPAL_CLIENT_SECRET`, and `SITE_ORIGIN=https://signedchange.com` (probe log `sc-scout-evidence/guard-probe.log`). The static checker now blocks these in the committed config; the runtime check could be tightened by the guard owner.
- **New, GAP-ENV-3 (Low)**: Wrangler with `no_bundle` attached all `public/*.html` as Worker modules until `find_additional_modules: false` was set (dry-run log). Checker rule `extra-modules` prevents regression.

## 6. Integration update — SC Coordinator integration pass (owner brief t318u, 1 Dec 2026, ~04:45 WAT)

All earlier entries are retained unchanged above. This section only adds evidence from the one integrated working tree
(`/workspace/sc-integration`, base `5c7b875`, uncommitted, not deployed). No gap is closed by local evidence alone: a gap whose
fix is only local stays **Open** until it is verified on a deployed preview and reviewed by SC Inspector.

### 6.1 The 13 mandatory gaps (eight-agent directive §7) — none downgraded

| # | Gap | Register IDs | State after integration | Evidence | Next |
|---|---|---|---|---|---|
| 1 | Production PayPal SDK / live plan exposure in the current preview | GAP-A5-1 | **Open** (live preview still unguarded). Fix IMPLEMENTED + TESTED locally | preview-guard+env 37/37, preview-runtime 23/23 (runtime guard now refuses real PayPal config, production origins, test switches, missing KV); guarded build 0 forbidden refs | Owner-approved preview deploy |
| 2 | Preview isolation depended on box-only files | GAP-A5-2 | **Open** (not deployed). Repo-owned config/checker/runbook INTEGRATED | check-preview-env OK; wrangler 4.169.1 dry-run lists only preview KV `a96987e4…` | Deploy from repo |
| 3 | Google + Resend credentials exposed; rotation required | GAP-A5-3 | **Open** — owner action | Not touched; no values requested or recorded | Owner rotates both before any live test |
| 4 | Real email delivery / sender domain unverified | GAP-A5-4 | **Open** | Only fake transport used (email, email-phase-c, email-r6) | Sender verification + approved test |
| 5 | Duplicate signed-document browser failure | GAP-A5-5 | **Open (fix local)** — cause proven: per-IP doc limit | m4 shared-IP 157/157 on new limiter vs control 155/157 on old limiter (fails copy-signed with "Too many requests"); rate-limit 13/13 | Verify on preview |
| 6 | Owner PDF 503, root cause unknown | GAP-A5-6 | **Open** — not reproduced | Approved isolated preview write test: 7/7 owner PDF 200 (incl. immediately after send, 2 photos) | Keep 503 logging; capture cf-ray + body if seen |
| 7 | Invitation email disconnected from delivery | GAP-DISC-1 | **Open (integrated locally)** | inviteDoc → shared adapter; EN/FR; owner signed/declined notices (email-r6) | Real-mail test after #3/#4 |
| 8 | Operations Console not integrated | GAP-DISC-2 | **Open (integrated locally, gate closed)** | `/ops` routed; ops-access 122, ops-integration 16 | D1 + Access approval (`V2_OPS_D1_ACCESS_DESIGN.md`) |
| 9 | Preview deploy configuration / reproducible tooling incomplete | GAP-A5-2, GAP-R5 | **Open** | wrangler pinned 4.169.1 in `worker/package.json`; runbook; dry-run OK; `--predeploy` correctly refuses the dirty tree | Commit, then approved deploy; GOOGLE_CLIENT_ID → secret |
| 10 | Real Google login not verified | GAP-MISS-LIVE | **Open** | fixture only (oauth 48/48) | After #3 and a guarded deploy |
| 11 | Apple / Microsoft OAuth deferred | GAP-OAUTH-DEFER | **Deferred** (owner) — customer buttons removed from markup | phase-d-ui | — |
| 12 | Side-by-side compare, immutable PDF archive, bearer-key expiry | GAP-CMP-1, GAP-PDF-ARCH-1, GAP-BK-EXP-1 | CMP-1 **Open (implemented + tested locally)**; PDF-ARCH-1 **Open (proposal only)**; BK-EXP-1 **Open (not started)** | compare-render 14/14, v2-acceptance 25b/25c; `V2_PDF_ARCHIVE_AND_RETENTION_PROPOSAL.md` | Owner choices |
| 13 | CI and a reliable consolidated test command missing | GAP-R8 | **Open (implemented locally, never run on GitHub)** | `npm test` = `scripts/test-all.mjs` (per-suite parsing, no empty passes); workflow job `local-suites` | Commit + observe a run |

### 6.2 New gaps found during integration

| ID | Severity (assigned here) | Gap | Evidence | Owner / next |
|---|---|---|---|---|
| GAP-INT-1 | Medium | `privacy.html` and `legal.privacy` (EN/FR) still say "we do not ask for your name, email or password" and "hosted by Surge (surge.sh)"; V2 accounts collect email + password hash and Google identity | grep of site/ | Legal wording is an owner decision; not changed in this pass |
| GAP-INT-2 | Medium | `POST /doc/accept` (owner approves a signer's counter-proposal; required before the signer can sign it) has **no caller in site/**; `sign.js` can create a counter-proposal, so in the UI such an agreement waits with no approve button | `docs.js acceptDoc` / lifecycle `accept`; tests phase-e B6d, three-fixes, trust, compare-render | Report only (R14). Add an owner "Approve this version" UI in a reviewed change |
| GAP-INT-3 | Medium | Photo blobs keep the TTL from upload; doc body TTL resets on sign → photos can expire up to the signing delay before the signed record | `docs.js putPhotoBlob`, `DOC_TTL` | Proposal in `V2_PDF_ARCHIVE_AND_RETENTION_PROPOSAL.md`; needs approval |
| GAP-INT-4 | Low | `billing-ops` check 22 (Chrome `--screenshot` CLI) hangs on the box (all headless modes time out); CDP-driven browser suites work | logs | Expect to pass on GitHub runner; unverified |
| GAP-INT-5 | Low | `site/app.js` PayPal `return`/`cancel_return` use `https://signedchange-app.surge.sh` | `app.js` line 4 `SITE` | Payment code — out of scope (R13/R14); separate review |
| GAP-INT-6 | Low | Live preview is unguarded and its assets call the production API origin | Scout live GET; this pass's preview check | Closed only by the approved guarded preview deploy |

### 6.3 Updates to existing non-mandatory entries
- **GAP-SURGE-1:** sitemap.xml and robots.txt now point at `https://signedchange.com/` (matches the live site's own sitemap, fetched 1 Dec). `CNAME` (Surge deploy config), `privacy.html` hosting statement, PayPal return URLs in `app.js`, and `email.js` defaults are **not** changed (out of scope / payment / welcome-mail). Still **Open** for those.
- **GAP-R5:** audit done without printing values — 7 folders `/workspace/sc-v2-cfpreview-*/secret/` (≈1 MB each) hold `deploy-put.js` (old bundle; reads secrets from `env` only, no literal keys found by pattern scan), `completion.jwt` (asset-upload JWTs, **all expired**, latest exp 1 Dec 2026 02:41 WAT), `session.json` (upload session JWT + bucket list), and in `b1c47a8` a `test-links.json` (preview signing links). Only `/workspace/sc-build-tools/make-deploy.sh` references them. Cleanup plan in `V2_INTEGRATION_REPORT.md` §9. Not deleted. Still **Open**.
- **GAP-UI-HDR-1:** Designer changes integrated; phase-d-ui 22/22. Still **Open** until preview check.

## 7. Phase 1 update: backend and security foundation (owner brief t338u, 6 Dec 2026, WAT)

Source: `docs/V2_PHASE1_SECURITY_REVIEW.md`, `docs/V2_PHASE1_IMPLEMENTATION_REPORT.md`, `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md`.
Status vocabulary follows spec 1.3. Nothing here is ACCEPTED. **SC Inspector independent review: Stage 1 and Stage 2 delivered (PASS WITH CONDITIONS); final review of the closure commit `00264a1`: PASS WITH CONDITIONS (`docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`).**

### 7.1 New gaps from the Phase 1 security review

| ID | Severity | Gap | Status after Phase 1 | Evidence | Owner / next |
|---|---|---|---|---|---|
| SEC-01 | High | Session owners refused on own `/doc/pdf` and `/doc/status`; valid sessions counted as auth failures | IMPLEMENTED, INTEGRATED, TESTED (not deployed) | docs.js `canReadDoc`/`blockedAuth`; phase1-security SEC-01 | Inspector review; preview deploy needs approval |
| SEC-07 | High | OAuth completion inline script blocked by preview CSP (`script-src 'self'`) | IMPLEMENTED, INTEGRATED, TESTED offline (not deployed; not browser-verified) | oauth.js `doneHtml`; preview-entry.js:26-27; live CSP header 6 Dec | Real-browser check after an approved preview deploy |
| SEC-02 | Medium | Sessions evicted from the 20-entry index stay valid and unrevocable | IMPLEMENTED, INTEGRATED, TESTED | accounts.js `trimSessionIndex` | Inspector |
| SEC-04 | Medium | OAuth login CSRF (state not bound to the browser) | IMPLEMENTED, INTEGRATED, TESTED (refusal paths; success path needs a real provider) | oauth-bind.mjs; oauth.js `start`/`callback` | Real-provider check after an approved preview deploy |
| SEC-06 | Medium | Claim could strand the signed-in account's documents or Pro | IMPLEMENTED (refusal guard), TESTED. Merge design only | accounts.js `claim`/`ownsData` | Phase 2 owner-set design (§5) |
| SEC-09 | Medium | Anonymous document creation (Phase 0 B5 / G3) | NOT STARTED (design and contract done) | design §6 | Phase 2 + 4 |
| SEC-11 | Medium | Per-isolate limits; no per-account login throttle; limiter clears at 5,000 keys | NOT STARTED (inventory and assessment done) | index.js:10-19 | Owner-approved plan, Phase 2 |
| SEC-03 | Low | No absolute session lifetime | IMPLEMENTED, TESTED (90 days) | accounts.js `sessionTooOld` | Inspector |
| SEC-05 | Low | Login timing reveals registered emails | IMPLEMENTED, TESTED | accounts.js `passwordOk` | Inspector |
| SEC-08 | Low | Unhandled exceptions give a platform HTML page, no JSON/CORS | IMPLEMENTED, INTEGRATED, TESTED | index.js `handle` wrapper | Inspector |
| SEC-12 | Low | PBKDF2 100k iterations, no hash version | NOT STARTED | accounts.js:10 | Phase 2 (verify hosted limit first) |
| SEC-13 | Low | Tokens in localStorage (CSP-dependent) | NOT STARTED | app.js:145-146 | Phase 3/8 |
| SEC-14 | Low | KV eventual consistency on single use and revocation | NOT STARTED | accounts.js `verify`/`reset`, oauth state | Inspector decision |
| SEC-15 | Low | `/account/paypal-sub` returns exception text | DEFERRED (payments excluded) | paypal-rest.js:49 | Phase 6 |
| SEC-22 | Low | Register/forgot timing differs for known and unknown emails | NOT STARTED | accounts.js `register`/`forgot` | Phase 2 |
| SEC-23 | Low | Length-only password policy | NOT STARTED | accounts.js `passwordShape` | Phase 2 |

### 7.2 Updates to existing entries

- **GAP-BK-EXP-1** (bearer-key expiry): restated as SEC-10, Medium, NOT STARTED. Design in `V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` §4 (rotation endpoint, `khRetired`, no forced expiry without owner decision).
- **Phase 0 corrections:**
  - (a) B13 "no deletion route" is wrong. Deletion exists as `POST /doc/cancel` `{"action":"delete"}`, owner-checked in the coordinator (docs.js `cancelDoc`/`runLifecycle`). G9 is reduced to "retention rules and UI".
  - (b) Phase 0 row A-05 (Google login DEPLOYED) overstated: before SEC-07 the browser could not store the session on the preview. It is now IMPLEMENTED/TESTED offline, pending a preview deploy and a real sign-in.
- **G10** (no t334u security review) moves to IN PROGRESS: the review is written, Inspector review is pending.
- **G11** (per-isolate limits): documented route by route (implementation report §6). Shared mechanism assessed, not built (SEC-11).

### 7.3 Unresolved security risks (explicit, per the Phase 1 gate)

All are open until fixed and accepted:
- SEC-09 anonymous creation
- SEC-10 non-expiring legacy keys
- SEC-11 distributed login guessing (bounded by PBKDF2 cost and per-isolate IP limits)
- SEC-12 iteration count
- SEC-13 XSS-to-token exposure if CSP weakens
- SEC-14 ~60 s revocation window
- SEC-15 exception text on the PayPal claim route
- SEC-22 enumeration by timing on register and forgot
- SEC-23 weak-password acceptance

## 8. Phase 1 multi-agent integration update (owner brief t339u, 6 Dec 2026, WAT)

Source: integration candidate in `/workspace/p1-integration` (base `f4f1231`, staged, uncommitted and not pushed at that time [closure correction: now commit ee8607f, pushed; CI run 47600768734 passed]), built from the deliveries of SC Scout, SC Gatekeeper, SC Admin, SC Agreements and SC Messenger. Evidence labels (t339u §7): **Implemented** = code in the candidate; **Tested locally** = Miniflare / local Chrome on the box, Node 24.22.1 and 22.23.5. Nothing below is tested in CI, independently reviewed at stage 2, deployed, verified on the live preview, or accepted. Per-finding detail: `docs/V2_PHASE1_SECURITY_REVIEW.md` (integration annotation). No existing ID is dropped or downgraded.

### 8.1 New gaps (Scout revision, Admin, Messenger) and their status in the candidate

| ID | Severity | Gap | Status in candidate | Evidence | Owner / next |
|---|---|---|---|---|---|
| SEC-24 / MIG-01 | High | Claim from a provider-only account left the legacy account with no credential | Implemented (interim 409 `claim-oauth-only`), Tested locally | accounts.js `claim`; accounts.mjs 17; phase1-claim-oauth-regressions | Owner decision D1; read-only S0 inventory for existing victims |
| SEC-30 | Medium | Pre-account takeover through OAuth auto-link by email | Implemented, Tested locally (**behaviour change**: cold OAuth to a password account clears the password and revokes sessions) | oauth.js `linkIdentity` | Owner acknowledgement of the behaviour change |
| SEC-25 | Medium | Revocation undone by sliding renewal on stale KV | Implemented, Tested locally; residual one-request window | accounts.js `sessrev:` | DO-backed sessions (SEC-14 class), Phase 2 |
| SEC-26 | Medium | Concurrent logins drop sessions from the index | Implemented, Tested locally; residual race | accounts.js index merge, `acct.sva` | Same as SEC-25 |
| SEC-27 | Low | Retired account still authenticates with its key | Implemented, Tested locally | docs.js `auth`; accounts.mjs 20 | Stage 2 |
| SEC-28 | Low | Cross-site simple POSTs on unauthenticated routes | Implemented, Tested locally | request-guard.js; ratelimit-shared C1-C19 | Stage 2 |
| SEC-29 / Inspector F1 | Low (prod blocker) | OAuth bind cookie fails on split origin | Implemented, Tested locally (Miniflare; app.js hand-off also in headless Chrome against the local harness, step 6) | oauth.js `start`/`validateReturnUrl`/`DONE_JS`; site/app.js | Real-browser check before any production deploy |
| SEC-31 | Low | Signing/view tokens in API query strings | NOT STARTED | Scout review | Phase 2+ |
| SEC-32..34 | Info | Key reuse, no password change, revocation writes with no TTL | NOT STARTED | Scout review | Backlog |
| ADM-H1 | High | No per-account login throttle | Implemented, Tested locally (10 / 15 min per email, existing GIFT_LOCK DO) | ratelimit.js `guardLogin` | **Owner decision: lockout trade-off** |
| ADM-H2 | High | Reset-mail flooding of a victim | Implemented, Tested locally (3 / h per email) | ratelimit.js `guardForgot` | Stage 2 |
| ADM-M1 | Medium | Verification resend loop | Mitigated, Tested locally | guardLogin + accounts.js `takeMailSlot` (5 / h) | — |
| ADM-M2, ADM-M3 | Medium | Limiter clear-all on overflow; IPv6 per-address buckets | Implemented, Tested locally | ratelimit.js `createLimiter` | — |
| ADM-M4 | Medium | `/ipn`, `/paypal-webhook` have no rate limit | NOT STARTED (payments excluded) | index.js | Phase 6, owner approval |
| ADM-L1 | Low | Access-certs fetch failure not cached | Implemented, Tested locally (30 s backoff) | ops/auth.js | — |
| ADM-L2..L5 | Low | docs.js second auth-failure map; invite slot not refunded; DO `rl:`/`newacct:`/`invday:` never reclaimed; `/verify`+`/check` unprefixed key | NOT STARTED | Admin report | Phase 2 |
| DEF-1 | Low-Medium | Non-object JSON body gave a 500 | Implemented (router guard and handler), Tested locally | request-guard.js, accounts.js | — |
| DEF-2 | Low-Medium | Bogus bearers locked genuine users out on a shared IP | Implemented, Tested locally | index.js `afh:` ceiling | — |
| MIG-02 | Medium | Claim is irreversible (`kh` deleted, no copy) | NOT STARTED (design §5.2 `khRetired`) | migration design | Phase 2 |
| MIG-04 | Medium | `grantPro` can replace a `life` pointer with a weaker one | NOT STARTED (payments/Lifetime excluded) | docs.js `grantPro` | Owner decision D5 |
| INT-1 / S2-F1 | Medium (found at integration; Inspector stage 2: Low residual) | Gatekeeper's `#session=` hand-off in `site/app.js` would accept a crafted link and sign the browser into another account (login CSRF through the fragment); stage 2 found the guard untested and the marker left behind after a same-origin success or an abandoned sign-in | **Fixed at step 6: Implemented / Tested locally, not re-reviewed.** Marker read and removed on every page load and cleared by `done.js` on the same-origin path; one-time value `n` (tab-generated, Worker-validated, stored as `hn`, echoed in the fragment, compared, single use) | site/app.js `consumeOauthSession`; oauth.js `start`/`DONE_JS`; `site/test/oauth-handoff-browser.mjs` (8), phase1-security (+3), oauth.mjs (+1) | Optional Inspector re-review; real-browser split-origin check with the verification gate |
| GAP-REC-OAUTH-1 (S2-F2) | Low (owner product decision) | **Google-only account recovery after SEC-30:** after a cold Google link the password is cleared and `forgot` issues a reset only when a password exists, so there is no password-reset path; if Google access is lost there is no recovery | OPEN, deferred to the owner (recovery policy deliberately unchanged, boundary 16). Options: (a) allow `forgot` to set a first password; (b) Google remains the only recovery path; (c) a support-assisted path | accounts.js `forgot`; oauth.js `linkIdentity` (SEC-30); Inspector stage 2 S2-F2; implementation report §17 O1 | Owner: decision O1. If (a) or (c): SC Gatekeeper (+ Agreements for the migration design) in Phase 2 |
| GAP-SEC07-BROWSER (Inspector F2 / S2-F3) | Low | SEC-07 (OAuth completion page under `script-src 'self'`) and SEC-29 split-origin flow are proven offline only, not in a real browser on a guarded preview | OPEN | Inspector stage 1 F2; stage 2 S2-F3; oauth.js `done.js` tests | Owner: coordinator with owner approval of a preview deploy of an exact candidate commit. Next: preview verification gate before any Phase 2 start / production deploy |
| MIG-03 / Inspector F4 (S2-F4) | Medium (Inspector: Low) | `ownsData` trusts `acct.pro` or one `adoc:` key; a document missing from the `adoc:` index would not trigger `claim-would-strand`; the guard is check-then-write over KV | OPEN (DEFERRED by Gatekeeper) | accounts.js `ownsData`/`claim`; migration design §5.3 | Owner: SC Gatekeeper (accounts.js) with SC Agreements (design); needs decision D7 (DO-serialise claim or accept). Next: Phase 2 |
| GAP-SEC29-WORKERS-DEV (Inspector residual info) | Info | At ee8607f `isCallbackOriginAllowed` accepted any `*.workers.dev` request hostname as the OAuth callback origin | **Implemented, Tested locally at closure (00264a1)**: see §9.1. The function was replaced by `isOAuthOriginAllowed`, shared by `start` and `callback`, without the `*.workers.dev` allowance. Residual: configuration dependency (GAP-SPLIT-ORIGIN-CONFIG). Not accepted by the owner | oauth.js `isOAuthOriginAllowed` | Owner configuration of `OAUTH_ALLOWED_ORIGINS` |

### 8.2 Updates to existing entries

- **SEC-11** (per-isolate limits): partly addressed. Login and forgot per-email limits are global through the existing `GIFT_LOCK` DO (no new binding); all per-IP limits remain per isolate. Moves from NOT STARTED to IMPLEMENTED (partial), Tested locally.
- **SEC-12** (PBKDF2 version): Implemented, Tested locally (`alg`/`iter` fields, upgrade on login, 100,000 iterations). The hosted iteration limit is still unverified.
- **SEC-13** (tokens in localStorage): still open; the split-origin OAuth hand-off adds one more path that writes the session to `localStorage`.
- **SEC-22** (register/forgot timing): still open. Unverified login now returns the generic 401 with a silent resend (Gatekeeper), which removes the 403 enumeration signal on login.
- **SEC-04 / Inspector F3**: refusal tests now prove the bind check (token-exchange mock never called).
- **G10** (security review) stays IN PROGRESS until Inspector stage 2.
- **G11** (per-isolate limits): see SEC-11 above.

### 8.3 Unresolved security risks after integration (explicit)

Open until fixed and accepted (the step-6 list, corrected at closure): GAP-REC-OAUTH-1, GAP-SEC07-BROWSER, SEC-09, SEC-10, SEC-11 (per-IP parts), SEC-13, SEC-14 (residual: the OAuth state row), SEC-15, SEC-22, SEC-23, SEC-31, MIG-02, MIG-04, ADM-M4, ADM-L2..L5, the residual windows of SEC-25/SEC-26, and the unverified real-browser behaviour of SEC-07 and SEC-29.

Superseded at closure and removed from that list: GAP-SEC29-WORKERS-DEV (Implemented, Tested locally; only the configuration dependency GAP-SPLIT-ORIGIN-CONFIG remains) and MIG-03 / F4 (largely resolved by `ownsData` plus the durable `used:` counter; the residual is never-sent drafts whose `adoc:` row expired, plus the D7 claim race tracked as GAP-CLAIM-RACE). See §9.1. None of these is accepted by the owner.

### 8.4 Step 6: Inspector stage 2 (PASS WITH CONDITIONS, all Low) and integrator response

Label for the Inspector: **Independently reviewed (PASS WITH CONDITIONS)**. The S2-F1 fix is **Implemented / Tested locally, not re-reviewed**. Findings: S2-F1 fixed (INT-1 row above); S2-F2 deferred to the owner (GAP-REC-OAUTH-1); S2-F3 = Stage 1 F2 and S2-F4 = Stage 1 F4 kept open with owners and next phase (rows above and §8.1 MIG-03). See `docs/V2_PHASE1_INSPECTOR_REPORT.md`, "Integrator response".

## 9. Phase 1 closure (6 Dec 2026, WAT)

Base `ee8607f`, pushed; CI run 47600768734 passed. Closure commit `00264a1` (CI run 47702507158 failed on two test-stability issues, see `docs/V2_PHASE1_FINAL_TEST_REPORT.md`; follow-up commit `20d8839` passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`)). **Tested locally** means Miniflare or local headless Chrome, Node 22.23.5 and 24.22.1. Nothing here is deployed, tested against real Google or hosted KV, or accepted by the owner. No existing ID is dropped or downgraded.

### 9.1 Status changes

| ID | Before | Closure candidate | Evidence |
|---|---|---|---|
| MIG-03 / Inspector F4 / S2-F4 / DEF-1 (`ownsData` trusts `adoc:`) | OPEN | **Implemented, Tested locally.** The durable `used:` counter is also read, and the check fails closed. Residual: never-sent drafts are not counted by `used:`. CI on the closure follow-up `20d8839` passed (run 47713002992); the residual stays OPEN until the owner decides D7 and accepts it | phase1-closure-regressions OWN |
| GAP-SEC29-WORKERS-DEV | OPEN, accepted for now | **Implemented, Tested locally.** `start` no longer accepts any `*.workers.dev` host; it shares `isOAuthOriginAllowed` with `callback` | closure-regressions L3 |
| SEC-14 (single-use tokens) | OPEN | **Implemented, Tested locally** for verify and reset (atomic DO spend, fail closed). The OAuth state row still uses KV delete-then-validate. Hosted KV not tested | closure-regressions TOK |
| SEC-11 (per-isolate limits) | IMPLEMENTED (partial) | Partial. The `/account/new` cap is per /64 (DO). `noteAuthFailure` is /64 with no clear-all, but **still per isolate** | closure-regressions NEW, NAF |
| DEF-7 (`eraseDoc` single page) | (new at closure) | **Implemented, Tested locally** | closure-regressions ERA |

### 9.2 New gaps found at closure

| ID | Severity | Gap | Status | Source | Owner / next |
|---|---|---|---|---|---|
| GAP-DOS-EMAIL-THROTTLE (DOS-1, DOS-2, L5) | Medium-High (availability) | Anyone who knows an email can keep that customer's password login (10 per 15 min) and reset mail (3 per hour) blocked indefinitely; a correct password from the victim's own IP is refused | OPEN | Rate-limit closure §0, §3 | Owner L1 |
| GAP-DOS-RESET-REPLACE (DOS-3) | Medium | An attacker's forgot request deletes the victim's live reset token | OPEN | Rate-limit closure DOS-3 | Owner L1 |
| GAP-DOS-RESET-NOCLEAR (DOS-4) | Low-Medium | A successful reset does not clear the login counter | OPEN | Rate-limit closure DOS-4 | Owner L1 |
| GAP-DOS-NAT (DOS-5) | Low | Per-IP `login:` 8/min counts successes; a shared NAT can lock itself out | OPEN | Rate-limit closure DOS-5 | Owner L1 |
| GAP-DO-STORAGE (DOS-7) | Low | Rate-limit DO names (and, since the closure, `spent:` token names) are never cleaned up | OPEN | Rate-limit closure DOS-7 | Proposed (DO class change) |
| GAP-COLD-LINK-LOCKOUT (Scout L1) | Medium (lockout) | A cold Google sign-in permanently removes a verified customer's password and signs them out everywhere; forgot sends no reset | OPEN | Security closure L1; auth closure §A | Owner B1 + O1 |
| GAP-CLAIM-PROVIDER-LOSS (Scout L2, DEF-3) | Low | A password+Google account loses Google sign-in after claiming a key | OPEN | Security closure L2; data closure DEF-3 | Owner D1 |
| GAP-LIFETIME-OVERWRITE (DEF-4) | Medium (payment-adjacent) | `grantPro` lets a subscription or gift pointer replace a live Lifetime pointer | OPEN | Data closure DEF-4 | Owner D5 |
| GAP-CLAIM-RACE (DEF-2, MIG-03 residual) | Medium | A claim racing a document creation can orphan the document; a double claim can leave inconsistent `em:` rows | OPEN | Data closure DEF-2 | Owner D7 |
| GAP-TTL-ALIGN (DEF-5) | Low-Medium | `adoc:` rows and photo blobs are not refreshed when `doc:` is rewritten | OPEN | Data closure DEF-5 | Owner D8 |
| GAP-SPLIT-ORIGIN-CONFIG (Scout L3/L4, C2) | Low (fails closed) | Split-origin Google sign-in needs the Worker origin in `OAUTH_ALLOWED_ORIGINS`; `www.` and surge.sh origins are refused by the SEC-28 guard | OPEN | Security closure L3, L4 | Owner configuration; C2 deploy check proposed |
| GAP-SVA-RMW (SEC-26 residual, C6, L7) | Low | `sva` lives inside `acct:<id>`, so a concurrent account write can erase it; same-millisecond edge | OPEN | Security closure C6 | Proposed with P5 |
| GAP-FREEIP-V6 | Low | The monthly free-document cap per network (`freeip:`) still uses the raw-IP hash | OPEN | Rate-limit closure 4.1 | Proposed (audit-hash side effect) |
| GAP-S0-INVENTORY (O-1) | Unknown | Existing victims (stranded claims, orphaned docs, downgraded Lifetime) cannot be counted without a read-only production inventory | OPEN | Data closure O-1 | Owner D1 (approval to read production) |

### 9.3 Still open from earlier sections

GAP-REC-OAUTH-1 (owner O1), GAP-SEC07-BROWSER (no deployed-browser check; preview deploy not performed), SEC-09, SEC-10, SEC-13, SEC-15, SEC-22, SEC-23, SEC-31, MIG-02, MIG-04, ADM-M4, ADM-L2..L5. The final inspector review of `00264a1`, `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`, is delivered: PASS WITH CONDITIONS.

### 9.4 Final Inspector review of `00264a1` and the CI follow-up

The final Inspector review (`docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`) is PASS WITH CONDITIONS. It is a report, not owner acceptance. Integrator status of its findings:

| ID | Severity | Status after the follow-up commit |
|---|---|---|
| FI-1 (SEC-05 timing flake) | Low (test quality) | Implemented, Tested locally: warm-up, 7 samples, medians, plus a deterministic check that the unknown-email path calls PBKDF2 as often as the known-email path. CI on `20d8839`: run 47713002992 success |
| FI-2 (`fr-render` fixed sleeps) | Low (test quality) | Implemented, Tested locally: polls until the language is `fr`, with a timeout. CI on `20d8839`: run 47713002992 success |
| FI-3 (split-origin needs `OAUTH_ALLOWED_ORIGINS`) | Low (deploy config) | OPEN: same as GAP-SPLIT-ORIGIN-CONFIG, owner configuration |
| FI-4 (cold Google link, no first-password path; B1 + O1) | Low (owner decision) | OPEN: owner decision, not changed |
| FI-5 (F4 residual: unsent draft with expired `adoc:`; D7 race) | Info | OPEN, documented |
| FI-6 (stale docs) | Info | Corrected in the follow-up commit (this register §9, the Inspector stage report table, the implementation report) |

CI: run 47702507158 on `00264a1` FAILED (the SEC-05 and `fr-render` test flakes above; `preview-guard` job passed). The follow-up commit `20d8839` passed CI: run 47713002992 (https://github.com/Gabii2178/SignedChange/actions/runs/47713002992), conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`). The final Inspector delta review of `20d8839` is PASS WITH CONDITIONS (see the appended section of `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`). A later docs-only commit records this; it is not covered by that run.
