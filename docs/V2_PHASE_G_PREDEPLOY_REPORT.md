# SignedChange V2 — Phase G: Inspector findings remediation and pre-deployment gate

Prepared Thursday 3 Dec 2026 (all times Africa/Lagos, WAT = UTC+1). Executor: Grok Bot, for Nchung Gabriel. Task message t323u (saved verbatim in `/workspace/signedchange-standards/phase-g-remediation-t323u.md`).
Verified branch `Gabii2178-patch-1`, verified tip `a2fbf6dea9640a610fe6659ab237db23de308941`.
**Nothing was committed, pushed, branched, staged, deployed or sent. No Cloudflare, KV, DO, DNS, Surge, `main`, secret or payment setting was changed. No real Google login and no real email.** Status words below use only the allowed list. **Nothing is ACCEPTED.**

---------------------------------------------------------------------------------------------------

## 1. BUILT / FIXED in Phase G (all unstaged in `/workspace/sc-phase-g`; patch and commit prompts prepared, not applied)

| # | Item | Status |
|---|---|---|
| 1 | **billing-ops check 22** rewritten (no longer a one-shot Chrome `--screenshot` that hangs on a cold profile). Uses a Chrome DevTools Protocol launcher with a fresh profile and asserts exact PNG size (1280×800 and 390×844), the header text, a non-empty role badge, a populated view, hidden error banner, and no horizontal overflow. Not weakened: 22 → 24 checks. | TESTED |
| 2 | **V1 create 400 vs R8** fixed in code: a request without `v:3` and without `template` now creates the blank "custom" record (V1 contract). A V3 request with no template, a present-but-blank template and an unknown template are still 400. The weakened `v2.mjs`/`v3.mjs` legacy-create tests are restored (no `template` in the legacy request) and extended. | TESTED |
| 3 | **CI portability**: no more hard-coded `/opt/cursor/artifacts` or Chrome paths in 6 suites (`scripts/browser-env.mjs`: `SC_ARTIFACT_DIR`, `CHROME_PATH`, fresh-profile CDP launcher); `v2-acceptance` no longer needs the internet (exchange rates stubbed through the existing `FX_STUB` hook). Workflow now runs Node **22 and 24**, pins `playwright-core@1.65.1`, prints the Chrome version. | TESTED locally; real GitHub Actions **not run (UNVERIFIED)** |
| 4 | **Legacy fingerprint cutoff** (fixed `2026-12-01`, before deploy) replaced by a deploy-time epoch: first use stamps KV `sc:fp-epoch:v1` once; `SC_LEGACY_FP_CUTOFF` still pins it explicitly. Old records are never rewritten; post-epoch records without fingerprints are still integrity failures. | TESTED |
| 5 | **Invitation caps** (mail once enabled): 5 per agreement and 20 per account per day (env overridable `INVITE_PER_DOC_LIMIT`, `INVITE_PER_ACCOUNT_DAY_LIMIT`), DO-backed counters, 429 `invite_limit_document` / `invite_limit_account`, counters released when delivery fails, duplicate recipient does not consume quota. | TESTED |
| 6 | **PDF load from multiple accounts**: per-IP sub-limits added under the existing hybrid limiter: `/doc/pdf` 30/min/IP, `/doc/history` + `/doc/compare` 60/min/IP (429 with Retry-After). Per-account 120/min is unchanged. Limits are per Worker instance (see §6). | TESTED |
| 7 | **Owner approval UI for `POST /doc/accept`, English and French** (`site/app.js`, `site/i18n/fr.js`): the list shows "Waiting for your approval" / "En attente de votre approbation" with a "Review and approve" / "Examiner et approuver" button; the panel sits beside the "what changed" comparison, requires agreeing and a signature (draw or type), sends `{d, hash, sig}` bound to the CURRENT version hash, handles stale (409), 401, 404, 503, 429. New `awaitingApproval` flag on `/account/me` rows. Server rules untouched: only the owner can accept; the invitee cannot sign until the owner accepts. Texts are inserted with `textContent` only. 16 new `approve.*` keys, EN/FR parity 465/465. | TESTED (EN+FR) |
| 8 | **Preview build marker hardened**: marker records `sourceDirty` and a `contentSha256` of the built assets; `--predeploy` now also fails on `dirty-build` and `content-mismatch`. | TESTED |
| 9 | **New preview network test** (`preview-network`): loads the preview build in Chrome in EN and FR across 20 page loads, records every request: 310 requests, 0 off-origin; API constants are same-origin. | TESTED |
| 10 | **Orphan French string** ("This browser's private key is the account. There is no password…") removed from `site/i18n/exact-fr.js` (no page used its English source). | TESTED |
| 11 | **French emails**: the "If the button does not work, copy this link:" fallback sentence appeared in English inside French mail; now French (English mail unchanged). | TESTED |
| 12 | **Proposals written** (not implemented): privacy wording, photo retention, bearer-key expiry/revocation, French email review, surge.sh disposition. See `V2_PHASE_G_PROPOSALS.md`, `V2_PHASE_G_FR_EMAIL_REVIEW.md`. | NOT STARTED (implementation) |

## 2. NOT DONE / OPEN

| # | Item | Status | Why / what unblocks it |
|---|---|---|---|
| 1 | **Real GitHub Actions run** | NOT STARTED | Needs a push (not approved). The workflow steps were run locally under Node 22 in a clean clone of the tree (46/46 suites, 1410 checks); Node 24 separately. **Real GitHub Actions is UNVERIFIED.** |
| 2 | **Clean `--predeploy` on the real tree** | BLOCKED | Needs the owner-approved commit and push. On the working tree it fails with exactly the expected `dirty-tree`, `untracked-input`, `dirty-build`. A **simulated** clean pass (scratch copy, throwaway local commit, locally created origin ref) is shown in §5 and labelled as a simulation. |
| 3 | **PDF 503** | **OPEN** | Root cause **not found** (§4). |
| 4 | **G4 credentials**: `GOOGLE_CLIENT_ID` is currently a **plain-text variable** on the live preview Worker, not a secret | **BLOCKED** (owner) | Owner must convert it to a secret before any deploy (a config deploy would otherwise drop it) and must rotate the previously exposed Google and Resend credentials. Nothing was written. |
| 5 | **GAP-INT-6 on the *live* preview** | OPEN until a guarded deploy | The live preview is an old unguarded build (`/preview-build.json` returns 404; its `app.js` still contains the PayPal SDK loader). The *new* build is clean (§3). Needs deploy approval. |
| 6 | **surge.sh leftovers** (`site/CNAME`, `site/app.js` SITE const, `site/privacy.html` + French copy, `worker/src/email.js:7`) | DEFERRED | Surge/DNS out of scope; SITE const is the PayPal return URL; privacy text is proposal-only; `email.js` is the payment-welcome-mail file. Owner decision. |
| 7 | **Privacy-policy contradiction** | NOT STARTED | Wording proposed (P1); not edited, per the owner's rule. |
| 8 | **Photo retention fix** | NOT STARTED | Proposal only (P2). No TTL shortened, nothing deleted. |
| 9 | **Bearer-key expiry/revocation (GAP-BK-EXP-1)** | OPEN | Backward-compatible proposal written (P3). |
| 10 | **French email wording review** | NOT STARTED | Rendered texts and reviewer notes prepared; needs a French-speaking reviewer. |
| 11 | **D1, Cloudflare Access, immutable PDF archive (R2)** | NOT STARTED | Not created; pending owner approval. |
| 12 | Email expiry date shows as an ISO timestamp in EN and FR mail | NOT STARTED | Found while reviewing French mail; formatting decision (see FR review point 3). |
| 13 | Rate limits are per Worker instance, not global | OPEN | Existing design limit; see §6. |
| 14 | Old secret folders on the box | NOT STARTED | Not deleted; wait for a successful guarded preview deploy and separate approval. |

---------------------------------------------------------------------------------------------------

## G1 — Repository state

* `git ls-remote origin Gabii2178-patch-1` (read-only, re-run on 3 Dec 2026 before 02:45 WAT): `a2fbf6dea9640a610fe6659ab237db23de308941`. **a2fbf6d is the current branch tip.** Fresh clone `/workspace/sc-phase-g` is at that commit, branch `Gabii2178-patch-1`.
* Chain: `5c7b875` (baseline, docs coordinator report) → `e5df2ab` (integration part 1) → `bebdf10` (part 2) → `a2fbf6d` (part 3). `a2fbf6d` parents: `bebdf104e00b363318a3f87d731f8b5b102b7ea4`. The integration report's "baseline 5c7b875" is the parent of part 1; a2fbf6d is that baseline plus the three integration commits.
* `git diff --name-status 5c7b875 a2fbf6d`: **116 paths = 69 modified + 47 added**, 0 deleted (list: `g1-changed-files.txt`).
* **117 vs 116 reconciled:** the integration report counts the working tree before the commit: 69 modified + **48** untracked = 117. The 48th is `docs/V2_PHASE_F_OPERATIONS_CONSOLE_REPORT.pdf` (363,358 bytes, binary), deliberately excluded from the commit prompts (its markdown twin is included). All 116 reported files are present in the commit.
* Unapproved content check on the committed tree: no `.env`, `.dev.vars`, `secret/`, `dist/`, `node_modules`, logs or test outputs. Binary files added in the integration diff: `worker/test/att.jpg` (test fixture). `site/sample-signed-change.pdf` existed in the baseline. Secret-pattern scan of the whole `5c7b875..a2fbf6d` diff (1,208,286 bytes): **0 hits** for Resend keys, `GOCSPX`, `AIza`, `ghp_`, `sk_live`, private-key blocks, Google client IDs, `AKIA` (`evidence/secret-scan.txt`, which also scans the Phase G patch: 0 hits).
* Existing work preserved: Phase G edits are unstaged modifications and new files on top of a2fbf6d; `/workspace/sc-integration` was not touched.

## G2 — billing-ops check 22 and the full suite

**Diagnosis (reproduced).** `chrome --headless --screenshot` with a *fresh* profile directory timed out after 20 s on the first cold launch; the second launch with the now-warm profile exited 0 in 637 ms. The old check used fixed profile directories, so it passed on a warm profile and hung on a cold one (the Inspector's environment). It was a **defect in the test's design, not a product bug**, and only partly environmental (cold Chrome start). It also asserted only that a file was produced, not what was in it.

**Fix.** CDP launcher with a fresh `--user-data-dir` and `--remote-debugging-port=0`, explicit load wait, `Page.captureScreenshot`, PNG dimensions read from the file header, plus DOM assertions (see §1 item 1). Ran 24/24 on Node 22 and Node 24, and offline.

**Counts (exact).**

| Run | Node | Suites | Checks | Failures |
|---|---|---|---|---|
| Baseline a2fbf6d, unmodified copy, full | 22.23.5 | 43/43 | 1336 | 0 |
| **Phase G tree, full `node scripts/test-all.mjs`** | **22.23.5** | **46/46** | **1410** | **0** |
| **Phase G tree, full** | **24.22.1** | **46/46** | **1410** | **0** |
| Phase G tree, full, **offline** (`unshare -rn`, no DNS, loopback only) | 24.22.1 | 46/46 | 1410 | 0 |
| CI simulation: clean clone + `npm ci` + the workflow commands, `SC_ARTIFACT_DIR` in-tree | 22.23.5 | worker/payment-local/ops/preview/site 38/38, 981 checks; browser 8/8, 429 checks; **total 46/46, 1410** | 0 |

The suite grew by 3 suites and 74 checks over the baseline: `phase-g` 37, `owner-approval` 25, `preview-network` 6, billing-ops +2, `v3` +3 (restored legacy create and the blank/unknown-template checks), and `preview-guard+env` +1 (marker dirtiness/hash test): 37+25+6+2+3+1 = 74. One interim run (before I split V1 and V3 create handling) showed `three-fixes` 2 failures — the R8 test correctly caught that my first V1 fix also accepted V3 requests with no template; the code was corrected, the test was not touched.
Per-suite table: `evidence/full-suite-node22.json` (also `.log`, node24, offline). Existing `m4-browser` runs both normal and shared-IP: 157/157 each.

**CI.** The workflow file now runs both Node versions. GitHub Actions itself cannot run without a push, so **real GitHub Actions is UNVERIFIED**. Local simulation log: `evidence/ci-simulation-node22.log`.

## G3 — Preview isolation (GAP-INT-6)

**Finding on the inspector's claim.** "Preview static assets call the production API" is **contradicted** by evidence: `app.js`, `sign.js`, `verify.js` use `API = location.origin`; `trust.js` uses a localhost-conditional same-origin pattern; 0 occurrences of `signedchange-unlock` in the pages and scripts, on both the live preview (read-only GET) and the build. What *is* real: the **live** preview still carries the PayPal SDK loader and PayPal hosts in page CSPs (old unguarded build). The guarded build removes these.

| Check | Evidence | Result |
|---|---|---|
| Every preview API request is same-origin | `preview-network` suite, built preview in Chrome, EN+FR, 20 page loads: 310 requests, **0 off-origin**, API constants same-origin | TESTED |
| Negative control (proves the test can fail) | The raw `site/` (not the guarded build) under the same recorder: 99 requests, **4 off-origin (`www.paypal.com`)** (`evidence/g3-negative-control-raw-site.txt`) | TESTED |
| PayPal SDK, production client ID and plan ID absent | Build: "87 files, 0 forbidden references"; `preview/guard-rules.mjs` forbids `paypal` hosts, `sdk/js?client-id`, `PP_CLIENT`, production API origin; dry-run vars: `PAYPAL_API`/`PAYPAL_VERIFY_URL` = `http://127.0.0.1:9/`, `SUB_PLAN_ID` = `PREVIEW-NOT-A-PLAN` | TESTED |
| Payment routes blocked | `preview-runtime` suite (23): payment routes answer 404 through `preview-entry.js`; unsafe origin/config combinations are refused (tests in `preview/test/`) | TESTED |
| Runtime guard rejects unsafe origins/config | `preview-runtime`, `preview-guard+env` (38) | TESTED |
| Build fails if prohibited references reappear | `evidence/preview-negative-demonstrations.txt`: a PayPal SDK tag added to `pricing.html` makes the build exit 1 (`[paypal-host]`, `[paypal-sdk-query]`) | TESTED |
| Built assets cannot be altered after the build | tampering `dist/preview/public/app.js` makes `--predeploy` fail `content-mismatch`; rebuild passes | TESTED |
| KV and Durable Object isolation (read-only Cloudflare API, account `4bd3da3a…`) | Preview KV `PAYMENTS` = `a96987e4…`; production KV `5c355c98…` is on the checker's deny list. DO namespaces: production `4b85e9b1…` (`signedchange-unlock_GiftLock`), preview `b326cdc9…` (`signedchange-v2-preview_GiftLock`); both `use_sqlite: true` | TESTED (read-only evidence) |
| Migration tag `v1` in `wrangler.preview.jsonc` vs live | Both scripts `signedchange-unlock` and `signedchange-v2-preview` report `migration_tag v1`; the config's `new_sqlite_classes: ["GiftLock"]` matches the live SQLite namespace. No migration will run on deploy | TESTED (read-only evidence) |

## G4 — Credential readiness

* Replacement Google and Resend values: none seen, stored, logged or written anywhere. Rotation is the owner's step.
* **`GOOGLE_CLIENT_ID` is `plain_text` on the preview Worker** (binding types read with GET only; names and types, no values). Other bindings: `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `TOKEN_SECRET` are `secret_text`; `ASSETS`, `CURRENCY`, `ENVIRONMENT`, `GIFT_LOCK`, `PAYMENTS`, `PAYPAL_API`, `PAYPAL_VERIFY_URL`, `PRICE`, `RECEIVER_EMAIL`, `SITE_ORIGIN`, `SUB_PLAN_ID`, `SUB_PRICE`. There is **no `MAIL_SEND_ENABLED`** on the preview, so the preview cannot send real mail.
* **Status: BLOCKED (owner).** The repo's `wrangler.preview.jsonc` has no `keep_vars`; `vars` replace dashboard vars on deploy, so deploying now would drop `GOOGLE_CLIENT_ID`. Owner steps (runbook step 0): change the variable's type to Secret in the dashboard (owner types the value), then continue. Keep the existing `TOKEN_SECRET`.

## G5 — Functional findings

**PDF 503 — OPEN (root cause not found).** Work done, read-only:
* The seven 200s from the 1 Dec owner-approved test do **not** close it, and I have not claimed so.
* Cloudflare Workers analytics (GraphQL, preview script, last 6 days): every invocation status `success`; no `exceededCpu`, no errors; peak CPU p99 about 400,620 µs in the 03:00 UTC (04:00 WAT) hour on 1 Dec, the PDF test hour. That **refutes the CPU-limit (error 1102) candidate for that window** (account default usage model is "standard"; the plan itself could not be read: subscription endpoint 403).
* Observability is disabled in the config and the Phase E log line `sc-doc-coord-503` (and `sc-lifecycle-503`) exists in code but was **never deployed**, so past 503s cannot be attributed from logs.
* Remaining candidate: an application-generated 503 from the Durable Object / KV coordination path (`code:'coord'`). Attribution needs a deploy of this build and `wrangler tail` during a repeat of the test — not approved. Mitigation shipped in this candidate: per-IP PDF sub-limit (30/min/IP), which bounds burst load; it is **not** a root-cause fix.

**Owner approval UI** — screenshots of the panel (English and French): `screenshots/owner-approval-panel-en.png`, `screenshots/owner-approval-panel-fr.png`. See §1 item 7 and `site/test/owner-approval.mjs` (25 checks, EN and FR): list badge and button; panel text and the invited person's name and version; bound to the current hash; refusal without agreement and without signature; typed signature draws real ink; before approval the invitee cannot sign (409); after approval the same version can be signed; stale approval (a newer counter exists) is refused with a message; no panel when nothing awaits; DOM text inserted with `textContent` only. Worker contract (`phase-g.mjs` D1–D9): owner-only, current-hash-only, PNG signature required, invitee/guest rejected.

**Proposals** (no repo text or retention changed): `V2_PHASE_G_PROPOSALS.md` (P1 privacy wording, P2 photo retention, P3 bearer-key expiry/revocation, P4 surge.sh disposition table, P5 rate limiting); `V2_PHASE_G_FR_EMAIL_REVIEW.md` (all 12 rendered French emails with reviewer notes). D1, Access and the R2 archive: not created.

## G6 — Production compatibility review (what changes if this branch goes to production)

Production Worker `signedchange-unlock` was read for metadata only (migration tag). **No production secret, setting, KV, DO, DNS or Surge resource was changed.**

1. **`MAIL_SEND_ENABLED` is required.** `worker/src/email-adapter.js` sends real mail only if `RESEND_API_KEY` is set **and** `MAIL_SEND_ENABLED === "true"`. Without it nothing is sent (`transport: none`). Verification and password-reset mail, invitation mail and owner notices **silently stop** on production until the variable is set (`vars` or dashboard). Setting it is an owner decision; the fake transport is refused on preview/production.
2. **Brevo fallback removed** from the account mailer: `accounts.js` no longer reads `BREVO_API_KEY` / `Brevo_api_key` / `BREVO_API_URL`, and no longer honours `MAIL_FROM`. The sender is fixed to `SignedChange <support@signedchange.com>` with reply-to `support@signedchange.com`. If production relied on Brevo, account mail will not send. `worker/src/email.js` (payment welcome mail, still Brevo-based) is untouched and out of scope.
3. **New KV key** `sc:fp-epoch:v1` is written once, at first in-person create, to stamp the fingerprint epoch. Pre-existing unfingerprinted in-person records created before that moment are labelled "legacy, cannot be cryptographically verified" (never rewritten); set `SC_LEGACY_FP_CUTOFF` to override.
4. **New limits:** `/doc/pdf` 30/min/IP, `/doc/history` + `/doc/compare` 60/min/IP, invitations 5 per agreement and 20 per account per day; hybrid limiter from the integrated branch (anonymous 60/min/IP, authenticated 120/min/account, 300/min/IP ceiling, 8 failed-auth/min/IP) is unchanged except for the new sub-limits.
5. **V1 clients**: create without `template` is accepted (blank starting point); V3 clients must choose one. `/doc/invite` still answers 502 when delivery fails, now with a short error code, and releases the invite quota.
6. **Response additions:** `awaitingApproval` on `/account/me` rows; `at` timestamps in compare output.
7. **Behaviour from the integrated branch (already in a2fbf6d, unchanged by Phase G):** account email/password and Google sign-in with sessions; versioned agreements, counter-proposals, owner accept; PDF rendered on request (not stored); owner notices on sign/decline to verified owner email; operations console routes `/ops/*` stay closed unless `OPS_CONSOLE=preview-enabled`, `ENVIRONMENT=preview`, an allow-listed non-production host, Access config and an `OPS_DB` binding all hold (so closed on production); preview-only wrapper `preview-entry.js` is not part of the production bundle. Production needs its own `wrangler` config; `worker/wrangler.toml.example` is unchanged and still the production template (migration `v1`, `new_sqlite_classes`).
8. **Payment behaviour unchanged** (no payment or checkout file was edited; `site/app.js` payment anchors untouched; `SITE` const and `email.js` deferred).
9. **Terms/Privacy pages** are not changed; privacy text currently contradicts V2 (see P1) and should be corrected before production.

## G7 — Pre-deployment evidence

**Verified branch/HEAD at the time of this report:** `Gabii2178-patch-1` @ `a2fbf6dea9640a610fe6659ab237db23de308941`. The Phase G work was later committed on this branch as `183a21a` (worker, preview guard, CI and review docs), `81d46af` (owner approval UI, French strings and browser tests) and `61c464b` (m4 contact-sheet / shared-IP isolation). This report itself was first committed as `0cd3bc4`.

**Phase G change set (unstaged):** **28 paths: 21 modified + 7 new** (25 code/test/CI paths — 25 files changed, 628 insertions(+), 66 deletions(-) — plus 3 new docs: this report, the proposals, the French email review). Applied on top of a2fbf6d, the branch would differ from the baseline 5c7b875 in **129 distinct paths** (the 116 integration paths plus 13 paths not touched by integration). Exact file list and sha256: `phase-g-manifest.sha256`.

**Preview build (working tree, Node 24):** `preview build OK: 87 files -> dist/preview/public; guard sc-preview-guard/1; 0 forbidden references`. Marker on the dirty tree: `sourceCommit a2fbf6dea9640a610fe6659ab237db23de308941`, `sourceDirty: true`. Content hash of the built assets: `6dc9afa7aea08b0d0c829975f2c5d78e809c812be7338bebc5768840f4a9b992`.

**`--predeploy` result.**
* *Real working tree:* **fails, as it must**: `dirty-tree`, `untracked-input`, `dirty-build` (the `not-pushed` check passes because HEAD is on origin). Status: **BLOCKED** until the owner-approved commit and push.
* *Simulated clean state* (`evidence/predeploy-simulated-clean.txt`): scratch copy `/tmp/predeploy-sim`, Phase G files committed in a **throwaway local commit** `0158e1cd314aef9c34ef174340dec90d6d5f8f12` (not pushed; it will not match the real SHA) with the origin ref created locally: build OK, marker `sourceDirty: false`, **content hash identical to the working-tree build (`6dc9afa7…9b992`)**, `--predeploy` exit 0 ("preview env check OK (static + predeploy)"). This proves the gate passes on a clean tree and that the build is reproducible; it is **not** the real clean predeploy.

**Dry-run deployment bindings** (`wrangler deploy --config preview/wrangler.preview.jsonc --dry-run`, wrangler 4.169.1, no Cloudflare token in the environment, nothing uploaded; `evidence/wrangler-dry-run.txt`): Worker `signedchange-v2-preview`; `GIFT_LOCK` (GiftLock) Durable Object; `PAYMENTS` KV `a96987e4a2a74374bcd656275c16514b`; `ASSETS`; vars `ENVIRONMENT "preview"`, `SITE_ORIGIN "https://signedchange-v2-preview.signe…"`, `RECEIVER_EMAIL "preview@invalid.example"`, `PRICE "49.00"`, `SUB_PRICE "9.00"`, `CURRENCY "USD"`, `PAYPAL_API "http://127.0.0.1:9/"`, `PAYPAL_VERIFY_URL "http://127.0.0.1:9/"`, `SUB_PLAN_ID "PREVIEW-NOT-A-PLAN"`. Assets: 93 files, 1125.24 KiB (288.75 KiB gzip). Secrets (not in the dry run, preserved by Cloudflare on deploy): `TOKEN_SECRET`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`. **`GOOGLE_CLIENT_ID` would be dropped** (see G4).

**Isolation evidence:** §G3 table.

### Remaining blockers and owner actions
1. Approve committing and pushing the Phase G changes (fast-forward on `Gabii2178-patch-1`, parent `a2fbf6d`); prompts are ready (not sent).
2. After the push: real GitHub Actions run on both Node versions, then real `--predeploy`.
3. Convert `GOOGLE_CLIENT_ID` to a Cloudflare **secret**; rotate the previously exposed Google and Resend credentials (owner only).
4. Decide: surge.sh/CNAME/SITE const; privacy wording (P1); photo-retention change (P2); bearer-key expiry policy (P3); French email review; whether to add `playwright-core` as a pinned devDependency (the workflow installs it per run instead).
5. Approve a guarded **preview** deploy (not given).
6. PDF 503: only a deploy + log tail can attribute it.
7. Before production: decide `MAIL_SEND_ENABLED`, confirm no reliance on Brevo, fix privacy text.

### Deployment plan (preview only; nothing below was run)
Follow `docs/V2_PREVIEW_DEPLOY_RUNBOOK.md`: (0) owner converts `GOOGLE_CLIENT_ID` to a secret; (1) fresh clone of the pushed SHA, record it; (2) `cd worker && npm ci`; (3) `node preview/check-preview-env.mjs` and `node --test preview/test/*.test.mjs`; (4) `node preview/build-preview.mjs`; (5) `node preview/check-preview-env.mjs --predeploy` — must exit 0; (6) dry run, compare bindings with this report; (7) owner approval; (8) `npx wrangler deploy --config preview/wrangler.preview.jsonc --message "preview <sha7> phase-g"`; (9) read the deployment record (GET) and confirm the message carries the SHA; (10) `node preview/verify-live-preview.mjs --expect <sha>` and browser journeys; then `wrangler tail` while repeating the PDF test to attribute any 503.

### Rollback plan (needs approval; read-only facts gathered 3 Dec 2026)
The live preview serves deployment `bf7536b1-fdf1-4a4e-97f8-5b23d2394063` (created 2026-12-01 01:42:09 WAT, message "preview b125955 auth completion (t296)"), **version `e2bfb344-6e9e-4f17-949a-a7fc474b3f28`**, 100%. Rollback: `npx wrangler rollback e2bfb344-6e9e-4f17-949a-a7fc474b3f28 --config preview/wrangler.preview.jsonc`. Data: this candidate adds one KV key (`sc:fp-epoch:v1`) and DO counters; neither needs removing for rollback. No destructive migration exists. Production is not involved.

---------------------------------------------------------------------------------------------------

## 6. Notes and limits
* Rate limits (`hits` Map in `worker/src/index.js`) are per Worker isolate, so they bound load per instance, not globally (P5).
* `worker/test/live.mjs` was never run (it targets live services).
* Real browsers other than the local Chrome 156 / Playwright harness were not tested; the French wording is machine-checked for coverage, not human-reviewed.
* Evidence folder: `/workspace/signedchange-reports/phase-g/evidence/`.
