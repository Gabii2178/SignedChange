# SignedChange V2: Phase 0 baseline (independent reassessment)

Baseline: branch `Gabii2178-patch-1` at `001f9dfb05d068ae9e4f11b966a0ed3c42eb65c9` (6 Dec 2026, WAT).
Governing spec: `docs/V2_MASTER_SPEC.md` (owner message t334u). Phase 0 leads per spec Part X: SC Scout and SC Inspector.
Prepared by Grok Bot as executor. This is a read-only audit and does not grant acceptance. Only the owner can mark a requirement ACCEPTED.

## What was done

- Confirmed the baseline. Local tree `/workspace/sc-deploy-61c464b` was fast-forwarded to `origin/Gabii2178-patch-1`. `git rev-parse HEAD` = `001f9dfb05d0…eb65c9` and the working tree is clean apart from the two new docs. `001f9df` differs from the deployed `61c464b` only in 3 docs files (`git diff --stat 61c464b 001f9df`: docs only), so the deployed code equals the baseline code.
- Saved the spec verbatim as `docs/V2_MASTER_SPEC.md` (41,875 characters of spec text plus a short note that tables lost their separators in the paste).
- Ran the local fast test groups on the baseline tree with Node v24.22.1: `node scripts/test-all.mjs --group worker,payment-local,ops,preview,site`. Result: **Suites 38/38 passing, 981 checks pass, 0 fail**. Log: `signedchange-reports/phase0/test-fast-001f9df.log` (box).
- Live preview, read-only GETs only (6 Dec 2026, 00:13 WAT):
    - 16 route GETs, log `phase0/live-gets.txt`;
    - `preview/verify-live-preview.mjs --expect 61c464b…`: **10 pass, 0 fail**, output `phase0/verify-live-now.json`.
- Grepped source with file:line evidence and reviewed existing reports (Phase A–G, integration, deploy evidence of 4 Dec).

## What was not done

- No code edits, builds for deploy, deploys (preview or production), merges, pushes, or branch creation.
- No changes to Cloudflare, KV/DO, D1, DNS, routes, secrets, PayPal, Gemini or Resend. No emails sent, no logins, no form submissions.
- Browser suites (8 suites, Playwright) and the Node 22 run were **not rerun** in this pass, to save credits. The last full run is cited from earlier evidence: 46 suites / 1410 checks on Node 22 and 24 for `0cd3bc4`/`61c464b`, Phase G reports. CI run 47227061186 is reported green by the coordinator; I did not re-read its logs here.
- Cloudflare account settings (bindings, secrets list, prod deployment id) were **not re-queried**. The values below are from the 4 Dec deploy evidence (`phase-g/deploy/bindings-after.txt`, `whoami.txt`). The prod Worker `signedchange-unlock` was last recorded at deployment `7ac8b6a9…` (4 Nov).
- PayPal sandbox, Google OAuth end to end, and real mail delivery could not be exercised read-only.

Status vocabulary (spec 1.3): NOT STARTED / IN PROGRESS / IMPLEMENTED / INTEGRATED / TESTED / DEPLOYED / BLOCKED / DEFERRED. In this document:

- IMPLEMENTED means code exists.
- INTEGRATED means it is wired into the real request path.
- TESTED means it is covered by a local automated suite that passed today.
- DEPLOYED means it is live on `signedchange-v2-preview` (code equals `61c464b`) and was seen by a GET today.

None of these statuses means it works for a real customer end to end in a browser.

---

## 1. Baseline audit (headline)

| # | Finding | Evidence |
|---|---|---|
| B1 | Live billing is still **$9/month + $49 one-time Lifetime**. The spec requires $5/month and $49/year, with Lifetime discontinued. | `site/index.html:14` (JSON-LD offer "Pro Lifetime" 49.00), `:90` ("Buy Lifetime"), `:98` ("Pro Monthly is $9 USD per month. Pro Lifetime is $49 USD once."). `site/pricing.html:9`. `worker/src/index.js:163,167` (IPN checks `SUB_PRICE`, period `1 M`). `worker/src/paypal-rest.js:91-135` (Lifetime order/capture → `grantPro type:'life'`). Live GET `/`: "$9" ×2, "lifetime" ×3, no $5. |
| B2 | A **$5 monthly / $49 yearly offer model with $9/$60 crossed-out references exists but is disconnected**. It runs only in tests, on a fake provider with D1, and is not in the request path. | `worker/src/billing/offers.js:3-11` (`pro-monthly` 5.00 ref 9.00 crossed-out; `pro-yearly` 49.00 ref 60.00 crossed-out). `billing/d1-repo.js:5` `PROVIDER='fake'`. `rg "billing/" worker/src` (excluding billing/) matches only `ops/tests/*`. |
| B3 | **Entitlements are monthly-only.** Yearly would be truncated. | `worker/src/index.js:171` (+32 days per IPN payment). `worker/src/paypal-rest.js:3` (`BUFFER=3d, MAX_AHEAD=40d`), `:32` (paidThrough capped at now+40d). `worker/src/docs.js:63-68` (`proStatus` knows only lifetime / monthly / gift). |
| B4 | **Lifetime recognition is in place** (preservation baseline). | `docs.js:63` (`type==='life'` → `plan:'lifetime'` if txn not revoked); suite `payment-local life` 21/21 pass today. |
| B5 | **Document creation does not require a real authenticated user.** `POST /account/new` mints an anonymous bearer-key account, which can then call `POST /doc/create`. | `worker/src/index.js:246` (`/account/new` → `D.newAccount`, no credential), `:265-268` (only requires *a* principal, session **or bearer key**), `:280` (`/doc/create`). `docs.js:49` `newAccount`. This conflicts with spec 4.4 and gate B "Unauthenticated document creation is blocked". |
| B6 | **Operations Console is implemented and tested locally but not reachable.** No D1 `OPS_DB`, no Cloudflare Access. | `worker/src/index.js:220` (gate: `OPS_CONSOLE=preview-enabled`, preview env, allow-listed host, binding). `worker/src/ops/*` (roles, audit, redact, staff). Suites ops-* pass today. Live `GET /ops` → **404** `{"error":"not found"}`. |
| B7 | **PDF 503 is open.** It was not reproduced, and the root cause is not established. | `phase-g/deploy/pdf503-live-log.json` (7/7 → 200 on 4 Dec). Spec 9.4 / gate H require investigation with evidence. |
| B8 | **Mail is wired but switched off on the preview.** There is no welcome template and no preview mail-capture sink. | `worker/src/email-adapter.js:5` (needs `RESEND_API_KEY` **and** `MAIL_SEND_ENABLED="true"`), `:9` (sender `support@signedchange.com`, correct). `email-templates.js:58` (12 templates: account.verify/reset/password-changed, invite.sign/reminder, doc.signed/declined/cancelled/completed/viewed/expiring/counterproposal; **no welcome**). `docs.js:79` (paid welcome still via legacy Brevo `sendWelcome`). `preview-entry.js` has no mail capture. Preview has no `MAIL_SEND_ENABLED` (4 Dec bindings evidence). |
| B9 | **Apple/Microsoft:** no buttons are shown (compliant), but the endpoints answer **200** "configuration-pending". | `rg -i "apple\|microsoft" site/app.html site/app.js` gives no matches. `worker/src/oauth.js:13` (`PROVIDERS=['google','apple','microsoft']`). Live GET `/account/oauth/apple/start` → 200 config-pending, `/account/oauth/google/start` → 302. |
| B10 | **Preview isolation holds** for payments and the production API. | `verify-live-now.json` 10/10 (marker present, commit 61c464b, no PayPal SDK, no production API/surge origin, `/ipn` 404). Live `/paypal-webhook`, `/ipn` → 404 "Payments are disabled in this preview." (`preview-entry.js:25` BLOCKED list). |
| B11 | **Rate limits are per isolate** (in-memory), not global. | `worker/src/index.js:12` (`function rateLimited` uses an in-memory map). Spec 9.4 requires this to be described accurately. |
| B12 | **Repo planning docs are stale or conflicting.** | `docs/V2_GAP_REGISTER.md:26` still says the live preview loads production PayPal. That was fixed: today's verify-live check `app-js-no-paypal` passed. Phase A–G registers predate the t334u pricing and auth decisions. |
| B13 | **There is no document deletion route.** | `rg "doc/delete\|deleteDoc" worker/src` gives no matches. Cancellation exists (`index.js:286`, `docs.js:1414`). |

## 2. Current-state architecture

```
Browser (site/*.html, app.js, sign.html, verify.html, i18n/, theme.js, sc.css)
   │  same-origin fetch (preview build rewrites API origin; build-preview.mjs)
   ▼
Cloudflare Worker  signedchange-v2-preview  (entry: worker/src/preview-entry.js → index.js)
   ├─ preview-entry: payment routes BLOCKED (/ipn, /paypal-webhook, /account/paypal-*), noindex, marker /preview-build.json
   ├─ index.js router: public (/doc/view, /doc/sign, /doc/decline, /doc/pdf, /doc/verify, /doc/history, /doc/compare, /doc/templates),
   │    auth (/account/register|login|verify|reset… → accounts.js; /account/oauth/* → oauth.js),
   │    principal-required (/account/me, sessions, revoke, claim, link, identity, /doc/create, /doc/draft, /doc/cancel, PayPal claim)
   ├─ docs.js: accounts (bearer key), docs, drafts, versions, fingerprints, PDF, verify, notify; DO coordinator for sign races
   ├─ accounts.js: email/password (PBKDF2 accounts.js:23), sessions, claim legacy key (accounts.js:261)
   ├─ oauth.js: Google live; Apple/Microsoft config-pending
   ├─ email-adapter.js / email-templates.js (Resend; gated), email.js (legacy Brevo welcome)
   ├─ paypal-rest.js + IPN in index.js: $9 sub / $49 Lifetime (disabled in preview)
   ├─ billing/*: $5/$49 offer model + D1 repo + fake adapter  (NOT wired)
   └─ ops/*: console, roles, audit, redact  (wired behind gate; needs OPS_DB D1 + Access, absent)
Storage (preview): KV PAYMENTS (preview namespace), DO GIFT_LOCK (GiftLock), no D1, no R2.
Production (untouched): Worker signedchange-unlock, prod KV 5c355c98…, prod DO 4b85e9b1…, SITE_ORIGIN signedchange-app.surge.sh, PayPal live.
```

Bindings source: `preview/wrangler.preview.jsonc:9,29,34-35,38`. Live preview version `f210b77c-207a-4fc8-aa24-7b4d2efc8bd9`, marker `sourceCommit 61c464b`, `sourceDirty false` (GET `/preview-build.json` today). Preview secrets (names only, 4 Dec): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, RESEND_API_KEY, TOKEN_SECRET.

## 3. Requirement traceability matrix

72 requirements traced: TESTED 19, DEPLOYED 16, IN PROGRESS 14, NOT STARTED 13, IMPLEMENTED 6, BLOCKED 2, INTEGRATED 1, DEFERRED 1. None is ACCEPTED.

Evidence key:

- `T` = suite passed today (fast groups);
- `L` = live GET today;
- `C` = code file:line;
- `E` = earlier evidence (not rerun).

| ID | Spec ref | Requirement | Status | Evidence |
|---|---|---|---|---|
| P-01 | III, A | Logo and blue/orange identity preserved | DEPLOYED | C `site/sc.css` tokens (--sc-navy/--sc-amber); L pages 200 |
| P-02 | 4.1, A | Public website professionally redesigned (11 sections) | IN PROGRESS | L `/` 200; current page predates t334u, no redesign against 4.1 checklist |
| P-03 | 3.3, A | Light/dark/system themes | DEPLOYED | C `site/sc.css:36` prefers-color-scheme, `site/theme.js:4` data-theme |
| P-04 | 3.3, A | Agreement sheet stays white | DEPLOYED | C `site/sc.css:161,276` `.sheet` #fff !important |
| P-05 | 3.4, A | EN/FR across all surfaces | TESTED | C `site/app.html:23` language select; T site i18n-coverage, fr-coverage, fr-render pass. Email FR templates exist (`email-templates.js:101`) |
| P-06 | 3.5, A | Responsive and accessibility checks completed | IN PROGRESS | E browser m4 contact sheets (Phase G); no formal accessibility audit |
| P-07 | A | Dashboard / account / builder / signing / verify redesigned | NOT STARTED | No t334u redesign work on the branch |
| P-08 | A | No placeholder or misleading controls | IN PROGRESS | B9 (no Apple/MS buttons); B1 Lifetime still sold in copy |
| A-01 | 4.2, B | Email registration / login / logout | TESTED | C `accounts.js`; T worker accounts 35/35 |
| A-02 | 4.2, B | Email verification + resend (rate limited) | TESTED | T accounts; real delivery off on preview (B8) |
| A-03 | 4.2, B | Forgot / reset password (expiring, single-use) | TESTED | T accounts; email off on preview |
| A-04 | 4.2, B | Password hashing secure | IMPLEMENTED | C `accounts.js:23` PBKDF2 (iteration review pending in Phase 1) |
| A-05 | 4.2, B | Google login/registration, state validation | DEPLOYED | T oauth 48/48; L `/account/oauth/google/start` 302; end-to-end Google login not verified |
| A-06 | 4.2, B | Safe account linking (no unsafe email matching) | TESTED | T oauth; security review pending |
| A-07 | 4.2 | Apple/Microsoft deferred, no buttons | DEFERRED | C no matches in app.html/app.js; L endpoints answer 200 config-pending (B9) |
| A-08 | 4.2, B | Sessions: create, expiry, revoke, management | TESTED | C `index.js` `/account/sessions`, `/account/session/revoke`; T accounts |
| A-09 | 4.2, G | CSRF protection | IN PROGRESS | C Origin handling `index.js:45`; no explicit CSRF token; review needed |
| A-10 | 4.2, B | Legacy bearer-key claiming preserves IDs/ownership | TESTED | C `accounts.js:261-295` (verified email required, audit 'claim'); T accounts |
| A-11 | 4.3 | Recovery: lost browser / other device / enumeration-safe | IN PROGRESS | Reset and sessions exist; enumeration and log-exclusion review not done |
| A-12 | 4.4, B | Unauthenticated document creation blocked | NOT STARTED | B5: `index.js:246,265-268,280` |
| D-01 | 5.1 | Guided creation workflow | DEPLOYED | Existing builder `site/app.html`; not redesigned to 5.1 |
| D-02 | 5.2, C | Drafts: save/reopen/edit/delete, local vs server labelling | IN PROGRESS | C `index.js` `/doc/draft` GET/POST, `docs.js:491`; draft delete and labelling not verified |
| D-03 | C | Templates | DEPLOYED | C `index.js:253` `/doc/templates`, `template-schema.js` |
| D-04 | 5.3 | Review before publication | DEPLOYED | Existing review step (not re-verified in browser this pass) |
| D-05 | 5.4, C | Publish, share link, status | DEPLOYED | C `/doc/create` `index.js:280`; T lifecycle 23/23 |
| D-06 | 5.5, C | Invited signer signs without account | DEPLOYED | C `/doc/sign` public, `docs.js:1188`; T lifecycle |
| D-07 | 5.6, C | Decline with reason | DEPLOYED | C `index.js:252`, `docs.js:1195` |
| D-08 | 5.6, C | Cancellation by creator | DEPLOYED | C `index.js:286`, `docs.js:1414` |
| D-09 | 5.6, C | Deletion under ownership/retention rules | NOT STARTED | B13; retention proposal awaiting owner (integration/V2_PDF_ARCHIVE_AND_RETENTION_PROPOSAL.md) |
| D-10 | 5.7, C | Versioning + comparison | DEPLOYED | C `/doc/history`, `/doc/compare` `index.js:255`; T compare-render 14/14 |
| D-11 | 5.7, C | Stale-version signing rejected | TESTED | C `docs.js:724` hash mismatch → 409; T sign-race |
| D-12 | 5.7, G | Fingerprints / integrity preserved | TESTED | C fingerprint epoch `sc:fp-epoch:v1`; T sign-race |
| D-13 | 5.8, C | PDF generation | DEPLOYED | C `index.js:250` (per-IP limit), `docs.js:1304`; E 7/7 200 on 4 Dec |
| D-14 | 9.4, H | PDF 503 investigated, resolved or blocked with evidence | IN PROGRESS | B7 |
| D-15 | 5.8, C | Verification | DEPLOYED | C `index.js:256`, `docs.js:1337`; L `/verify.html` 200 |
| D-16 | C | Concurrent / duplicate submissions | TESTED | T sign-race; E reliability suite |
| M-01 | 6.1, D | Sender support@signedchange.com | IMPLEMENTED | C `email-adapter.js:9` (sending disabled on preview) |
| M-02 | 6.1, D | Welcome email (branded, adapter) | NOT STARTED | B8 (no template; legacy Brevo path `docs.js:79`) |
| M-03 | 6.1, D | Verification / reset / invite / completion / decline emails EN+FR | TESTED | C `email-templates.js:58,101`; T email-r6 21/21; no real delivery |
| M-04 | 6.2, D | Real delivery on preview (Resend, domain verified) | BLOCKED | `MAIL_SEND_ENABLED` not set (owner decision); domain verification not checked |
| M-05 | 6.2, D | Invitation UI hidden when it cannot deliver | IMPLEMENTED | Phase F/G gating (E); not browser-verified this pass |
| M-06 | 6.3, D | Preview mail capture/sink for E2E | NOT STARTED | No capture in `preview-entry.js`/`email-adapter.js` |
| M-07 | D | Expiry date formatting | IN PROGRESS | E ISO dates in emails (open item) |
| $-01 | 7.1, E | Pro Monthly $5/month | IN PROGRESS | B2 model only; live is $9 (B1) |
| $-02 | 7.1, E | Pro Yearly $49/year | IN PROGRESS | B2 model only; no yearly plan in request path |
| $-03 | 7.1, E | Crossed-out $9 and $60 (=12×$5) shown correctly | IN PROGRESS | B2 `offers.js` reference fields; not in UI (live no $60/$5) |
| $-04 | 7.1, E | No new Lifetime sales | NOT STARTED | B1 (`paypal-rest.js:91`, `index.html:90`) |
| $-05 | 7.2, E | Existing Lifetime preserved | TESTED | B4 |
| $-06 | 7.3, E | Separate plan IDs, server plan/currency/period validation | IN PROGRESS | B2 model; live checks only `SUB_PRICE`/`1 M` (`index.js:163`) |
| $-07 | 7.4, E | Period-aware entitlements (yearly not cut at ~1 month) | NOT STARTED | B3 |
| $-08 | 7.3, E | Webhook signature validation | IMPLEMENTED | C `paypal-rest.js:59-69` verify-webhook-signature; disabled in preview |
| $-09 | 7.3, E | Idempotent processing, refunds/reversals | TESTED | T payment-local billing-phase2/5, billing-ops (fake provider / local) |
| $-10 | 7.5, E | PayPal sandbox journeys (20 tests) | NOT STARTED | No sandbox plans or credentials; payments blocked in preview |
| $-11 | 7.6, E | Pricing copy everywhere (home, app, FAQ, terms, JSON-LD, analytics) | NOT STARTED | L `/`, `/pricing.html`, `/app.html`, `/terms.html` all show $9/$49 Lifetime |
| $-12 | E | Free plan $0, 3 creations enforced | DEPLOYED | Existing free allowance (docs.js); not re-tested beyond T lifecycle |
| O-01 | 8, F | Ops routes integrated into real request path | INTEGRATED | C `index.js:220` gate; L `/ops` 404 on preview (gate closed) |
| O-02 | 8, F | Role/permission matrix, deny by default | TESTED | C `ops/roles.js:6`; T ops suites |
| O-03 | 8, F | Audit trail, redaction, restricted actions | TESTED | C `ops/audit.js`, `ops/redact.js`; T ops |
| O-04 | 8, F | Usable on preview (D1 + Access) | BLOCKED | No D1/Access created (needs owner approval); design `integration/V2_OPS_D1_ACCESS_DESIGN.md` |
| O-05 | A | Ops Console redesigned | NOT STARTED | |
| S-01 | 9.1–9.3, G | Security reviews (auth, authz, session, OAuth, CSRF/XSS, tokens, logging) | NOT STARTED | No t334u security review document |
| S-02 | G | Rate limits documented and tested (per isolate) | TESTED | B11; T rate-limit 13/13 |
| S-03 | 9.2, G | Migration safety / rollback plan | IN PROGRESS | Claim flow audited; no written migration and rollback procedure for pricing or auth |
| S-04 | G | Bearer-key expiry policy | IN PROGRESS | Open item (Phase G) |
| H-01 | H | Full suite Node 22 + 24 | TESTED | T 38/38 fast groups (Node 24) today; E 46/1410 on 22+24 |
| H-02 | H | Browser suites | TESTED | E Phase G (8 browser suites); not rerun |
| H-03 | H | Preview isolation, no prod payment/API | DEPLOYED | B10 |
| H-04 | H | Build guard passes, clean candidate | TESTED | T preview-guard+env, check-preview-env; marker `sourceDirty:false` |
| H-05 | H, XIV | Real customer journey in actual browser (19 steps) | NOT STARTED | Blocked by A-12, M-04/06, $-10 |
| I-01 | I | Master spec in repo | IMPLEMENTED | This commit (`docs/V2_MASTER_SPEC.md`) |
| I-02 | I | Architecture, delivery ledger, gap register updated | IMPLEMENTED | This document (sections 2, 4, 5) |
| I-03 | I | API contracts, design, auth, billing, ops docs per t334u | NOT STARTED | |

## 4. Delivery ledger (state at 001f9df)

| Item | Commit / record | State |
|---|---|---|
| Phases A–F (isolation, auth, OAuth, i18n, email, ops, billing model) | in branch history up to `0cd3bc4` | committed |
| Phase G remediation (owner approval UI, FR strings, browser tests) | `81d46af`, `61c464b` | committed |
| Preview deploy | Worker `signedchange-v2-preview` version `f210b77c…`, commit `61c464b`, 4 Dec | DEPLOYED (preview only) |
| Docs: preview credentials report + handoff | `001f9df` | committed |
| Production | `signedchange-unlock` deployment `7ac8b6a9…` (4 Nov) | untouched by V2 |
| Phase 0 baseline + master spec | this docs-only commit | pending push |

## 5. Gap register (t334u-based; supersedes ordering in `docs/V2_GAP_REGISTER.md`)

| Gap | Severity | Spec | Owner phase |
|---|---|---|---|
| G1 Live pricing $9/mo + $49 Lifetime; no $5/$49yr in request path or UI | Critical | 7.1–7.6, E | 6 |
| G2 Monthly-only entitlement math (32d / 40d cap); yearly would expire about 1 month | Critical | 7.4 | 6 |
| G3 Anonymous bearer-key accounts can create documents | High | 4.4, B | 1/2/4 |
| G4 New Lifetime checkout still live in code (`paypal-rest.js:91`) and copy | High | 7.1/7.2 | 6 |
| G5 No PayPal sandbox plans or credentials for preview | High | 7.5 | 6 (owner provides sandbox) |
| G6 Ops Console unreachable: no D1 `OPS_DB` / Access | High | VIII, F | 7 (owner approval to create) |
| G7 No preview mail capture; real mail disabled; no welcome template; legacy Brevo welcome path | High | VI, D | 5 |
| G8 PDF 503 root cause unknown | Medium | 9.4, H | 4 |
| G9 No document deletion / retention rules | Medium | 5.6 | 4 (owner retention decision) |
| G10 No t334u security review (CSRF, sessions, OAuth, logging) | High | 9.3, G | 1 |
| G11 Rate limits per isolate only | Medium | 9.4 | 1 |
| G12 Public site / dashboard / builder / signing / verify / ops not redesigned to t334u | High | III–IV, A | 3 |
| G13 Apple/MS endpoints return 200 config-pending (no buttons) | Low | 4.2 | 2 |
| G14 Stale planning docs (gap register PayPal claim; A–G registers predate t334u) | Low | I | 0/8 |
| G15 Bearer-key expiry, photo retention, privacy proposals awaiting owner | Medium | 9.2 | owner |
| G16 Email dates ISO format | Low | D | 5 |

## 6. Risk register

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| R1 Pricing migration breaks Lifetime recognition (`type:'life'`) | Med / Critical | Keep `proStatus` life branch; add a regression test; never rewrite txn records |
| R2 Yearly subscribers lose access through monthly math reuse | High if unaddressed / Critical | Period-aware paidThrough; tests at day 33, 41, 366 |
| R3 Requiring sign-in for creation strands existing bearer-key users | Med / High | Keep key access to existing docs; prompt claim; migration tests (IDs, links, fingerprints) |
| R4 Accidental production touch (shared account 4bd3da3a…) | Low / Critical | Preview guard, `check-preview-env --predeploy`, `verify-live-preview`; deploy only with per-commit approval |
| R5 Live PayPal reachable from preview | Low (blocked today, B10) / Critical | Keep BLOCKED list; sandbox-only credentials |
| R6 Real email to customers during tests | Low / High | Keep `MAIL_SEND_ENABLED` unset; build capture sink first |
| R7 Pasted secrets (t294u) and old keys not revoked | Med / Med | Owner rotation after testing (gap record in V2_GAP_REGISTER) |
| R8 Parallel bots editing `index.js` / `docs.js` | High / Med | Single owner per shared file (spec 11.3); coordinator integration order |
| R9 PDF 503 recurs under load | Med / Med | Instrumented repro (Phase 4) |
| R10 Credits/budget exhaustion mid-phase | Med / Med | Small phases, docs-first evidence, lean test groups |
| R11 Per-isolate rate limits bypassed at scale | Med / Med | Document; DO or KV-backed limiter if required |

## 7. Dependency map

```
Phase 0 (baseline) ─► Phase 1 (backend/security foundation)
Phase 1 ─► Phase 2 (auth & recovery) ─► Phase 4 (authenticated creation, lifecycle)
Phase 1 ─► Phase 6 (billing)        [also needs: owner-provided PayPal SANDBOX app + plans]
Phase 1 ─► Phase 7 (ops)            [also needs: owner approval to create preview D1 OPS_DB + Cloudflare Access]
Phase 2 ─► Phase 5 (notifications)  [also needs: preview mail capture; owner decision on MAIL_SEND_ENABLED + Resend domain]
Phase 3 (design) runs alongside 2/4/5/6/7 but owns site/* shared files; pricing UI waits on Phase 6 offer contract
Phases 2–7 ─► Phase 8 (integration & regression, Node 22/24, browser) ─► Phase 9 (owner-approved preview deploy of exact SHA)
Shared-file owners (proposal): worker/src/index.js → coordinator; docs.js → SC Agreements; accounts.js/oauth.js → SC Gatekeeper;
billing/*, paypal-rest.js → billing engineer; ops/* → SC Admin; site/* → SC Designer; email-* → SC Messenger.
```

## 8. Phase plan (Phases 1–9, leads from spec Part X)

| Phase | Lead | Scope at this baseline (from gaps) | Exit evidence |
|---|---|---|---|
| 1 Backend & security foundation | SC Gatekeeper + backend specialist | G10, G11, G3 design, migration and rollback procedure, API error consistency | Security review doc; tests |
| 2 Auth & account recovery | SC Gatekeeper | Enforce auth for creation with legacy claim path; recovery and enumeration review; G13 | Auth browser tests; migration tests |
| 3 Design system & redesign | SC Designer | G12; brand tokens kept; EN/FR; themes; accessibility | Contact sheets; accessibility checks |
| 4 Agreement lifecycle | SC Agreements | G9 deletion, drafts labelling, G8 PDF 503 investigation, authenticated creation | Lifecycle tests; PDF repro log |
| 5 Notifications | SC Messenger | G7 capture sink, welcome via adapter, retire Brevo path, G16 dates | Mail-capture evidence |
| 6 Billing & pricing migration | Billing engineer, reviewed by SC Inspector | G1, G2, G4, G5: wire `billing/offers.js` contract to sandbox PayPal monthly/yearly plans; period-aware entitlements; disable new Lifetime; all copy | 20 sandbox tests (7.5) |
| 7 Operations Console | SC Admin | G6: D1 + Access (owner approval), integration, redesign, denial tests | API + browser denial tests |
| 8 Integration & regression | SC Inspector + coordinator | Full suites Node 22/24, browser, journeys, isolation | Test report |
| 9 Preview deploy & owner acceptance | Coordinator (owner approval per SHA) | Spec Phase 9 checklist | Owner review |

Owner inputs needed before the dependent phases: PayPal sandbox app and plan IDs (Phase 6); approval to create preview D1 + Access (Phase 7); mail policy, i.e. capture-only or approved test recipient (Phase 5); retention and deletion policy (Phase 4); rotation of keys pasted in chat (any time).
