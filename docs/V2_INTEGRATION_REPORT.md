# SignedChange V2 — Integration report (owner brief t318u)

Prepared by SC Coordinator's integration executor, 1 December 2026, ~04:45 WAT (Africa/Lagos, UTC+1).
Working tree: `/workspace/sc-integration` (fresh clone). **Nothing committed, pushed or deployed. Nothing is ACCEPTED.**
Statuses use the verification standard: NOT STARTED / IN PROGRESS / IMPLEMENTED / INTEGRATED / TESTED / DEPLOYED / ACCEPTED / BLOCKED / DEFERRED.
"TESTED" here always means **local** (Miniflare + headless Chrome on the box) unless it says "preview".

## 0. BUILT vs NOT BUILT

**BUILT in this integrated tree (local, TESTED, not deployed)**

- All six specialists' work integrated in one tree (Scout, Gatekeeper, Messenger, Agreements, Designer, Admin) plus the Gatekeeper/Admin follow-up diffs.
- R3 conflicts resolved (accounts.js, app.html, docs.js, m4-browser.mjs, index.js, preview-entry.js, app.js).
- R4 tightened preview runtime guard (refuses production origins, real PayPal config, real-shaped plan IDs, test switches, missing KV) + 23 new runtime tests.
- R6 French transactional templates (12), lifecycle event map wired, owner "signed"/"declined" notices, language passed from UI.
- R7 `/ops` routed into the Worker and preview entry (gate closed everywhere until D1 + Access exist); support-safe agreement-metadata view; "payments disabled in this preview" billing view.
- R8/R9 D-6 duplicate-document failure fixed in the product: hybrid rate limit (IP ceiling + per-account limit + auth-failure limit), `Retry-After`, bounded client retry. Proven against the real app with a control run.
- R10 legacy in-person records without fingerprints labelled "legacy — cannot be cryptographically verified" (API, verify page, PDF); no record rewritten.
- R12 rendered side-by-side comparison of two stored versions (read-only, EN/FR, mobile-safe).
- R14 "no password" contradiction fixed on features.html (EN+FR); sitemap/robots moved from surge.sh to signedchange.com; stale suites fixed (v2, v3, gift, phase-d-ui); FR key count reconciled (449/449).
- R14/R15 consolidated `npm test` (`scripts/test-all.mjs`), CI job `local-suites`, wrangler pinned 4.169.1.

**NOT BUILT (with reason)**

- Preview deployment — not approved (brief: "Preview deployment: NO, not yet").
- D1 database / Access application for /ops — not approved; design + cost in `docs/V2_OPS_D1_ACCESS_DESIGN.md`.
- Immutable PDF archive — architecture only (`docs/V2_PDF_ARCHIVE_AND_RETENTION_PROPOSAL.md`); needs a paid/persistent resource decision.
- Photo-retention fix — policy only (same file); R11 forbids changing retention before the policy is approved.
- Bearer-key expiry/revocation (BK-EXP-1) — not in t318u's implementation list; still open.
- Owner approval UI for `POST /doc/accept` — investigated and reported only (R14).
- Privacy-policy wording (still says no email/password is collected; names Surge) — legal text, owner decision.
- Real email, real Google login, credential rotation, GOOGLE_CLIENT_ID secret entry — owner actions, not done.
- PDF 503 root cause — not reproduced in the approved preview write test (7/7 HTTP 200).

## 1. Branch and verified base (Acceptance 1)

- Branch `Gabii2178-patch-1`; tip `5c7b8755b01f66ddc253cfc9d2bc194757e27b0b`.
- `git show --stat 5c7b875` → only `docs/V2_CONSOLIDATED_COORDINATOR_REPORT.md` (+395). `git diff --stat 2a911e1 HEAD` → the same single file. Verified.
- The five PayPal guard files from `2a911e1` are present. Four of them are byte-identical to HEAD; `worker/src/preview-entry.js` was **extended** (additive: +23/−3, the three removed lines are the API list and the `configProblem` signature, replaced by stricter versions) under R4 "tighten the runtime guard". All 37 original guard/env tests still pass.
- The four PayPal guard strings in `site/app.html` are each present exactly once.
- The consolidated report was not edited.

## 2. Integrated file list (Acceptance 2)
`git status --short --untracked-files=all` = **117 paths: 69 modified tracked files + 48 new (untracked) files**; `git diff --stat HEAD` (tracked only):69  files changed, 2793 insertions(+), 461 deletions(-).
Full list: `/workspace/signedchange-reports/integration/git-status-final.txt` and `git-diff-stat-final.txt`.

| Source | Files |
|---|---|
| SC Scout | `.github/workflows/preview-guard.yml`, `preview/{check-preview-env.mjs, verify-live-preview.mjs, wrangler.preview.jsonc}`, `preview/test/preview-env.test.mjs`, `docs/V2_PREVIEW_DEPLOY_RUNBOOK.md`, ledger/gap-register appendices |
| SC Gatekeeper | `worker/src/accounts.js` (token supersession index), `worker/test/accounts.mjs`, `site/app.html` (Apple/MS buttons removed), `site/app.js` (Google-only diff), `docs/V2_PHASE_B_AUTHENTICATION_REPORT.md`, accounts → shared mail adapter diff |
| SC Messenger | `worker/src/{email-adapter.js, email-events.js, email-templates.js, mail.js}`, `docs.js inviteDoc`, `worker/test/email-phase-c.mjs`, Phase C docs |
| SC Designer | 38 HTML pages (nav/search/responsive), `site/sc.css`, `site/controls.js`, `site/i18n/fr.js`, `site/trust.js`, `site/verify.html`, `site/test/{phase-d-harness,phase-d-shots,phase-d-ui}.mjs`, m4 assertions, Phase D docs |
| SC Agreements | `docs.js` (sign-race repair, in-person fingerprints, 503 attribution logs), m4 harness fixes, `worker/test/phase-e.mjs`, Phase E report |
| SC Admin | `worker/ops-ui/*`, `worker/src/ops/{audit,auth,handler,redact,roles,schema,staff,queries,ui-assets}.js`, ops tests, `worker/test/billing-ops.mjs`, Phase F docs + PDF |
| Integration (this pass) | `worker/src/index.js` (hybrid limiter, /ops route), `worker/src/preview-entry.js` (guard), `worker/src/docs.js` (legacy label, owner notices, side-by-side), `worker/src/compare.js`, `worker/src/ops/{agreement-meta.js, roles.js, handler.js}`, `worker/src/email-templates.js` (FR), `site/{app.js, app.html, verify.js, features.html, sc.css, sitemap.xml, robots.txt}`, `site/i18n/{fr.js, exact-fr.js}`, tests `worker/test/{rate-limit, email-r6, compare-render}.mjs`, `preview/test/preview-runtime.test.mjs`, fixes to `v2.mjs`, `v3.mjs`, `gift.mjs`, `phase-d-ui.mjs`, `v2-acceptance.mjs`, `m4-browser.mjs`, fixture `worker/test/att.jpg`, `scripts/test-all.mjs`, root `package.json`, `worker/package.json` (+lock: wrangler 4.169.1), `.gitignore`, docs |

Patch order: scout → gatekeeper → messenger → agreements → designer → admin, each `git apply --3way`, all clean, then unstaged (`git restore --staged .`). Checkpoint diff kept at `/workspace/sc-integration-work/checkpoint-1-applied.diff`.

## 3. Conflict resolution (Acceptance 3)
| File | Resolution |
|---|---|
| `worker/src/accounts.js` | Kept Gatekeeper's supersession index (`prefix+'ix:'+acct`, older token invalidated). `deliver()` now uses Messenger's shared adapter. **Deliberate change:** the Brevo fallback is gone; real mail needs `RESEND_API_KEY` **and** `MAIL_SEND_ENABLED="true"`. On the preview (which has `RESEND_API_KEY`) this means no real mail until the flag is set — safer than HEAD, which would have sent. Production precondition: before this code ever reaches `signedchange-unlock`, set the flag and confirm Resend (production deploy is out of scope). accounts 35/35. |
| `site/app.html` | Designer nav + search kept; Apple/Microsoft buttons removed from the markup (CSS hide rule kept as defence in depth); `#akey` placeholder now translated; PayPal guard strings unchanged. |
| `worker/src/docs.js` | Agreements' race/fingerprint/503 logging + Messenger's `inviteDoc` merged (different functions). Added: legacy label, owner notices (only to a verified owner email, never blocking the signer's result), side-by-side rows. |
| `site/test/m4-browser.mjs` | Designer assertions + Agreements harness fixes combined; added `SC_M4_SHARED_IP=1` to run the original shared-IP harness against the real app (D-6 proof) and two Retry-After mock checks. |
| `worker/src/index.js` | `/ops` routed after OPTIONS (returns null when the gate is closed, so /ops looks like any unknown route); hybrid limiter replaces the single per-IP doc bucket. |
| `worker/src/preview-entry.js` | `/ops` added to the API list; stricter `configProblem`. |
| `site/app.js` | Gatekeeper Google-only map (pending text only when Google is not ready; start URL only `accounts.google.com`), bounded retry, `scT('tpl.custom')`, `lang` sent on auth and compare requests, side-by-side renderer (textContent only). |
| FR key count | HEAD 435; Designer tree was actually 442 (their "441" was a miscount); +`account.keyPh` +`verify.legacy` = 444; +5 compare keys = 449. EN 449 / FR 449 / missing 0. |

## 4. Build commands and output (Acceptance 4)
| Command (run 1 Dec 2026, WAT) | Output |
|---|---|
| `cd worker && ./node_modules/.bin/esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js` (also run by `npm test`) | built; sha256 `5cddb8d8f7f5…` |
| `node preview/build-preview.mjs` (04:38) | `preview build OK: 87 files -> dist/preview/public; guard sc-preview-guard/1; 0 forbidden references`; worker sha256 `609b56e3c7da…` |
| `node preview/check-preview-env.mjs` | `preview env check OK (static)` |
| `node preview/check-preview-env.mjs --predeploy` | **exit 1 (expected)**: `[dirty-tree]` and `[untracked-input]` — the tree is uncommitted, so no deploy could match a commit |
| `cd worker && npx wrangler deploy --config ../preview/wrangler.preview.jsonc --dry-run --outdir /tmp/sc-preview-dryrun` (wrangler 4.169.1) | exit 0; 93 asset files; bindings: GIFT_LOCK (DO), PAYMENTS `a96987e4a2a74374bcd656275c16514b`, ASSETS, ENVIRONMENT "preview", SITE_ORIGIN preview host, RECEIVER_EMAIL `preview@invalid.example`, PAYPAL_API/PAYPAL_VERIFY_URL `http://127.0.0.1:9/`, SUB_PLAN_ID `PREVIEW-NOT-A-PLAN`; `--dry-run: exiting now` (nothing uploaded) |

## 5. Tests — exact command and results on ONE tree (Acceptance 5)
Command: `cd /workspace/sc-integration && SC_ARTIFACT_DIR=/workspace/sc-integration-work/artifacts node scripts/test-all.mjs --json …/r15-full.json` (same as `npm test`), finished 04:37:54 WAT. Node v24.22.1, Miniflare 3, Chrome on the box. Suites run one at a time. A suite passes only with exit 0, no FAIL/not-ok line and at least one counted check. `worker/test/live.mjs` (calls the production Worker) is excluded on purpose.

| Group | Suite | Result | Pass | Fail | Time |
|---|---|---|---|---|---|
| worker | run | PASS | 18 | 0 | 1 s |
| worker | accounts | PASS | 35 | 0 | 2 s |
| worker | oauth | PASS | 48 | 0 | 3 s |
| worker | access | PASS | 14 | 0 | 1 s |
| worker | lifecycle | PASS | 23 | 0 | 2 s |
| worker | lifecycle-draft | PASS | 31 | 0 | 1 s |
| worker | reliability | PASS | 33 | 0 | 2 s |
| worker | confirming | PASS | 6 | 0 | 1 s |
| worker | phase4 | PASS | 14 | 0 | 2 s |
| worker | phase5 | PASS | 12 | 0 | 2 s |
| worker | trust | PASS | 55 | 0 | 3 s |
| worker | three-fixes | PASS | 16 | 0 | 1 s |
| worker | m5-audit | PASS | 13 | 0 | 1 s |
| worker | phase-e | PASS | 51 | 0 | 4 s |
| worker | email | PASS | 12 | 0 | 1 s |
| worker | email-phase-c | PASS | 32 | 0 | 1 s |
| worker | email-r6 | PASS | 21 | 0 | 1 s |
| worker | rate-limit | PASS | 13 | 0 | 2 s |
| worker | compare-render | PASS | 14 | 0 | 1 s |
| worker | v2 | PASS | 37 | 0 | 1 s |
| worker | v3 | PASS | 46 | 0 | 1 s |
| worker | gift | PASS | 6 | 0 | 1 s |
| worker | sign-race | PASS | 20 | 0 | 1 s |
| payment-local | life | PASS | 21 | 0 | 1 s |
| payment-local | smartsub | PASS | 21 | 0 | 1 s |
| payment-local | billing-d1 | PASS | 30 | 0 | 5 s |
| payment-local | billing-phase2 | PASS | 48 | 0 | 0 s |
| payment-local | billing-phase5 | PASS | 24 | 0 | 1 s |
| payment-local | billing-ops | FAIL | 21 | 1 | 23 s |
| ops | ops-access | PASS | 122 | 0 | 3 s |
| ops | ops-integration | PASS | 16 | 0 | 2 s |
| preview | preview-guard+env | PASS | 37 | 0 | 3 s |
| preview | preview-runtime | PASS | 23 | 0 | 6 s |
| preview | check-preview-env | PASS | 1 | 0 | 0 s |
| site | i18n-coverage | PASS | 1 | 0 | 0 s |
| site | fr-coverage | PASS | 1 | 0 | 0 s |
| site | fr-render | PASS | 1 | 0 | 17 s |
| browser | rc-hardening | PASS | 17 | 0 | 6 s |
| browser | trust-browser | PASS | 12 | 0 | 8 s |
| browser | v2-acceptance | PASS | 33 | 0 | 20 s |
| browser | phase-d-ui | PASS | 22 | 0 | 51 s |
| browser | m4-browser | PASS | 157 | 0 | 83 s |
| browser | m4-browser-shared-ip (SC_M4_SHARED_IP=1) | PASS | 157 | 0 | 82 s |
| **Total** | **43 suites** | **42/43 PASS** | **1335** | **1** | |


Counting per suite: PASS/FAIL lines; `node --test --test-reporter=tap` totals for preview suites; sign-race's "20/20 simultaneous signs kept one fingerprint" line; exit + expected text for check-preview-env and i18n-coverage.

Earlier evidence (not added to the totals above): D-6 control — the same shared-IP m4 harness against the **old** limiter: 155/157, failures "copying a signed document …" (`listError: "Too many requests, wait a minute."`) and the Retry-After=1 check (real 429 again); rate-limit suite against the old limiter 7/13; preview-runtime suite against the old guard 3/23.

## 6. Remaining failures and limitations (Acceptance 6)

1. `billing-ops` check 22 — Chrome `--screenshot` CLI times out on this box in every headless mode (tested `--headless=new`, with/without virtual time, `--headless`); CDP-driven browser suites pass. Environment limitation; not masked. Expected to run on GitHub's runner — unverified.
2. CI workflow never ran on GitHub (needs a commit).
3. `--predeploy` refuses this uncommitted tree (correct behaviour).
4. Live preview is still unguarded and its static assets call the production API origin (GAP-INT-6).
5. Privacy policy text contradiction (GAP-INT-1); `/doc/accept` has no UI (GAP-INT-2); photo TTL defect (GAP-INT-3); PayPal return URLs on surge.sh in payment code (GAP-INT-5).
6. Legacy-fingerprint cutoff is `2026-12-01T00:00:00Z` (override `SC_LEGACY_FP_CUTOFF`) — owner to confirm the date.
7. FR email templates are machine-consistent but not reviewed by a native speaker.

## 7. Preview configuration and isolation evidence (Acceptance 9)

- Read-only Cloudflare API (this session, ~04:28 WAT) on Worker `signedchange-v2-preview`: PAYMENTS → `a96987e4a2a74374bcd656275c16514b` (preview KV), GIFT_LOCK → DO namespace `b326cdc9…` (not production `4b85e9b1…`), `ENVIRONMENT=preview`, PAYPAL_API/VERIFY → `http://127.0.0.1:9/`, SITE_ORIGIN = preview host; secrets present by name only: GOOGLE_CLIENT_SECRET, RESEND_API_KEY, TOKEN_SECRET; GOOGLE_CLIENT_ID is a **plain-text** var. `/preview-build.json` → 404 (no guard marker; preview unguarded).
- **Approved isolated preview write test (PDF 503, D-7).** Because the bindings above prove the preview Worker uses preview storage, and the calls went straight to `https://signedchange-v2-preview.signedchange.workers.dev` (not through the unguarded assets, which point at production), the test was run once at 04:28–04:29 WAT: one anonymous key account, one remote test agreement "PDF 503 preview test" (id `pRZqM6j5QvRSR4O0BekzdKyH`, contact a fictional `+1 555 0100` phone, so no email could be sent; no invite call), two 64×64 photos. Owner PDF immediately after send and five more, then after 5 s: **7/7 HTTP 200 `application/pdf`, 8,446–8,447 bytes, 127–830 ms** (cf-ray recorded in `pdf503-preview-test.json`). A first attempt without a contact got 400 and left one empty anonymous account (no document). The 503 was **not reproduced**; root cause remains unknown (GAP-A5-6 open). Test data was left in preview KV (non-production).
- Production: nothing read or written (no request to `signedchange-unlock`, production KV, DO, DNS, routes or Surge).

## 8. Production and payment untouched (Acceptance 10)

- `git diff --stat HEAD -- worker/src/paypal-rest.js worker/src/billing worker/src/email.js` → empty.
- `site/pricing.html` diff = one nav link `href="app.html"` → `href="app.html#create"` (Designer); no pricing copy change.
- `site/app.js` diff has no PayPal/checkout/price lines; the four PayPal guard strings in `app.html` are unchanged.
- No deploy, no Cloudflare write except the approved preview test above, no Gemini change, no real email, no real Google login.
- Production bundle behaviour that **does** change if this tree is later deployed to production (needs its own approval): hybrid rate limit on `/doc` and `/account`; `/ops` stays closed (gate needs ENVIRONMENT=preview); real mail needs `MAIL_SEND_ENABLED=true` (Brevo fallback removed).

## 9. secret/ folder audit and cleanup plan (GAP-R5) — no values printed
Found 7 folders `/workspace/sc-v2-cfpreview-{05f33c5,5b87e51,a6a48ea,b125955,b1c47a8,b87cdd0,ede2b68}/secret/` (≈1.0–1.1 MB each):

- `deploy-put.js` — an old Worker upload script embedding a bundle; it reads secrets only via `env.*` at runtime. Pattern scan found **no** literal Resend (`re_…`), Google (`GOCSPX-…`), Brevo, Stripe-style, Cloudflare (`cfat_…`) keys, private keys or long Bearer tokens.
- `completion.jwt` — Cloudflare asset-upload completion JWTs; claims `account_id, aud, exp, iat, iss, manifest_id, nbf`; **all expired** (latest exp 1 Dec 2026 02:41 WAT; others 13–21 Nov).
- `session.json` — asset-upload session (`jwt`, `buckets`); short-lived.
- `b1c47a8/secret/test-links.json` — preview signing links for old test documents (sensitive for those preview docs only).
- Only `/workspace/sc-build-tools/make-deploy.sh` references these paths; the repo-owned pipeline (`preview/`) does not.
Plan (needs owner "yes"): (1) keep until a guarded preview deploy from the repo succeeds; (2) then archive nothing and delete the seven `secret/` folders and `sc-build-tools/make-deploy.sh`'s reference (`rm -rf /workspace/sc-v2-cfpreview-*/secret`); (3) `.gitignore` now ignores `secret/` and `secrets/` so they can never be committed. `/workspace/private/` (contains `newcodes.json`) is outside this audit and was not opened.

## 10. GOOGLE_CLIENT_ID as a preview secret — owner instructions
The value is never typed into chat, reports or prompts. A secret cannot share a name with the existing plain var.

- Option A (dashboard): Workers & Pages → `signedchange-v2-preview` → Settings → Variables and Secrets → `GOOGLE_CLIENT_ID` → Edit → Type **Secret** → enter the value → Deploy.
- Option B (CLI, after deleting the plain var in the dashboard): `cd worker && npx wrangler secret put GOOGLE_CLIENT_ID --name signedchange-v2-preview` and type the value at the hidden prompt.
- Do this **after** rotating the Google client secret (`npx wrangler secret put GOOGLE_CLIENT_SECRET --name signedchange-v2-preview`) and the Resend key (`… RESEND_API_KEY …`). Confirm only by name: the API should list `GOOGLE_CLIENT_ID` as `secret_text`. `preview/wrangler.preview.jsonc` deliberately has no GOOGLE vars, so a config deploy keeps the secrets.

## 11. Ops Console D1 / Access (R7)
Summary of `docs/V2_OPS_D1_ACCESS_DESIGN.md`: D1 `signedchange-v2-preview-ops` (binding `OPS_DB`, schema `OPS_SCHEMA`), Access self-hosted app on the preview host path `/ops`, owner-only allow policy with MFA, vars `OPS_CONSOLE`, `OPS_ALLOWED_HOSTS`, `OPS_ACCESS_TEAM_DOMAIN`, `OPS_ACCESS_AUD`; billing unbound. Access **can** protect workers.dev URLs (Cloudflare workers.dev docs); path scoping on a workers.dev host must be confirmed in the dashboard, else protect the whole preview host. Cost: $0 (D1 free/included; Zero Trust Free up to 50 users). Current account: 0 D1 databases; Access and plan unreadable with this API session (403).

## 12. POST /doc/accept — investigation (report only)
Role: the agreement owner approves a **signer's counter-proposal** (version n created by `/doc/counter` from `sign.js`), with the owner's signature, for the current hash only. It stores `ownerApprovedHash` + `ownerSig`; the signer cannot sign that version until this happens (phase-e B6c → 409, B6d → 200). Tested by phase-e, three-fixes, trust and compare-render. **No caller exists in `site/`**, so in the UI a counter-proposed agreement cannot be approved. Recommendation: keep the route; add an owner "Approve this version" action in a reviewed change. Not changed.

## 13. Commit SHA (Acceptance 11)
No commit was requested or made. When one is approved, record `git rev-parse HEAD` after committing exactly the files in §2 (excluding `.test-artifacts/`, `dist/`).

## 14. Preview deployment plan and rollback (Acceptance 12)
Prerequisites (owner): rotate Google client secret + Resend key; convert GOOGLE_CLIENT_ID to a secret (§10); approve the commit; keep `MAIL_SEND_ENABLED` unset.

1. Commit the integrated tree on `Gabii2178-patch-1` (approval), push, fresh clone, `git rev-parse HEAD`.
2. `cd worker && npm ci && cd .. && npm test` (all must pass except the documented box-only screenshot check, which should pass on CI).
3. `node preview/build-preview.mjs` → `node preview/check-preview-env.mjs --predeploy` (must be clean now).
4. Dry run (as §4) and present bindings + SHA + test counts to the owner.
5. Deploy (approval): `cd worker && npx wrangler deploy --config ../preview/wrangler.preview.jsonc --message "preview <sha7> t318u"`.
6. Read-only deployment record; `node preview/verify-live-preview.mjs --expect <sha> --out …` (marker present, no PayPal SDK, same-origin API, payment routes blocked); browser journeys incl. duplicate-signed, side-by-side, owner PDF.
Rollback (approval): record the current version id first (today: version `e2bfb344-6e9e-4f17-949a-a7fc474b3f28`, deployment `bf7536b1-…`); `cd worker && npx wrangler rollback <previous-version-id> --name signedchange-v2-preview`. Rollback restores the unguarded preview, so if the new version misbehaves the safer step may be to disable the workers.dev route instead.

## 15. Evidence locations
`/workspace/signedchange-reports/integration/`: this report (MD + PDF), `r15-full.txt/json`, `m4-shared-ip-OLD-limiter-control.txt`, `m4-shared-ip-early.txt`, `rate-limit-before-fix.txt`, `checkpoint1.txt`, `preview-build.txt`, `check-predeploy.txt`, `wrangler-dry-run.txt`, `git-status-final.txt`, `git-diff-stat-final.txt`, `pdf503-preview-test.json`, screenshots `v2-r12-side-by-side-{desktop,mobile}.png`.
