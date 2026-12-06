# SignedChange V2 — Phase 1 Inspector report (Stages 1 and 2)

> **Closure correction (6 Dec 2026, WAT).** The final Inspector review of commit `00264a1` is `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md` (PASS WITH CONDITIONS). The "Integrator response" table near the end of this file is the step-6 position. Rows for S2-F4 and the `*.workers.dev` residual are marked superseded in place; function names such as `isCallbackOriginAllowed` and the `accounts.js:427-431` line numbers refer to ee8607f and earlier.

This file keeps Stage 1 unchanged and adds Stage 2 below. Prepared by Minibot 6 / SC Inspector. **Nothing is ACCEPTED. No production readiness is claimed.**

---

# SignedChange V2 — Phase 1 Inspector report (Stage 1)

**Stage 1:** independent review of commit `f4f1231a2a7de947cabd158c2993507e8b65ed32` (parent `9a8088ff2f4fdddae4bce149eae93582f1283788`). **Stage 2** (other bots' patches and the integrated candidate) is not in this report.

Prepared Sunday 6 December 2026, about 01:20 WAT (Africa/Lagos, UTC+1). Role: Minibot 6 / SC Inspector. Read-only. **Nothing is ACCEPTED. No production readiness is claimed. Phase 2 was not started.**

I changed no code. Evidence labels: **LOCAL** = run by me; **SOURCE** = code review; **CI (read-only)** = public GitHub API.

Briefs followed: `phase1-team-brief.md`, `phase1-go-ahead-t338u.md`, `phase1-master-execution-t339u.md`. I did not take the implementer's reports on trust.

Worktrees: `/workspace/p1-inspector` (clean detached `f4f1231`, used for reading). Tests were run in `/workspace/sc-inspector`, also detached at the same SHA. Logs: `/workspace/sc-inspector-reports/phase1-logs/`.

---

## Verdict: PASS WITH CONDITIONS

The eight remediations (SEC-01..SEC-08) are real, wired into the request path, and covered by tests that fail on the unreverted parent (10/27 pass, **17 fail** on 9a8088f; **27/27** on f4f1231). Fast groups are **39/39, 1008 pass, 0 fail** on both Node 24.22.1 and Node 22.23.5 (LOCAL, offline). All 14 changed paths are inside the Phase 1 authorised scope. Deferred items SEC-09/10/11/15 and the outstanding Lows are recorded honestly.

**Conditions (must be resolved or accepted before a production deploy; preview is same-origin and is not blocked by #1):**

1. **SEC-04 will not work on the production split-origin layout** (site on `signedchange.com`, API on `signedchange-unlock…workers.dev`). See finding F1.
2. SEC-07 is proven offline only. A real-browser check on a guarded preview is still required (implementer disclosed this).
3. I did not rerun the browser group (8/8, 429 checks, Node 24 only in the implementer's report).

---

## What I investigated

- `git fetch` / checkout of `f4f1231`; parent and 14-file `git diff --stat 9a8088f f4f1231` confirmed.
- Implementer docs, then the actual diffs of `worker/src/{index,docs,accounts,oauth}.js`, `oauth-bind.mjs`, and `worker/test/phase1-security.mjs`.
- Authorised-scope check of every changed path and hunk against t338u §§2–3 and the required deliverable list.
- Regression risk to legacy keys, ownership, signing links, fingerprints, Pro/Lifetime (SOURCE + passing ownership/payment-local suites).
- Whether the new tests would fail if the fixes were missing (full suite against 9a8088f sources).
- Deferred/Low item honesty in the gap register and ledger.
- Fast test groups, twice; public CI run `47586052481`.

---

## 1. Authorised-scope check (t338u / t339u)

**PASS.** `git diff --name-only 9a8088f f4f1231` is exactly these 14 paths, all in the brief:

| Path | Why it is in scope |
|---|---|
| `docs/V2_PHASE1_SECURITY_REVIEW.md`, `V2_PHASE1_IMPLEMENTATION_REPORT.md`, `V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md`, `V2_API_SECURITY_CONTRACT.md` | Required deliverables 1–4 |
| `docs/V2_DELIVERY_LEDGER.md`, `docs/V2_GAP_REGISTER.md` | Required 5–6; **append-only** (+16 / +48, no IDs dropped vs 9a8088f) |
| `worker/src/accounts.js`, `oauth.js`, `oauth-bind.mjs` | §2B sessions, tokens, CSRF, claim guard |
| `worker/src/docs.js`, `index.js` | §2B authz consistency and error handling; coordinator-owned routing, changes limited to wiring |
| `worker/test/phase1-security.mjs`, `worker/test/oauth.mjs`, `scripts/test-all.mjs` | Regression evidence; `test-all.mjs` only adds `phase1-security` to the worker list |

No change to `site/`, `paypal-rest.js`, `billing/*`, `email.js`, `preview-entry.js`, wrangler, bindings, or payment markup. `index.js` payment and `/ops` logic is untouched aside from the new `handle` try/catch wrapper. No `MAIL_SEND_ENABLED`. Migration is design-only except the SEC-06 refusal.

Stale prose in the committed implementation report §3 (“None is committed or pushed”) is leftover from before the commit, not an out-of-scope change.

---

## 2. SEC-01 .. SEC-08 (SOURCE + LOCAL)

| ID | Fix correct and complete? | Bypass / residual | Tests prove the fix? |
|---|---|---|---|
| **SEC-01** High | **Yes.** Router `principal` (session or key) is passed into `pdfResponse` / `docStatus` (`index.js:265-266`). `canReadDoc` and `blockedAuth` use it when provided (`docs.js:47-48, 1211-1212, 1309-1328`). View-key path is unchanged and tried first. | None found for these two routes. Other owner routes already used session-or-key (`who`). | Yes. Baseline: session PDF/status 404 and valid sessions counted as failures. Fixed: 200, and 12 repeated status reads stay 200. Non-owner 404 and wrong-key 404×8 then 429 still pass on the parent. |
| **SEC-02** Medium | **Yes.** `trimSessionIndex` revokes evicted sessions (`accounts.js:154-163`). Password reset still walks the index via `revokeAll`. | KV lost-update if two `createSession` calls read the same index (pre-existing pattern). Evicted records get `expirationTtl: 86400`; after that they disappear, which is fine because they are already revoked. | Yes. Baseline: first tokens still 200 after 22 logins; after reset some stay 200. Fixed: first two 401, last 200, list length 20, all 401 after reset. |
| **SEC-03** Low | **Yes.** `sessionTooOld` uses `created`; `readSession` refuses at 90 days and caps renewal (`accounts.js:164-166, 175-186`). `createSession` already writes `created`. | Sessions with a missing/invalid `created` are refused (fail-closed). KV TTL on renewal is still 14 days; `sessionTooOld` still enforces the cap. | Yes. Baseline both checks 200; fixed 401 and `exp <= created+90d`. |
| **SEC-04** Medium | **Correct on same-origin (preview). Incomplete for production split-origin. See F1.** Cookie is `__Host-`, `Secure`, `HttpOnly`, `SameSite=None`, `Path=/` (`oauth-bind.mjs:10-15`). Only the hash is stored (`oauth.js:183`). Callback compares and `fail()` after the state row is deleted (`oauth.js:399-410`). Fixture start sets no bind (isolated; preview entry already rejects `OAUTH_FIXTURE`). | In-flight state rows without `bind` (pre-deploy, ~10 min) skip the check (`if (row.bind)`). Fixture path has no bind. Negative tests on the parent also 401 for other reasons (no token exchange), so those two checks are weaker than the start-cookie checks, which do fail on the parent. Success path with a real provider: not tested (disclosed). | Partial. Helpers and “start sets cookie + hash only” fail on the parent and pass on f4f1231. End-to-end CSRF success is untested. |
| **SEC-05** Low | **Yes, for login.** Unknown emails now run PBKDF2 against a dummy record (`accounts.js:33-35, 130`). Error bodies are unchanged and identical. | Register/forgot still differ (SEC-22, deferred). Dummy path skips the constant-time compare; PBKDF2 dominates. | Yes. Baseline 16 ms vs 2 ms (fails `unknown >= known*0.5`); fixed in the 27/27 run. The 0.5 bound is loose and could flake; it did catch the skip. |
| **SEC-06** Medium | **Yes as a refusal guard.** `ownsData` checks `acct.pro` and any `adoc:<id>:` key (`accounts.js:284-287, 303`). Same-id claims are skipped. Fresh-account claim still keeps the legacy id. | Relies on the `adoc:` index (a doc missing from the index would not trip the guard). No merge of two data-owning accounts (by design; Path C is proposal-only). | Yes. Baseline: claim 200 (strands). Fixed: 409 `claim-would-strand`, both sides still work; a fresh account claim returns 200 with the legacy id and can download the legacy PDF. |
| **SEC-07** High | **Yes offline.** Completion HTML has no inline script; session is in an escaped `data-session` attribute; logic is `GET /account/oauth/done.js` with nosniff; only `v2s.`-shaped values are stored (`oauth.js:114-126`, route at `index.js:278`). `htmlAttr` escapes `& " < >`. Preview `/account/*` already goes through the worker, so `script-src 'self'` can load the script. | Not verified in a real browser or on the live preview. `phase1-security.mjs` only asserts `done.js` content; **the HTML change is proven by `oauth.mjs`** (script src, no inline `<script>`, `data-session=`). Together they would fail if either half were reverted. | Yes, offline, as a pair of suites. Browser/preview: NOT VERIFIED. |
| **SEC-08** Low | **Yes.** `fetch` wraps `handle` and returns a generic JSON 500 with CORS; only `e.name` is logged (`index.js:217-226`). | If `cors()` itself throws, the response has no `Access-Control-Allow-Origin`. No stack or message in the body. | Yes. Forced by omitting `GIFT_LOCK` on `/account/new`. Parent fails the generic-JSON/CORS/no-stack checks. |

---

## 3. Regressions (legacy keys, ownership, links, fingerprints, Pro/Lifetime)

**No regression found in what I ran or read.**

- Legacy bearer-key PDF still works; wrong keys still hit the auth-failure limit (SEC-01 tests, also on the parent).
- `doc.acct`, signing tokens, hashes and fingerprints are not written by these changes. Sign-race 20/20, access 14, lifecycle 23, lifecycle-draft 31, phase-e 51, v3 49, trust 55, gift 6 all pass.
- Claim still copies onto the **legacy** id; a data-owning session account is refused rather than merged. Payment records are not edited (`paypal-rest.js` / `billing/*` / `email.js` diffs empty). `payment-local` life 21, smartsub 21, billing 126 (d1+phase2+phase5+ops 30+48+24+24) pass.
- Migration design §2 keeps account ids, does not rewrite `doc.acct` / fingerprints / `txn|sub|gift`, and never clears a `type:'life'` pointer. No migration was executed.

---

## 4. Deferred and Low items (honesty)

**PASS.** All 13 mandatory earlier gaps remain in the register (no IDs dropped vs 9a8088f). New SEC rows in `V2_GAP_REGISTER.md` §7.1 / §7.3:

| ID | Recorded status | Matches the code? |
|---|---|---|
| SEC-09 anonymous creation | NOT STARTED (design only) | Yes; `/account/new` still exists |
| SEC-10 non-expiring legacy keys | NOT STARTED (design; restates GAP-BK-EXP-1) | Yes |
| SEC-11 per-isolate limits, no per-account login throttle | NOT STARTED (inventory only, report §6) | Yes; `hits` Map unchanged in behaviour |
| SEC-15 `/account/paypal-sub` exception text | DEFERRED Phase 6 | Yes: `paypal-rest.js:49` still returns `code: String(e && e.message \|\| '').slice(0, 60)` |
| SEC-12, 13, 14, 22, 23 | NOT STARTED | Yes; not changed |

None of these is described as fixed.

---

## 5. Tests I ran (LOCAL, loopback-only namespace, no external network)

Command: `node scripts/test-all.mjs --group worker,payment-local,ops,preview,site` (Node 22 run used `--no-build` on the same bundle).

| Run | Result |
|---|---|
| Node **24.22.1** (`/usr/local/bin/node`) | **39/39 suites, 1008 pass, 0 fail** (`fast-groups.txt`) |
| Node **22.23.5** (`/workspace/tools-node22/…/bin/node`) | **39/39 suites, 1008 pass, 0 fail** (`fast-groups-node22.txt`) |
| `phase1-security` on f4f1231 | **27/27** (included in both runs) |
| Same suite against **9a8088f** sources (scratch `/tmp/scx/p1base`; new tests + `oauth-bind.mjs` kept) | **10 pass, 17 fail** (`phase1-security-on-baseline.txt`) — matches the implementer's claim |

No suite in this group needed network. `live.mjs` (production Worker) was not run. **Browser group not rerun** (lean).

Per-area counts on both Node versions matched the implementation report: accounts 35, oauth 48, access 14, lifecycle 23, lifecycle-draft 31, phase-e 51, v3 49, ops 122+16, rate-limit 13, reliability 33, sign-race 20, trust 55, phase-g 37, preview-guard+env 38, preview-runtime 23, plus phase1-security 27.

---

## 6. CI run 47586052481 (read-only)

**Verified green, SHA matches; per-job nodes not listed (rate limit).**

Public GET `https://api.github.com/repos/Gabii2178/SignedChange/actions/runs/47586052481` at about 01:18 WAT:

- `conclusion`: **success**, `status`: completed, `event`: push, attempt 1, run 10
- `head_sha`: `f4f1231a2a7de947cabd158c2993507e8b65ed32`
- `head_branch`: `Gabii2178-patch-1`
- Workflow: `.github/workflows/preview-guard.yml` (this commit has `local-suites` **matrix node: [22, 24]**, plus a Node 22 `preview-guard` job)
- Started 01:07:24 WAT, finished 01:13:58 WAT
- URL: https://github.com/Gabii2178/SignedChange/actions/runs/47586052481

The `/jobs` endpoint returned no job list (secondary request hit the unauthenticated rate limit). I therefore cannot independently show the Node 22 vs 24 job ticks, only the workflow definition and the run-level success.

---

## 7. Findings (ranked)

**F1 — Medium (condition).** SEC-04 sets `__Host-sc_oauth` on the Worker `/start` response (`oauth.js:198-199`), and the app starts OAuth with a credential-less `fetch` to `API + '/account/oauth/…/start'` then navigates to Google (`site/app.js:148, 400`). CORS has no `Access-Control-Allow-Credentials` (`index.js` `cors()`). On **production**, that fetch is cross-origin (`signedchange.com` → `signedchange-unlock…workers.dev`), so the browser will not store the cookie; the later top-level callback on the Worker will fail the new bind check and Google login will 401. **Preview is same-origin (`location.origin`) and is fine.** Fix before any production deploy: start the flow with a top-level GET to the Worker `/start` (302 to Google), or otherwise set the cookie on a first-party navigation. Not a CSRF bypass: without the cookie, attacker and victim both fail.

**F2 — Low.** SEC-07 is not browser-verified on the preview. Offline tests are adequate as a pair (`oauth.mjs` + `done.js`).

**F3 — Low.** Two SEC-04 refusal tests also 401 on the parent (failed token exchange). They do not, by themselves, prove the bind check.

**F4 — Low.** `ownsData` trusts the `adoc:` index; a document missing from it would not block a stranding claim (narrow).

**F5 — Info.** Implementation report §3 still says the tree was uncommitted. Harmless once `f4f1231` exists.

No High findings in this Stage 1 review beyond the already-fixed SEC-01 and SEC-07.

---

## 8. Remaining / blockers / what I did not do

- Remaining: F1 before production; real-provider SEC-04 success path; real-browser SEC-07; SEC-09..15 / 22 / 23 as already listed; Inspector Stage 2.
- Blocked on: owner-approved preview deploy for live SEC-07; production deploy must not proceed with F1 open.
- Not done: browser group; CI job-level matrix confirmation; any patch (Inspector: no code changes).

Status of this review: **Inspected, Tested locally (fast groups, both Node versions, baseline negative test), Not deployed.**

# Stage 2: integrated candidate (on top of f4f1231)

Prepared Sunday 6 December 2026, about 02:38 WAT (Africa/Lagos, UTC+1). Role: Minibot 6 / SC Inspector. Read-only. **Nothing is ACCEPTED. No production readiness is claimed. Phase 2 was not started.**

Evidence labels (t339u §7): **Inspected** · **Implemented** · **Tested locally** · Tested in CI · Independently reviewed · Deployed · Verified in the live preview · Accepted by the owner. This Stage 2 is **Inspected** and **Tested locally** only. It is not Tested in CI, not Deployed, not Verified in the live preview, and not Accepted by the owner.

Candidate: staged, uncommitted changes in `/workspace/p1-integration` (detached `f4f1231a2a7de947cabd158c2993507e8b65ed32`). I did **not** run tests inside that worktree. I created a sibling worktree `/workspace/sc-inspector-p1int` at the same SHA, applied `/workspace/signedchange-reports/phase1-team/integration/integration.patch` with `git apply --index`, and confirmed `git diff --cached` is byte-identical to both `p1-integration`'s cached diff and `integration.patch` (24 files, +2602 / −497). Logs: `/workspace/sc-inspector-reports/p1s2-logs/`.

---

## Verdict: PASS WITH CONDITIONS

The integrator's local matrix is reproduced: fast **44/44 suites, 1197 pass, 0 fail, 0 skip** and browser **8/8 suites, 429 pass, 0 fail, 0 skip**, on both Node **24.22.1** and Node **22.23.5**. Stage 1 F1 and F3 are closed in code with Miniflare tests; F5's stale wording is corrected. Boundaries hold (no new bindings; no PayPal / Gemini / email / pricing / Lifetime file or payment-route changes; C7 confirmed).

**Conditions (must be resolved or accepted before a production deploy):**

1. The C9 `#session=` guard has **no automated test**, and the same-origin success path never consumes the pending marker (S2-F1). A real-browser check of split-origin F1 / SEC-29 and of this hand-off is still outstanding.
2. Stage 1 F2 (SEC-07 not browser-verified) and F4 (`ownsData` trusts `adoc:`) remain open.
3. SEC-30's password wipe is intentional, but it also removes forgot-password recovery (S2-F2).

---

## Tests I reran (LOCAL, this copy only)

Runner: `scripts/test-all.mjs`. Fast groups (`worker,payment-local,ops,preview,site`) under `unshare -rn` (loopback only). Browser group with network (needed for `v2-acceptance` FX). Miniflare + local headless Chrome; no Cloudflare, no real email, no payment provider, no `worker/test/live.mjs`. Node 24 = system `/usr/local/bin/node` v24.22.1. Node 22 = `/workspace/tools-node22/node_modules/node/bin/node` v22.23.5.

| Group | Node 24.22.1 | Node 22.23.5 |
|---|---|---|
| Fast | **44/44 suites, 1197 pass, 0 fail, 0 skip** | **44/44 suites, 1197 pass, 0 fail, 0 skip** (first full run; no stall) |
| Browser | **8/8 suites, 429 pass, 0 fail, 0 skip** | **8/8 suites, 429 pass, 0 fail, 0 skip** |

These numbers match the integrator's claim. I did not hide failures or skips; there were none.

New or changed suites (both Nodes, all pass): accounts 42, oauth 50, phase1-security 38, ratelimit-shared 85, phase1-testing-gaps 60, phase1-claim-oauth-regressions 10, phase1-session-race-regressions 7, phase1-testing-defects 7.

JSON/text logs: `n24-fast`, `n24-browser`, `n22-fast`, `n22-browser` under `/workspace/sc-inspector-reports/p1s2-logs/`.

---

## Stage 1 findings F1–F5

| ID | Stage 1 | Stage 2 status | Evidence |
|---|---|---|---|
| F1 Medium (prod split-origin `__Host-sc_oauth`) | Open | **Closed in code, Tested locally (Miniflare). Not Verified in the live preview or in a real split-origin browser.** | `site/app.js:403` now does a top-level GET `location.href=API+'/account/oauth/google/start?return=…'` (not a credential-less `fetch`). `oauth.js` `start` (`:237–239`) 302s and `Set-Cookie`s on that navigation; `validateReturnUrl` (`:114–141`) allow-lists origin + `/app.html` + `#account` only. Tests in `phase1-security.mjs` 164–185 (cookie + 302 on `signedchange-unlock…workers.dev`, open-redirect / query / bad path / foreign Host refused; F3 tests 155 and 161 prove bind refusal before any token-exchange hit). |
| F2 Low (SEC-07 not browser-verified) | Open | **Still open** (verification gap). Code path unchanged and still covered offline (`done.js` + tests). | No real-browser or preview check was added. |
| F3 Low (SEC-04 refusal tests also 401 on the parent) | Open | **Closed.** | `phase1-security.mjs:155,161`: missing or mismatched bind cookie is refused with **zero** increment in the token-exchange mock (`tokenMock.hits()` unchanged). |
| F4 Low (`ownsData` trusts `adoc:`) | Open | **Still open.** | `accounts.js:427–431` is unchanged: `acct.pro` or any `adoc:<id>:` key is enough. No new test or live-doc walk. |
| F5 Info (stale “uncommitted” line) | Open | **Closed** in the docs. | `V2_PHASE1_IMPLEMENTATION_REPORT.md` Appendix A.3 now records `f4f1231` as the first-pass commit. The candidate itself is again correctly described as uncommitted. |

---

## C8 / C9 — `#session=` hand-off (`site/app.js`)

**Inspected only** (no automated test, as the integrator disclosed).

`consumeOauthSession` (`site/app.js:412–414`) accepts `#session=(v2s.…) ` only if `sessionStorage.sc_oauth_pending` is a timestamp younger than 10 minutes, then `replaceState`s to `#account`. The marker is set in the same tab just before navigating to `/start` (`:403`).

- **Same tab, ≤10 min:** this is the intended accept path for production split-origin (Worker `done.js` does `dest.hash="session="+s` and `location.replace`). Regex is session-shaped. Marker is removed on the first `#session=` visit, so a second load of the same hash in that tab is rejected and the hash is still cleared.
- **Cross-tab:** `sessionStorage` is not shared with a newly opened tab, so a crafted link in a cold tab is discarded. (A *duplicated* tab can inherit a copy of the marker; residual, narrow.)
- **Clock:** client `Date.now()`. A skewed clock can shorten or stretch the 10-minute window; an external attacker cannot write `sessionStorage` on this origin.
- **Fragment leakage:** `doneHtml` sends `Referrer-Policy: no-referrer`. `site/app.html` has `strict-origin-when-cross-origin`. Fragments are not included in `Referer`. On accept or reject, `history.replaceState` removes `#session=` from the current history entry. Residual: the token is briefly in the URL, in `data-session` on the no-store Worker HTML, and (on split-origin) in `done.js` before redirect. No Referer or history persistence was found after the IIFE runs.
- **Storage:** the session is stored only in `localStorage.sc_session` (same as password login). The marker holds a timestamp, not the token.
- **Replay after a successful split-origin return:** marker is consumed; hash is replaced. Good.
- **Same-origin / preview gap (S2-F1):** `DONE_JS` (`oauth.js:157`) writes `localStorage` and, when `dest.origin===location.origin`, redirects to `/app.html#account` **without** a hash and **without** clearing `sc_oauth_pending`. `consumeOauthSession` then no-ops, so the marker stays for up to 10 minutes after a *successful* preview login. The same leftover exists on either origin if the user starts Google and then abandons it. During that window a crafted `#session=` in **that same tab** is accepted. Cold-tab INT-1 is still blocked.

`validateReturnUrl` closes the open-redirect that would otherwise dump `#session=` onto a foreign site. `isCallbackOriginAllowed` (`oauth.js:100–121`) treats any `*.workers.dev` *request* origin as allowed so this Worker can use its own `workers.dev` host as `redirect_uri`. That is not “any workers.dev app can be the callback”; the request must already have been routed to this Worker. Info only.

---

## C3 — adapted SEC-27 block

**Still proves the behaviour**, with an honest split.

`phase1-claim-oauth-regressions.mjs:82–108`: (a) now asserts MIG-01 — a provider-only claim is `409 claim-oauth-only`, L1 is not retired, the key still works. That is not a SEC-27 proof, and it is not sold as one. (b) seeds a pre-fix record that still has `kh` *and* `retiredInto`, then asserts `401` on `/account/me` and `/doc/draft`. That is the right check for leftover F-05 rows.

The same leftover-`kh` shape is also tested in `accounts.mjs` check 20 (`:320–332`). The defence itself is `docs.js` `auth()` (`:36`): `if (!acct || !acct.kh || acct.retiredInto) return null`. Today's `claim()` already `delete`s `kh` when it retires (`accounts.js:467`); (b) is defence-in-depth for old rows. Password-account claim still retires a key (accounts check 6). 10/10 and 42/42 passed on both Nodes.

---

## C7 — PayPal-route Retry-After hunks

**Confirmed: zero payment-route diffs vs `f4f1231`.** The `/account/paypal-order`, `/account/paypal-capture`, and `/account/paypal-sub` 429 lines are byte-identical to `f4f1231` (`index.js:298–299`; still `json(..., 429, h)` with no `Retry-After`). `/ipn` and `/paypal-webhook` are unchanged and still run *before* the `/doc/`+`/account/` guard block (`:235–236`). No `paypal*`, `billing*`, `email-adapter*`, or pricing/Lifetime file is in the candidate. `site/app.js` only changes the OAuth start / `#session=` hand-off.

---

## SEC-30 behaviour change

**What changed (Implemented, Tested locally).** In `oauth.js` `linkIdentity` (`:401–417`), a *cold* OAuth sign-in whose verified email already belongs to an account (`emailVerified || acct.ph`) now links the provider, calls `clearPasswordFields` (`accounts.js:280–285`), sets `emailVerified`, and `revokeAll`s sessions. Signed-in linking (`:383–399`) still keeps the password. Tests: `oauth.mjs` (unverified attacker password dropped; verified password account: `hasPassword === false`, old session 401, password login fails).

**Regression risk (S2-F2).** A user who later uses Google on an existing password account loses password login and every other session. `forgot()` (`accounts.js:345`) only issues a reset when `acct.ph` is present, so they cannot set a new password by mail; they are Google-only until some other set-password path exists. That is the intended SEC-30 takeover defence (attacker-set password cannot survive) and a recovery gap if Google is later lost. Residual KV last-write race (password cleared, `revokeAll` not yet applied) is the same class already disclosed for sessions.

---

## `ratelimit.js` and `request-guard.js`

**Identify-first (Inspected + Tested locally).** `index.js:247–260`: a Bearer is resolved *before* the soft `af:` 8/min bucket; a hard `afh:` ceiling (60/min, peek via `over()`) still bounds lookup cost. Authenticated traffic then uses `da:<id>` (120); anonymous uses `d:` at **`DOC_LIMITS.anonPerIp` 60/min**. The per-IP `dip:` ceiling stays 300. Sign links (`/doc/get` GET, `/doc/sign` POST, etc.) are under this block but are not CSRF-guarded.

**60/min ceiling:** the anonymous `/doc/*` and `/account/*` cap is still 60/min. Not raised.

**GIFT_LOCK only, no new bindings.** Shared login (10 / 15 min per email) and forgot (3 / hour per email) use `env.GIFT_LOCK.idFromName('rl:login|forgot:…')` and the existing `use`/`unuse` ops. Wrangler files are unchanged (`preview/wrangler.preview.jsonc`, `worker/wrangler.toml.example` still expose only `PAYMENTS` + `GIFT_LOCK` + assets). Optional `WORKER_ORIGIN` / `API_ORIGIN` reads are not new bindings. Fail-soft: if the DO is down, an in-memory fallback is used (`ratelimit.js:108–139`, `SC_TEST_FAULT=rl-shared-down` in tests). `guardLogin` refunds the slot only on HTTP 200; unverified login is a generic 401 (`accounts.js:196–203`) and keeps the slot (and may still resend confirm mail under the 5/h KV cap).

**Origin / Content-Type 403/415 (`request-guard.js`).** Applied only to `CSRF_GUARDED_ROUTES` = `/account/new`, `/account/register`, `/account/forgot` (`index.js:261–262`). Allowed Origin: `SITE_ORIGIN`, or `OAUTH_ALLOWED_ORIGINS` (https only), or *absent* Origin (non-browser). `Origin: null` is refused. Body must be `application/json` (charset suffix accepted) or a truly empty POST with no Content-Type.

Legitimate flows not broken (tests in `ratelimit-shared.mjs` C7–C19, plus the rest of the fast/browser matrix):

- Sign links: not in the CSRF list (GET `/doc/get`, POST `/doc/sign`).
- OAuth callback (GET or Apple `form_post`): not in the list; routed normally after identify/limit.
- `/ipn` and `/paypal-webhook`: handled before this block.
- GET (`/account/oauth/providers`, `done.js`, doc reads): guards are POST-only.
- Site `api()` JSON POSTs, preview origin, no-Origin clients, and bodiless `/account/new` from the site origin: covered and passing.

---

## Boundary compliance

**PASS (Inspected).** Cached paths are the 24 listed in `CANDIDATE.md` (docs, `scripts/test-all.mjs`, `site/app.js`, worker src/tests including the two new modules). `git diff f4f1231 -- wrangler*` is empty. No new Durable Object or KV binding. No PayPal / Gemini / email / pricing / Lifetime source changes. C7 payment-route lines restored. `docs.js` only adds `retiredInto` in `auth()` and `Retry-After` on new-account / pdf / status 429s.

---

## Docs and evidence labels

**No false completion claims found** in the candidate's Phase 1 doc updates. Ledger, gap register, implementation report, contract, and security review use t339u §7 labels and cap themselves at **Tested locally**. Stage 2 was correctly marked PENDING. Nothing is marked ACCEPTED, Deployed, Tested in CI, Verified in the live preview, or production-ready. Integrator F1/F2/F3/F4/F5 self-status matches what I independently confirmed.

---

## Stage 2 findings

**S2-F1 — Low.** `site/app.js:403–414` and `oauth.js:157` (`DONE_JS`). The C9 `#session=` guard has no automated test. On same-origin (preview) success, `done.js` never presents `#session=` and never clears `sc_oauth_pending`, so the starting tab remains open to a crafted `#session=` for up to 10 minutes after a successful Google login; the same leftover applies if the user starts Google and then cancels. **Repro (code-read, not executed in a browser):** same-origin app, click Google, complete (or abandon) sign-in, then in that same tab open `/app.html#session=v2s.<id>.<secret>` within 10 minutes — `consumeOauthSession` will store it. A cold tab still rejects the link. Split-origin *success* consumes the marker as designed.

**S2-F2 — Low.** `accounts.js:345` (`forgot`) together with `oauth.js:411–416` (SEC-30). After a cold Google link, `acct.ph` is gone, so forgot-password mail is not issued and there is no remaining password recovery. **Repro (covered by `oauth.mjs` + source):** register + verify, cold Google with the same verified email, `hasPassword === false` and password login 401; `forgot()` will not mint a reset because `!acct.ph`. Intentional takeover defence; recovery gap if Google is later lost.

**S2-F3 — Low.** Stage 1 F2 remains: SEC-07 is still not browser-verified on a guarded preview. Offline `done.js` tests only. No new repro beyond the Stage 1 gap.

**S2-F4 — Low.** Stage 1 F4 remains: `accounts.js:427–431` `ownsData` still trusts `acct.pro` or a single `adoc:` index key. A document missing from that index would not trigger `claim-would-strand`.

No High findings in this Stage 2 review. Residual info: `isCallbackOriginAllowed` allows any `*.workers.dev` request hostname; only hosts already routed to this Worker can hit it.

---

## Authorised-scope / unauthorised-change check

**PASS.** All 24 candidate paths are inside the Phase 1 scope (docs, worker auth/session/rate-limit/request-guard, site OAuth hand-off, tests, `test-all.mjs`). No wrangler, secret, payment-core, email-adapter, or pricing change. I wrote only `docs/V2_PHASE1_INSPECTOR_REPORT.md` inside the candidate tree (and an identical copy under `signedchange-reports/phase1-team/inspector/stage2/`). No commit, push, deploy, or live call.

---

## Remaining / what I did not do

- Not done: real-browser split-origin F1 / C9; real-provider OAuth; hosted KV/DO; CI; live preview; any production or preview deploy.
- Still outstanding from earlier phases: SEC-09/10/13/14/15/22/23/31; MIG-02/03/04; ADM-M4 and ADM-L2..L5; D1 (provider copy on claim); DO-backed sessions for residual SEC-25/26 races.
- Inspector made no code patch.

Status of this Stage 2 review: **Inspected, Tested locally (fast + browser, both Node versions). Not Tested in CI. Not Deployed. Not Verified in the live preview. Not Accepted by the owner.**

---

# Integrator response to Stage 2 (t339u step 6)

Added by the Phase 1 integrator (Grok Bot, acting for the coordinator), 6 Dec 2026 (WAT). **SC Inspector's Stage 1 and Stage 2 text above is unchanged**, including the verdict. Label for Stage 2: **Independently reviewed (PASS WITH CONDITIONS)**. The fixes below are **Implemented / Tested locally, not re-reviewed** by the Inspector. Nothing is Tested in CI, Deployed, Verified in the live preview or Accepted by the owner.

| Stage 2 finding | Integrator response | Status |
|---|---|---|
| **S2-F1** (Low) `site/app.js` hand-off guard untested; same-origin success never consumed the pending marker; leftover marker after an abandoned sign-in | **Fixed.** (1) `consumeOauthSession` now reads **and removes** `sc_oauth_pending` on **every page load**, so the marker cannot outlive the load that follows sign-in (same-origin success, cancelled or abandoned sign-in, back button). (2) `done.js` also clears the marker itself on the same-origin success path (`oauth.js` `DONE_JS`). (3) **One-time value:** the starting tab generates 18 random bytes (`crypto.getRandomValues`), stores `{t, n}` in `sessionStorage`, and sends `n` to `/account/oauth/google/start?return=...&n=...`. The Worker validates `n` (`^[\w-]{16,64}$`, otherwise 400), stores it in the state row as `hn`, and `done.js` appends it to the cross-origin fragment as `#session=<token>&n=<n>`. The site accepts the fragment only if `n` equals the marker's `n` and the marker is under 10 minutes old; the marker is single use. A crafted link therefore needs a value that only the victim's tab knows. If `crypto.getRandomValues` or `sessionStorage` is unavailable the Google button does not start sign-in. (4) **Automated tests added:** browser suite `site/test/oauth-handoff-browser.mjs` (8 checks, real `app.js` in headless Chrome through the existing phase-d harness, registered in the browser group); `phase1-security` +3 checks (state row stores `hn`; malformed `n` refused; `done.js` clears the marker on the same-origin path and echoes `n` only cross-origin); `oauth.mjs` +1 check (completion page carries the start request's `n`, and a start without `n` carries none). Mutation check: removing the `n` comparison fails 4 of the 8 browser checks; removing the on-load marker removal fails 2. | **Implemented / Tested locally, not re-reviewed** |
| **S2-F2** (Low) SEC-30 leaves a Google-only account with no password-reset path | **Not changed.** Recovery policy is an owner product decision (boundary 16). Recorded as owner decision **O1 "Google-only account recovery after SEC-30"** in the implementation report §17 and as gap **GAP-REC-OAUTH-1** in the gap register. Options for the owner: (a) allow forgot to set a first password; (b) Google remains the only recovery path; (c) a support-assisted path. | **Deferred to owner** |
| **S2-F3** (Low) = Stage 1 F2: SEC-07 not browser-verified on a guarded preview | **Kept open.** Needs an owner-approved preview deploy of an exact candidate commit; owner: coordinator + owner approval; next phase: preview verification gate before any Phase 2 start. Listed in the gap register (GAP-SEC07-BROWSER) and report §6. | **Open** |
| **S2-F4** (Low) = Stage 1 F4: `ownsData` trusts `acct.pro` or a single `adoc:` key | **Kept open.** Owner: SC Gatekeeper (accounts.js) with SC Agreements (design §5.3); needs owner decision D7 (DO-serialise claim or accept); next phase: Phase 2. Listed under MIG-03 / Inspector F4 in the gap register and report §6. | **Superseded at closure (00264a1):** `ownsData` also reads the durable `used:` counter and fails closed (Implemented, Tested locally; the final Inspector review rates F4 "largely resolved", residual Info/Low: never-sent drafts whose `adoc:` row expired are not counted, and the D7 claim race remains). The original "Kept open" text above is the step-6 position. |
| Residual info: `isCallbackOriginAllowed` accepts any `*.workers.dev` request hostname | **Superseded at closure (00264a1):** `isCallbackOriginAllowed` no longer exists. `start` and `callback` share `isOAuthOriginAllowed` (`oauth.js:106`), without the `*.workers.dev` allowance. A split-origin deployment must list the Worker origin in `OAUTH_ALLOWED_ORIGINS` (final Inspector FI-3). Gap register: GAP-SEC29-WORKERS-DEV. | Closed by L3 (Tested locally), with a configuration dependency |

Still outstanding and unchanged: real-browser verification of the split-origin F1 / SEC-29 flow (including the one-time value), real provider, hosted KV/DO behaviour, CI, SC Inspector re-review of the S2-F1 change.

Re-run after the fixes (integrator, local; Miniflare + local headless Chrome; logs in `/workspace/signedchange-reports/phase1-team/integration/`): fast groups Node 24.22.1: 44/44 suites, 1201 checks pass, 0 fail; Node 22.23.5: 44/44 suites, 1201 checks pass, 0 fail. Browser group Node 24.22.1: 9/9 suites, 437 checks pass, 0 fail; Node 22.23.5: 9/9 suites, 437 checks pass, 0 fail. The Inspector's own reproduced figures above (1197 and 429) describe the candidate **before** these fixes.
