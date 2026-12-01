# SignedChange V2 — Phase A read-only audit

Prepared 1 December 2026, 02:30 WAT (Africa/Lagos, UTC+1). Owner request t298u. Standard followed: `/workspace/signedchange-standards/agent-engineering-verification-standard.md` (t297u).

**Nothing was changed.** No code edits, commits, pushes, merges, deploys, secret or variable changes, emails or real Google logins. The Cloudflare connector was used with GET requests only. The production Worker's settings, secrets and data were not read. No signedchange.com API was called. No status in this report is ACCEPTED; only the owner can give that.

---

## 1. Actual deployed version: `b1259558` (proven)

**Verdict: the preview `signedchange-v2-preview` serves commit `b1259558da0494ab717f5a220ff18bb31198de3f` (branch `Gabii2178-patch-1`), plus the box-only preview wrapper `preview-entry.js`.** The Nov 21 `ede2b68` report was correct when it was written and is now out of date. The Dec 1 `b125955` report is the current one.

| Evidence | Result |
|---|---|
| Active deployment (Cloudflare API, read live 1 Dec) | `bf7536b1-fdf1-4a4e-97f8-5b23d2394063`, created 01:42:09 WAT 1 Dec, 100% → version `e2bfb344-6e9e-4f17-949a-a7fc474b3f28` (number 14), message "preview b125955 auth completion (t296)", author termschange@gmail.com |
| Script etag | `a7643c0824f1513bde1b861d3e96ae0a57942f5b56785dbd331c89cfa451ee5a` (matches the t296 record) |
| Live script content vs the local build | The `worker.js` part of the live script is 1,072,676 bytes, SHA-256 `015bf4f2dbe5b0fbc9f6d19f3318fea9242224942a00f8fd2771df033109627d`. That is **byte-identical** to the bundle in `/workspace/sc-v2-cfpreview-b125955` (same length, same hash). |
| Independent rebuild from a fresh clone | A fresh clone of `b1259558` at `/workspace/phaseA-b125955`, plus `preview-entry.js`, bundled with esbuild, matches the live bundle exactly once the build-path comments are stripped (normalised SHA-256 `22c48c7f…0859c` for both; 0 differing lines). |
| Live static assets | 58 of 58 JS, HTML and CSS files fetched from the preview match `public/` in the b125955 build by SHA-256. `site-src/` in the build is identical to `site/` at `b1259558`. |
| Distinctive behaviour | `GET /account/oauth/providers` → `{"google":"ready","apple":"configuration-pending","microsoft":"configuration-pending"}`. That route and PKCE (`code_verifier`) are in the live script. The ede2b68 deploy script (`sc-v2-cfpreview-ede2b68/secret/deploy-put.js`) has no `oauth/providers`. |

**How the two reports fit together (deployment history, times in WAT):**

| Version | Deployment | When | Code | Config |
|---|---|---|---|---|
| 61d0f27f (#10) | 4c2b3874 | 21 Nov 04:42:57 | ede2b68, Milestone A (script etag 16c745ae…) | no ENVIRONMENT, no Google or Resend |
| 93e80f1e (#11) | 5ffe9400 | 1 Dec 01:37:48 | ede2b68 re-uploaded "config only" (script etag 8caafaa4…) | + ENVIRONMENT, + GOOGLE_CLIENT_ID |
| 15d31c7d (#12) | 907e16bf | 1 Dec 01:37:59 | same script (8caafaa4…) | + GOOGLE_CLIENT_SECRET (a secret-triggered version) |
| f11f4308 (#13) | dded936a | 1 Dec 01:38:00 | same script (8caafaa4…) | + RESEND_API_KEY (a secret-triggered version) |
| **e2bfb344 (#14)** | **bf7536b1** | **1 Dec 01:42:09** | **b1259558** (etag a7643c08…) | all of the above kept |

Note: version 15d31c7d is not in the earlier record, which named only 93e80f1e and f11f4308. The ede2b68 re-upload in #11 has a different script etag from #10, so this audit cannot prove it was byte-identical to the Nov 21 bundle. It is superseded, so it does not matter for the current state.

## 2. Preview isolation: isolated for the API and storage, with one gap in the frontend's payment code

**Storage and bindings: ISOLATED (verified live).**

| Binding | Preview | Production (identification only) |
|---|---|---|
| KV `PAYMENTS` | `a96987e4a2a74374bcd656275c16514b` ("signedchange-v2-preview-kv") | `5c355c98162342beba5b66c3f7c6b438` ("signedchange-unlock") |
| DO `GIFT_LOCK` | `b326cdc93f244d0684761dcc2e05c909` (signedchange-v2-preview_GiftLock) | `4b85e9b1b0f84b54bc39cfad5f1e5e51` (signedchange-unlock_GiftLock) |
| Routes / custom domains | none; served only on `signedchange-v2-preview.signedchange.workers.dev` (workers.dev on, preview URLs off) | the signedchange.com zone has **no Worker routes** |

Preview variables: CURRENCY=USD, ENVIRONMENT=preview, GOOGLE_CLIENT_ID (set, 70 characters; value not shown), PAYPAL_API and PAYPAL_VERIFY_URL=`http://127.0.0.1:9/` (dead stubs), PRICE=49.00, RECEIVER_EMAIL=preview@invalid.example, SITE_ORIGIN=`https://signedchange-v2-preview.signedchange.workers.dev`, SUB_PLAN_ID=PREVIEW-NOT-A-PLAN, SUB_PRICE=9.00. Secrets (**names only**): GOOGLE_CLIENT_SECRET, RESEND_API_KEY, TOKEN_SECRET. Not set: MAIL_FROM (the code falls back to support@signedchange.com), OAUTH_ALLOWED_ORIGINS, OAUTH_FIXTURE*, MAIL_TRANSPORT, IDENTITY_MOCK, BREVO_API_KEY, Apple and Microsoft keys.

**Browser network audit:** headless Chrome loaded 8 pages × desktop (1440×900) and mobile (390×844) × EN and FR, for 32 page loads. Raw data is in `browser-network-audit.json`.

- **Every SignedChange API call went to the preview origin.** The calls observed were `GET /account/oauth/providers`, `/fx/rates` and `/fx/suggest`, all returning 200. **There were zero requests to signedchange.com, signedchange-app.surge.sh or signedchange-unlock.**
- **The only off-origin requests were to PayPal production, on `app.html` (including #account and #create) in all 12 combinations.** The page loads the live PayPal JS SDK twice, using the production client ID hardcoded in `site/app.js`, loads paypalobjects.com logos, and sends POSTs to PayPal's logger. The PayPal button iframes are **blocked** by the preview wrapper's response header `frame-src 'none'` (console: "Framing 'https://www.paypal.com/' violates … frame-src 'none'"), so no checkout can open. The "Buy" section is still visible.
- Static grep of the deployed frontend: the API constants in `app.js`, `sign.js`, `verify.js` and `trust.js` are rewritten to `location.origin` by the box-only `build-public.mjs`. Still left in the deployed `app.js`: `SITE='https://signedchange-app.surge.sh'`, which is the return URL of the legacy PayPal hosted form, and the live PayPal subscription plan ID and client ID. The hosted form posts to `paypal.com/cgi-bin/webscr` and is blocked by the wrapper's `form-action 'self'`. 37 HTML files carry `https://signedchange.com` only in canonical and JSON-LD metadata, not in links or requests.
- Payment routes return `404 "Payments are disabled in this preview."` (`/ipn`, `/paypal-webhook`, `/account/paypal-order`, `/account/paypal-sub`). `/ops/*` returns 404 (not routed).

**Verdict:** API, storage and data are isolated from production. The frontend still contains production PayPal wiring. On the preview it is neutralised only by headers from the box-only wrapper (`preview-entry.js`, which is not in the repository). The Monthly plan creates the subscription **in the browser** with the live plan ID (`actions.subscription.create`). Without the `frame-src 'none'` header, a visitor to the preview could start a real $9/month subscription that the preview could never unlock. This is the top risk.

## 3. Requirements vs current product

Status words follow the standard. "Visibly verified" means I saw it in the preview browser today. Abbreviations: P14 = preview deployment bf7536b1 / version e2bfb344; SHA = b1259558 unless stated.

| ID | Requirement | Status | Files / functions | Test evidence (run today) | Browser evidence (today) | Limitations |
|---|---|---|---|---|---|---|
| A-1 | Email/password registration, PBKDF2 | DEPLOYED (local TESTED) | `worker/src/accounts.js` `register` | accounts.mjs 26/26 | Account form visible EN/FR; not submitted | Submitting on the preview may now send a real Resend email (not tried) |
| A-2 | Email verification link | DEPLOYED (local TESTED) | `accounts.js` (link `app.html#verify=`) | accounts.mjs 26/26 | not exercised | Real delivery NOT VERIFIED; Resend domain status unknown |
| A-3 | Login, generic errors | DEPLOYED (local TESTED) | `accounts.js` `login` | accounts.mjs | form visible | Unverified accounts cannot log in until mail works |
| A-4 | Forgot/reset; reset revokes sessions | DEPLOYED (local TESTED) | `accounts.js` `forgot`/`reset` | accounts.mjs | link visible | Real delivery NOT VERIFIED |
| A-5 | Sessions, renewal, logout, device list | DEPLOYED (local TESTED) | `accounts.js` sessions | accounts.mjs | "Sessions on this account" heading visible | — |
| A-6 | Claim existing bearer key | DEPLOYED (local TESTED) | `accounts.js` `claim` | accounts.mjs, access.mjs 14/14 | "Claim an existing key" visible | — |
| O-1 | Google OAuth (code + PKCE, JWKS, iss/aud/exp/nonce, single-use state) | DEPLOYED; configuration present; live login NOT VERIFIED | `worker/src/oauth.js`, `oauth-claims.mjs`, `index.js` route regex | oauth.mjs 48/48 (local token server only) | `/account/oauth/providers` google=ready; Google button enabled | Real Google login not performed (needs owner approval). `/start` not called today (it writes state to KV). Redirect URI registration in Google Cloud not verifiable from here |
| O-2 | Apple OAuth | DEPLOYED; BLOCKED (configuration) | `oauth.js` | oauth.mjs (generated key) | button shows "configuration pending" | Needs APPLE_* keys |
| O-3 | Microsoft OAuth | DEPLOYED; BLOCKED (configuration) | `oauth.js` | oauth.mjs | "configuration pending" | Needs MICROSOFT_* keys |
| O-4 | Fixture/fake-mail isolation | DEPLOYED, TESTED | `oauth.js` `fixtureOn` (refuses ENVIRONMENT=preview); `accounts.js` fake mail | oauth.mjs, accounts.mjs | ENVIRONMENT=preview set; no OAUTH_FIXTURE or MAIL_TRANSPORT bindings | — |
| D-1 | Document create/draft/send/sign/decline/cancel | DEPLOYED (local TESTED) | `worker/src/docs.js` | lifecycle 23/23, lifecycle-draft 31/31, sign-race 20/20, reliability 33/33, three-fixes 16/16, confirming 6/6 | wizard/catalogue visible EN/FR | No document was created on the preview today (read-only) |
| D-2 | Access control, 14-day links | DEPLOYED (local TESTED) | `docs.js` | access 14/14 | — | — |
| D-3 | Field comparison | DEPLOYED (local TESTED) | `worker/src/compare.js` | phase4 14/14 | — | Rendered side-by-side compare NOT STARTED |
| D-4 | Content-addressed photos | DEPLOYED (local TESTED) | `docs.js` | phase5 12/12 | — | — |
| D-5 | Public verify page | DEPLOYED | `site/verify.html`, `verify.js`, `docs.js verifyDoc` | m5-audit 13/13 | verify page loads, same-origin only | — |
| D-6 | Duplicate a signed document | **IN PROGRESS, regression suspected** | `site/app.js` history/duplicate | m4-browser **153/154 twice**: "copying a signed document opens a new form…" FAILS (signed card not found in history) | — | Root cause not investigated (read-only) |
| D-7 | Owner PDF 503 on the preview | NOT STARTED (root cause) | `docs.js pdfResponse` → `lifeHttp`/gate codes `visibility`/`kv`/`coord` → 503 | — | not reproduced (would need a write) | Hypothesis only: a KV visibility lag right after send ('visibility' → 503). Not proven |
| I-1 | English/French interface | DEPLOYED, TESTED | `site/i18n/*` | i18n-coverage en 435 / fr 435 / 0 missing; fr-coverage 38 pages 0 uncovered; fr-render PASS | FR screenshots for all 8 pages | — |
| T-1 | Display exchange rates, optional identity | DEPLOYED (local TESTED) | `fx.js`, `identity.js` | trust 55/55, trust-browser 12/12 | `/fx/*` 200 | Identity provider: none (IDENTITY_MOCK off). "Start optional check" button still visible |
| E-1 | Real email delivery (verify/reset) | IMPLEMENTED; configuration present (RESEND_API_KEY); NOT VERIFIED | `accounts.js` mail adapter (Resend → Brevo) | none real | — | Sending domain status unknown; MAIL_FROM unset (support@signedchange.com) |
| E-2 | Invitation email ("Email the link") | **IMPLEMENTED, NOT INTEGRATED** | `worker/src/mail.js deliverInvitation` supports only `MAIL_TRANSPORT=fake` | — | button visible in `app.html` | Disconnected: UI visible, but the backend has no real transport even though Resend exists |
| AD-1 | Admin dashboard | IMPLEMENTED (isolated), NOT INTEGRATED | `worker/src/ops/*`, `worker/ops-ui/*`; not imported by `index.js`; `/ops/` → 404 | billing-ops not run (payment boundary) | — | Disconnected backend and UI |
| PR-1 | Pricing: $5 with $9 crossed out, $49/yr with $60 crossed out, no Lifetime | NOT STARTED on live pages | design only: `docs/design-system/16-proposed-pricing.md`, `docs/design-system/preview/pricing-*.html` | — | `pricing.html` shows **$9/month and $49 one-time Lifetime** ("Checkout still charges these amounts") | Changing it touches checkout, which needs owner approval |
| PAY-1 | Payment checkout | DEFERRED | `paypal-rest.js`, `site/app.js` | payment suites intentionally not run | Buy buttons rendered; PayPal frames blocked by CSP | See risk R1 |
| R-1 | Traceability register | IN PROGRESS | `docs/v2-traceability-register.md` | — | — | Self-reported by the implementing agent; this report is the independent check |

## 4. Disconnected, missing and incorrectly exposed

**Disconnected**
1. Invitation email: the "Email the link" UI calls `/doc/invite`, but `mail.js` refuses unless the transport is fake, so it returns `not-configured`, even though Resend is now configured.
2. Admin/ops console: the code and UI exist (`worker/src/ops`, `worker/ops-ui`) but are not routed (`/ops/` 404).
3. Optional identity check: the UI is visible, but no provider exists (`identity.js` needs IDENTITY_MOCK=test-only).
4. Billing package (`worker/src/billing/*`): not imported by the running worker.

**Missing**
5. New pricing presentation ($5/$9 crossed out, $49/yr/$60 crossed out).
6. PDF 503 root-cause fix.
7. Real Google login test, real email test, and the Resend domain verification check.
8. Apple and Microsoft credentials.
9. Rendered side-by-side compare, immutable stored PDF archive, bearer-key expiry/revocation (from the earlier completeness audit).
10. The preview wrapper (`preview-entry.js`) and the build rewrite (`build-public.mjs`) are **not in the repository**. Isolation depends on files that only exist on the box.

**Incorrectly exposed**
11. Production PayPal SDK, client ID and live subscription plan load on the preview (frames blocked only by the wrapper header).
12. The pricing page and Buy section still advertise $9/month and $49 Lifetime, which conflicts with the $5 / $49-year requirement and "no Lifetime".
13. `app.js` keeps `SITE=https://signedchange-app.surge.sh`, and `worker/src/email.js` defaults to the surge.sh site and termschange@gmail.com support (welcome mail is Brevo-only and dormant).
14. The "Email the link" and "Start optional check" buttons are visible but cannot work.
15. Minor UI issue: on app pages the header button "Create a change record" text is clipped at the top (seen in the desktop screenshots).

## 5. Automated tests (run today on a fresh clone of b1259558, `/workspace/phaseA-b125955`)

Build: `cd worker && npm ci && npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js` (dist/ and node_modules/ are gitignored; `git status` stayed clean). Logs: `/workspace/signedchange-reports/phase-a/test-logs/`.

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
| `node site/test/m4-browser.mjs` | **FAIL 153/154** (run 1); **152/154** (run 2). Both runs fail "copying a signed document…". Run 2 also failed "no non-payment external host" because of a box Chrome extension (`chrome-extension://acfp…`), which is an environment artifact |

The four browser suites first crashed because of a hardcoded artifact path, `/opt/cursor/artifacts` (EACCES). I created that directory on the box (not in the repo) and re-ran them. Prior records showed m4-browser at 154/154, so the copy-signed failure is new or flaky. It reproduced 2 of 2 times.

**Skipped on purpose:** `live.mjs` contacts the production Worker URL. `run.mjs`, `v2.mjs`, `v3.mjs`, `email.mjs`, `life.mjs`, `gift.mjs`, `smartsub.mjs` and `billing-*.mjs` are payment and billing suites, skipped under the standing payment boundary. There is no `npm test` script (package.json says "no test specified") and there is no CI.

## 6. Deployment identifiers

- Worker `signedchange-v2-preview`, account `4bd3da3afba8cc4cea86b00700c325c2`, created 10 Nov 2026 10:36 WAT.
- Active: deployment `bf7536b1-fdf1-4a4e-97f8-5b23d2394063` / version `e2bfb344-6e9e-4f17-949a-a7fc474b3f28` / etag `a7643c08…51ee5a`, 1 Dec 01:42:09 WAT, compatibility_date 2024-09-23, assets run_worker_first, DO migration tag v1.
- URL tested: `https://signedchange-v2-preview.signedchange.workers.dev` (response headers `x-signedchange-preview: throwaway`, `x-robots-tag: noindex, nofollow`).
- Branch head `b1259558da0494ab717f5a220ff18bb31198de3f` = origin `Gabii2178-patch-1`; `main` = `3ba3e8602eef1107d3d17c3e1afa4b47a5b77b89` (unchanged); the branch is 17 commits ahead of main; the clone's working tree is clean.
- Production `signedchange-unlock` (identification only, from the account-wide script list): etag `d325e50f…8d220d03`, last modified 4 Nov 2026 05:30 WAT, which is unchanged from earlier records. Its settings, secrets, KV and DO were not read.

## 7. Unresolved risks

- **R1 (high): production PayPal in the preview frontend.** The live client ID and live plan load, and the Monthly subscription is created client-side. The only safeguard is the box-only wrapper header `frame-src 'none'`. If the wrapper or the header is lost in a future deploy, real charges could happen with no entitlement.
- **R2 (high): isolation lives outside Git.** `preview-entry.js`, `build-public.mjs` (API rewrite, analytics stub, noindex) and the deploy script are box-only. The repo's `site/*.js` points at `https://signedchange-unlock.signedchange.workers.dev` by default. A deploy built straight from the repo would point preview pages at the production API.
- **R3 (medium): real email may now go out from the preview.** RESEND_API_KEY is set, so registration and forgot-password on the public preview URL would call Resend. Whether the domain is verified is unknown. No email has been sent yet.
- **R4 (medium): credentials pasted in chat.** The Google client secret and the Resend key were pasted in chat (t294u) and remain in the chat history and search index on the box. Rotating them is recommended after testing (owner decision). No copy exists in `/workspace` files (grep checked).
- **R5 (low): leftover deploy artifacts.** `/workspace/sc-v2-cfpreview-*/secret/` holds Cloudflare asset-upload session JWTs (short-lived) and deploy scripts. No API keys were found in them, but they should be cleaned up.
- **R6:** m4-browser regression (duplicate a signed document).
- **R7:** PDF 503 root cause unknown.
- **R8:** The traceability register is self-reported, and there is no CI to enforce the tests.
- **Unavailable evidence:** the prior audit file `/cursor/stores/user/grok-bot/agents/55e0a72d…/assets/01M7Y1ARKXPEA6228DR3JM1CXC.md` does not exist on this box. Its findings were taken from the 30 Nov full status report, which summarises it. Resend domain status, Google Cloud redirect registration and real provider behaviour were not verified.

## 8. Recommended Phase B scope (proposal only; nothing started)

1. **Move isolation into the repository** (architecture first): an environment-driven API origin (same-origin by default), a committed preview entry or wrangler `[env.preview]`, and a test that fails if built preview assets reference signedchange-unlock, surge.sh or a live PayPal ID.
2. **Neutralise payment UI on the preview in code**: hide Buy and skip loading the PayPal SDK when `ENVIRONMENT=preview`, enforced by a test. This needs the owner's approval because it touches checkout UI.
3. Fix or explain the m4-browser "duplicate signed document" failure, and fix the hardcoded `/opt/cursor/artifacts` path.
4. PDF 503: reproduce on the preview with a test account (needs approval for preview writes), then root-cause and fix.
5. Wire invitation mail to the existing Resend adapter, or hide "Email the link" until it is wired.
6. With owner approval: one real Google login and one real verification email on the preview, after the owner confirms the Resend domain shows Verified.
7. Pricing presentation ($5/$9 crossed out, $49/yr/$60 crossed out, no Lifetime), display only, with checkout unchanged until approved.
8. Admin dashboard integration plan (read-only, preview only).
9. Add `npm test` and a CI workflow running the non-payment suites.

## 9. Screenshots (all in this folder)

`shot-{home,pricing,app,account,wizard,verify,sign,features}-{desktop,mobile}-{en,fr}.png` (32 files, real captures from the live preview today).

