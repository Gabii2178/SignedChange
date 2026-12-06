# SignedChange V2: Phase 1 security closure review

- **Author:** SC Scout (Security Architect), 6 Dec 2026, 21:15–21:20 WAT.
- **Code reviewed:** branch `Gabii2178-patch-1` at `ee8607f6f0035a32cc0d57da7c223b4846a6221e` (read-only checkout `<read-only ee8607f checkout>`). Tests ran on a copy, `<box-scratch>/scout-scratch`.
- **Kind of document:** a report only. No code was changed, committed, pushed or deployed. Nothing touched Cloudflare, PayPal, Gemini, email or a live account.
- **Line numbers:** every `file:line` is at ee8607f, under `worker/src/` unless another path is given.

**Evidence labels:**
- **Inspected:** code read only.
- **Tested locally:** Miniflare or local headless Chrome on this box.
- **Mock:** an in-memory KV mock.

Nothing below was tested on hosted Workers KV, on the preview, in a real browser against Google, or in CI. **No status here is ACCEPTED.**

## 1. Verdict per item

The status column uses the coordinator's terms: Implemented / Tested / Partial / Open.

| Item | Status | Code evidence | Test evidence (all pass locally) | Residual |
|---|---|---|---|---|
| **SEC-30** cold OAuth linking clears the password | **Implemented, Tested (local). Lockout risk, see §2 L1** | `oauth.js:406-423`: a cold link to the email holder when `emailVerified \|\| ph`; `clearPasswordFields` (`accounts.js:280-286`); `revokeAll` (`oauth.js:421`) | `oauth.mjs` "5 SEC-30 Google takes over an unverified password account…" (:250) and "5 SEC-30 a cold Google link invalidates the password and existing sessions" (:265); `phase1-claim-oauth-regressions.mjs` SEC-30 checks (:78-79). My earlier pre-hijack proof (F-pre) is **no longer reproduced** (the attacker's login gets 401) | A legitimate password customer loses the password permanently (§2 L1) |
| **SEC-24 / MIG-01** legacy claim | **Implemented (interim), Tested (local). Partial** | `accounts.js:453`: 409 `claim-oauth-only` when the signed-in account has no `ph` and the ids differ; `kh` kept. `accounts.js:454-468` still copies only the password fields and does not move `acct.oauth` | `accounts.mjs` "17 MIG-01 an OAuth-only account cannot claim a key (409, nothing moved)" (:254); `phase1-claim-oauth-regressions.mjs` SEC-24 (:59-64). My earlier F-01 is **no longer reproduced** (claim 409, key 200, Google 200) | (a) The provider link is not carried over: a password+Google account that claims a key **loses Google sign-in** (§2 L2, confirmed locally). (b) A provider-only customer has no way to merge (owner decision D1) |
| **SEC-25** revocation vs renewal | **Implemented, Tested (local and mock)** | `sessrev:<id>` marker (`accounts.js:264-277`), which renewal never writes; re-read before renewal (`:302-311`) | `accounts.mjs` "18 SEC-25 …stays revoked" (:276); `phase1-session-race-regressions.mjs` SEC-25 (:45-64). My earlier F-03 is **no longer reproduced** (fresh read gives null) | A stale or negatively cached `sessrev:` read can let a revoked token through for about 60 s per location (bounded, no longer permanent). Hosted KV not tested |
| **SEC-26** index concurrency | **Implemented, Tested (local and mock). Partial (by design)** | `addToSessionIndex` re-read and merge (`accounts.js:237-247`); `revokeAll` sets `acct.sva` (`:372-383`); `readSession` refuses sessions where `created <= sva` (`:314-316`) | `accounts.mjs` "18 SEC-26 a session dropped from the index still dies on password reset" (:295); `phase1-session-race-regressions.mjs` SEC-26 mock and black-box (:81-110). My earlier F-04 is **no longer reproduced** | (a) The index can still drop an id, so `/account/sessions` may not list a live session. (b) `sva` is a read-modify-write of `acct:<id>`, so a concurrent writer of the account record can erase it (Inspected, not reproduced) |
| **SEC-27** retired bearer key | **Implemented, Tested (local)** | `docs.js:36` refuses `retiredInto`; claim deletes `current.kh` (`accounts.js:467`) | `accounts.mjs` "20 SEC-27 …" (:332); `phase1-claim-oauth-regressions.mjs` SEC-27 (:96-104). My earlier F-05 is **no longer reproduced** | None found |
| **SEC-28** Origin and Content-Type | **Implemented, Tested (local)** | `request-guard.js:42-50` (403 for a foreign or `null` Origin; 415 for a non-JSON body); wired at `index.js:262`. Covers `/account/new`, `/register`, `/forgot` only | `phase1-claim-oauth-regressions.mjs` SEC-28 (:117-121, including the control "the real site origin with application/json still works"); `ratelimit-shared.mjs` C1-C19. My earlier F-08 is **no longer reproduced** (403/403) | Other origins are refused (§2 L4). `/account/reset`, `/verify`, `/login` and `/redeem` are not guarded; they need a token or credential, so this is Info |
| **SEC-29** OAuth hand-off, including S2-F1 | **Implemented, Tested (local). Partial for the split-origin layout** | Top-level start with an allow-listed `return` (`oauth.js:114-131`, `203-226`); `doneHtml` and `DONE_JS` (`:151-160`) set the session fragment plus `n` only for a cross-origin return; site marker and nonce (`site/app.js:403`, `412-421`): read-and-remove on every load, `pend.n===m[2]`, 10-minute window | `phase1-security.mjs` F1 and S2-F1 checks (start, `hn` stored, malformed `n` 400, open redirect 400, query/path 400, foreign origin 401, `DONE_JS` content); `site/test/oauth-handoff-browser.mjs`, **8/8 in local headless Chrome** (crafted link refused, wrong/replayed `n` refused, single use) | **The split-origin callback is refused unless `OAUTH_ALLOWED_ORIGINS` lists the Worker origin** (§2 L3, confirmed locally). The `*.workers.dev` allowance in `start` (`oauth.js:100-112`) is not mirrored in `callback` (`:457`). No real Google run |
| **SEC-14** single-use tokens | **Open** (unchanged) | verify reads, then writes, then deletes (`accounts.js:325-331`); reset writes the password before deleting the token (`:359-366`); OAuth state delete-then-validate (`oauth.js:451-452`) | None specific | Parallel use of one verify/reset token within the KV window can succeed twice. Needs a Durable Object if the owner judges it material |

`site/done.js` does **not exist** in ee8607f. The completion script is served by the Worker at `/account/oauth/done.js` (`oauth.js:159-162`). The S2-F1 client half is in `site/app.js` only.

## 2. Lockout risks (customer-facing)

| # | Risk | Proof | Who is affected | Severity |
|---|---|---|---|---|
| **L1** | **Cold Google sign-in permanently removes an existing customer's password.** All other devices are signed out. Password login then answers the generic 401. `/account/forgot` sends **no reset mail**, because it requires `acct.ph` (`accounts.js:345`). Google becomes the only way in; if the customer loses that Google account, they are locked out. | Confirmed locally (`closure-proof.mjs` L1): login 200 → Google 200 → password 401; the other-device session 401; reset mails 0; `hasPassword:false` | Every verified password customer whose Google email matches and who clicks "Sign in with Google" while signed out | **Medium (lockout)** |
| **L2** | A password account that also linked Google, after claiming a legacy key, can no longer sign in with Google. The provider mapping stays on the retired record (`oauth.js:384-385`). The password still works. | Confirmed locally (L2): link 200, claim 200, Google 401, password 200 | Customers who linked Google, then claim an old key | Low |
| **L3** | Split-origin production layout (site ≠ Worker): `start` accepts `*.workers.dev`, but `callback` refuses the Worker origin (`oauth.js:457`) unless it is in `OAUTH_ALLOWED_ORIGINS`. Every Google sign-in then fails closed. | Confirmed locally (S1): without the allow-list, the callback returns 401 and no token exchange is attempted; with it listed, the exchange is attempted (mocked) | Any deployment that has not set `OAUTH_ALLOWED_ORIGINS` | Low (fails closed, configuration) |
| **L4** | The Origin guard refuses `/account/register`, `/forgot` and `/new` from any origin other than `SITE_ORIGIN` or `OAUTH_ALLOWED_ORIGINS`, e.g. `www.` or the legacy surge.sh site. | Confirmed locally (O1): with `SITE_ORIGIN=https://signedchange.com`, `www.` → 403 and surge.sh → 403; same-site JSON, JSON with `charset` and no-Origin → 200 | Users on a second site origin. `cors()` already made those responses unreadable, so this mainly ends silent side effects | Low (configuration) |
| L5 | The per-email login throttle (10 attempts per 15 min, counted before the password check, `ratelimit.js:146-157`) lets anyone block password login for a chosen email for up to 15 min. Google sign-in is unaffected. | Inspected (documented owner trade-off) | Any email | Low |
| L6 | A provider-only account gets 409 `claim-oauth-only` and cannot merge its legacy key. **Not a lockout:** the key keeps working. | Confirmed locally (L3 in the script): 409, key 200 | Google-first customers who hold an old key | Info |
| L7 | `readSession` refuses `created <= sva` (`accounts.js:316`), so a session created in the same millisecond as a revoke-all would be refused. This matters on the cold-link path (revokeAll, then createSession, `oauth.js:421,475`). | Inspected only; the local runs succeed | Theoretical | Info |

**Revoked sessions and retired keys** behaved as intended in every local run. No legitimate session or key was refused unexpectedly.

## 3. Re-run of earlier scratch proofs

Commands (logs in `evidence/` next to this file):

```
cd <box-scratch>/scout-scratch && node scripts/test-all.mjs --group worker --json evidence/worker-node24.json
  -> Node 24.22.1: Suites 30/30, Checks 830 pass, 0 fail
PATH=<node22>/bin:$PATH node scripts/test-all.mjs --group worker --no-build --json evidence/worker-node22.json
  -> Node 22.23.5: Suites 30/30, Checks 830 pass, 0 fail
node scripts/test-all.mjs --only oauth-handoff-browser --no-build
  -> Node 24: 1/1 suite, 8 pass, 0 fail (local headless Chrome)
cd worker && node scratch/proof-http.mjs          -> 0/4 reproduced on Node 24 and 22 (F-01, F-05, F-08, F-pre fixed)
node scratch/proof-sessions.mjs (accounts.js re-bundled from ee8607f)
                                                  -> 0/2 reproduced on Node 24 and 22 (F-03, F-04 fixed against the mock)
cd worker && node scratch/closure-proof.mjs       -> 5/5 confirmed on Node 24 and 22 (L1, L2, L3-claim, S1, O1)
```

New suites included in the 30:
- `phase1-claim-oauth-regressions` 10/10
- `phase1-session-race-regressions` 7/7
- `ratelimit-shared` 85/85
- `phase1-testing-gaps` 60/60
- `phase1-testing-defects` 7/7
- `phase1-security` 41/41, `accounts` 42/42, `oauth` 51/51

## 4. Stale or contradictory claims in `docs/V2_PHASE1_SECURITY_REVIEW.md` (ee8607f)

1. **The integration annotation is stale.** Line 11 says the candidate is in `<old integration tree>` and is "uncommitted, not pushed". It is now commit ee8607f.
2. **The document has two contradictory status tables.**
   - The annotation (lines 13-38) marks SEC-24 to SEC-30 Implemented and Tested locally.
   - Scout's original summary (lines 72-100), the counts (102-109) and the detail sections still say NOT STARTED, "Open at f4f1231: High 1 (SEC-24)", and cite f4f1231 line numbers.
   - Suggested fix: add a banner saying the body is the f4f1231 snapshot and this closure review supersedes its statuses.
3. **The SEC-29 row is out of date.**
   - It says "app.js change Inspected only". `site/test/oauth-handoff-browser.mjs` now exercises it (8/8, local Chrome).
   - It leaves out the split-origin callback allow-list requirement (L3).
4. **The SEC-30 row omits a consequence.** It does not say the cleared password cannot be restored by forgot-password (L1).
5. **The SEC-24 row omits a residual.** It does not mention that password+Google accounts lose Google sign-in on claim (L2).
6. **References to `site/done.js`** (in the coordinator brief for S2-F1) point to a file that does not exist. The completion script is `oauth.js` `DONE_JS`.
7. **Vocabulary is mixed.** The annotation uses "Tested locally" and "Open"; the body uses TESTED and NOT STARTED. Neither uses ACCEPTED, which is correct.

## 5. Recommended code fixes (no owner decision needed)

| # | File / function | Change | Why |
|---|---|---|---|
| C1 | `oauth.js` `callback` (`:457`) and `start` (`:218`) | Use one origin predicate for both: the explicit `WORKER_ORIGIN` / `API_ORIGIN` plus `allowedOrigins`. Drop the blanket `host.endsWith('.workers.dev')` allowance (`:104`). | Today `start` accepts what `callback` refuses (L3). The blanket allowance admits any workers.dev hostname the Worker is reachable on. |
| C2 | Deploy check (`preview/check-preview-env.mjs` or a prod equivalent) | Fail when Google is configured, the site origin differs from the Worker origin, and `OAUTH_ALLOWED_ORIGINS` does not list the Worker origin. | Stops a silent Google sign-in outage (L3). |
| C3 | `oauth.js` `linkIdentity` (`:412-421`) | Treat unverified holders (attacker pre-registration) and verified holders differently. For a **verified** password holder, either (a) refuse the cold link with a "sign in with your password, then link Google" message, or (b) keep clearing the password but let `forgot` issue a reset when the account has an email and no `ph`. | Closes the L1 lockout while keeping the SEC-30 fix for unverified accounts. (a) or (b) is a policy choice, see P1. |
| C4 | `accounts.js` `claim` (`:454-468`) | When retiring the signed-in account, merge `current.oauth` into `old.oauth` and repoint each `oauth:<p>:<sub>` to `legacy.id`. | Fixes L2 and is the technical half of D1. It needs owner sign-off only if D1 is still undecided. |
| C5 | `accounts.js` `verify` / `reset` (`:325-331`, `:359-366`) | Delete the token key **before** applying the change, and ignore the result if the delete fails. Better: spend the token through the `GIFT_LOCK` Durable Object `claim` op. | Narrows SEC-14 (double use under concurrency). |
| C6 | `accounts.js` `revokeAll` / `readSession` (`:372-376`, `:316`) | Store `sva` in its own key (`sva:<acct>`) instead of inside `acct:<id>`, and compare with `<`, with the session created strictly after. | Keeps a concurrent account write from erasing `sva` (SEC-26 residual) and removes the same-millisecond edge (L7). |

## 6. Policy items that need owner approval (not code fixes)

- **P1 (L1):** should a cold Google sign-in to a verified password account (a) be refused until the user links from a signed-in session, or (b) be allowed to clear the password, with reset re-enabled? It currently clears the password with no way to restore it.
- **P2 (D1, L6):** allow provider-only accounts to claim legacy keys by moving the provider link (C4)?
- **P3 (L4):** list every legitimate site origin (`www.`, legacy surge.sh, preview) in `SITE_ORIGIN` / `OAUTH_ALLOWED_ORIGINS`. These are environment settings and need approval to change.
- **P4 (L5):** keep the 10-per-15-minute per-email login throttle, given that it can be used to block a user's password login?
- **P5 (SEC-14, SEC-25 and SEC-26 residuals):** accept the KV-window residuals, or fund a session/token Durable Object in Phase 2?

## 7. Not covered

- Hosted KV timing.
- A real Google or other provider run.
- Preview and production configuration values; I did not read them.
- Payments, ops internals, and SEC-09/10/11/31 beyond their status in the existing review.

## Integrator note (Phase 1 closure, 6 Dec 2026, WAT)

Added by the closure integrator (Grok Bot). The author's text above is unchanged except that absolute box paths were replaced with placeholders. Each recommendation was checked against the code before acting. "Closure commit" means the commit made from the closure candidate (commit `00264a12ba2434e271684d2a9a3b33ffcf03b2bf`; CI run 47702507158 failed on two test-stability issues, see `docs/V2_PHASE1_FINAL_TEST_REPORT.md`; the follow-up commit `20d8839` passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`)). Evidence: Tested locally (Miniflare / local headless Chrome, Node 22.23.5 and 24.22.1). CI on the closure commit failed for test stability (not a code regression); no real Google, no preview deploy, no owner acceptance.

| Item | Outcome | Where (closure commit `00264a1`) | Evidence |
|---|---|---|---|
| C1 (L3) one origin predicate for OAuth start and callback | **Implemented.** `isOAuthOriginAllowed` (`oauth.js:106`) is used by `start` and `callback`. It allows exactly the set `callback` already enforced (`SITE_ORIGIN`, `OAUTH_ALLOWED_ORIGINS`, fixture hosts). The blanket `*.workers.dev` allowance and the `WORKER_ORIGIN`/`API_ORIGIN` reads were removed from `start`; no origin is newly allowed. A split-origin deployment must list the Worker origin in `OAUTH_ALLOWED_ORIGINS`. That was already required for the callback, so no working flow is removed. | `oauth.js` | `phase1-closure-regressions.mjs` L3 (3 checks; 2 fail at ee8607f). `phase1-security.mjs` F1 checks now set `OAUTH_ALLOWED_ORIGINS` to the Worker origin (test adapted, not dropped) |
| C2 deploy check | **Deferred** (deploy tooling and origin configuration need the owner). | `V2_PHASE1_OWNER_DECISIONS.md`, configuration items | none |
| C3 / P1 (L1) cold-link policy | **Deferred to owner** as B1. Only the audit gap was fixed: the cold auto-link writes `oauth-autolink` with `passwordCleared` / `sessionsRevoked`, and a signed-in link writes `oauth-link` (`oauth.js:421`, `:400`). | `oauth.js`, `accounts.js` `audit` (optional non-secret detail) | closure-regressions AUD (4 checks; 3 fail at ee8607f) |
| C4 / P2 (L2, L6) provider identity on claim | **Deferred to owner** as D1. | — | — |
| C5 / SEC-14 single-use tokens | **Implemented.** `verify` and `reset` spend the token atomically on the existing `GIFT_LOCK` DO (`spendOnce`, op `use` limit 1, name `spent:<prefix><hash>`) and delete the KV row **before** changing the account. If the DO is unreachable, the token is refused (fail closed). | `accounts.js` `verify`/`reset`; `docs.js` `spendOnce` | closure-regressions TOK (9 checks). Note: the black-box parallel race does **not** reproduce on local Miniflare even at ee8607f (local KV is consistent), so the failing-before proof is a KV-window model (Mock: token row still readable after delete). Hosted KV not tested |
| C6 `sva` in its own key | **Deferred** (changes the session data layout and adds a read per request; grouped with P5). | OWNER_DECISIONS configuration items | — |
| P3 / L4 origins, P4 / L5 throttle, P5 residuals | **Deferred to owner** (L3/L4 configuration, L1, Phase 2 DO). | OWNER_DECISIONS | — |
| §4 stale claims in `V2_PHASE1_SECURITY_REVIEW.md` | **Corrected** with a closure banner at the top of that file. The body stays as the f4f1231 snapshot. | `docs/V2_PHASE1_SECURITY_REVIEW.md` | — |

Disputed: none of Scout's findings. Clarification: the `/account/oauth/done.js` route exists. It is served from the `DONE_JS` constant in `oauth.js`. There is no `site/done.js` file. References to "done.js" in the docs mean that route.

The final inspector review of `00264a1`, `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`, is delivered: PASS WITH CONDITIONS.
