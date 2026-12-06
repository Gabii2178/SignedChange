# SignedChange V2: Phase 1 security review (revised)

> **Closure correction (Phase 1 closure integrator, 6 Dec 2026, WAT).** The Phase 1 integration candidate described in this file is commit `ee8607f6f0035a32cc0d57da7c223b4846a6221e` on `Gabii2178-patch-1`. It is **pushed**, and GitHub Actions run 47600768734 passed on it. Statements below that the candidate is "uncommitted", "staged" or "not pushed" are historical. Where this banner and the body disagree, this banner and the closure reports (`docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md`, `_AUTH_RECOVERY_CLOSURE.md`, `_RATE_LIMIT_CLOSURE.md`, `_DATA_CLOSURE.md`, `_FINAL_TEST_REPORT.md`) take precedence. No status in this file is ACCEPTED.

**Two status tables.** The integration annotation below supersedes Scout's original summary, the counts and the detail sections. Those parts are the **f4f1231 snapshot** (for example "NOT STARTED" and "Open at f4f1231: High 1 (SEC-24)"), and their line numbers are at f4f1231. Vocabulary: "Tested locally" in the annotation corresponds to TESTED in the body; neither means ACCEPTED. Current per-item verdicts are in `docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md` §1. Corrections to specific rows:
- **SEC-29:** the `site/app.js` hand-off is no longer "Inspected only". `site/test/oauth-handoff-browser.mjs` exercises it (8 checks; local headless Chrome only). Split-origin residual (Scout L3): the callback needs the Worker origin in `OAUTH_ALLOWED_ORIGINS`. Since the closure candidate, `start` applies the same rule and fails closed.
- **SEC-30:** a cleared password **cannot be restored** through forgot-password, because `forgot` requires a password hash (Scout L1). This is a lockout risk and is owner decision B1/O1.
- **SEC-24:** a password+Google account that claims a key **loses Google sign-in** (Scout L2, owner decision D1).
- **SEC-14:** Open at ee8607f. In the closure candidate it is Implemented and Tested locally (atomic DO spend; KV-window mock plus Miniflare). Hosted KV is not tested.
- **GAP-SEC29-WORKERS-DEV:** the blanket `*.workers.dev` start allowance is removed in the closure candidate.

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

- **Revision:** independent revision by SC Scout (Minibot 1, Security Architect), 6 Dec 2026 (WAT).
- **Code reviewed:** branch `Gabii2178-patch-1` at `f4f1231a2a7de947cabd158c2993507e8b65ed32`.
- **Previous revision:** the implementer's own review by Grok Bot (`docs/V2_PHASE1_SECURITY_REVIEW.md` at f4f1231). It cited code at the baseline `9a8088f`.
- **Line numbers:** every `file:line` below is at **f4f1231**, under `worker/src/` unless another path is given.
- **SC Inspector's independent review:** still PENDING. This revision does not replace it.

## Integration annotation: final status of each finding (Phase 1 integration, 6 Dec 2026, WAT)

Added by the Phase 1 integrator (Grok Bot, acting for the coordinator) on the integration candidate in `/workspace/p1-integration` (base `f4f1231`; at that time uncommitted, not pushed [closure correction: now commit ee8607f, pushed; CI run 47600768734 passed]). Scout's text below is unchanged; its `file:line` references stay at f4f1231. Evidence labels follow t339u §7: **Inspected** (code read), **Implemented** (code in the candidate), **Tested locally** (Miniflare / local Chrome on this box, Node 24.22.1 and Node 22.23.5). Nothing here is tested in CI, independently reviewed at stage 2, deployed, verified on the live preview, or accepted by the owner.

| ID | Sev | Final status in the candidate | Where (candidate) | Test evidence (local) |
|---|---|---|---|---|
| SEC-24 / MIG-01 | High | **Implemented (interim), Tested locally.** A provider-only (no `ph`) session cannot claim a key: `409 claim-oauth-only`, nothing moved, `kh` kept. Copying the provider link on claim (owner decision D1) is **not** done. | accounts.js `claim` | accounts.mjs check 17; phase1-claim-oauth-regressions SEC-24 |
| SEC-01 | High | Tested locally (f4f1231, unchanged) | docs.js `canReadDoc` | phase1-security, phase1-testing-gaps OWN-3/6 |
| SEC-07 | High | Tested locally offline; **not browser-verified on the preview** | oauth.js `doneHtml`/`DONE_JS` | oauth.mjs, phase1-security |
| SEC-30 | Medium | **Implemented, Tested locally. Behaviour change:** a *cold* OAuth sign-in to an existing password account with the same email (verified or not) links the provider, clears the password fields and revokes every session. Signed-in linking keeps the password. | oauth.js `linkIdentity`; accounts.js `clearPasswordFields`, `revokeAll` | oauth.mjs SEC-30; phase1-claim-oauth-regressions SEC-30 |
| SEC-25 | Medium | Implemented, Tested locally. `sessrev:` marker + re-read before a renewal write. Residual one-request window on hosted KV (documented). | accounts.js `markSessionRevoked`, `sessionRevoked`, `readSession` | accounts.mjs 18; phase1-session-race-regressions |
| SEC-26 | Medium | Implemented, Tested locally. Index re-read/merge + `acct.sva` on revoke-all. Residual index race without a DO (documented). | accounts.js `addToSessionIndex`, `trimSessionIndex`, `revokeAll` | accounts.mjs 18; phase1-session-race-regressions |
| SEC-02 | Medium | Tested locally (sequential); concurrency covered by SEC-26 | accounts.js | phase1-security |
| SEC-04 | Medium | Tested locally (refusal paths now prove the bind check: token exchange mock never called, Inspector F3). Real-provider success path not run. | oauth.js, oauth-bind.mjs | phase1-security F3 |
| SEC-06 | Medium | Tested locally; `adoc:` reliance (MIG-03 / Inspector F4) **open** | accounts.js `ownsData` | phase1-security |
| SEC-09 | Medium | Open (B5 contract only, Phase 2/4) | — | — |
| SEC-10 | Medium | Open (owner decision D3) | — | — |
| SEC-11 | Medium | **Partly implemented, Tested locally:** per-email login throttle (10 / 15 min) and forgot throttle (3 / h) counted globally in the existing `GIFT_LOCK` DO (`rl:` keys, no new binding); IPv6 /64 bucketing; expiry-first eviction instead of clear-all. All other per-IP limits remain per isolate. | ratelimit.js, index.js | ratelimit-shared A1-A12, B0-B15 |
| SEC-27 | Low | **Implemented, Tested locally.** `docs.js auth()` refuses a key whose record has `retiredInto`; claim also deletes `kh` on the retired record. | docs.js `auth`; accounts.js `claim` | accounts.mjs 20 (new, from Gatekeeper's proposal); phase1-claim-oauth-regressions SEC-27 |
| SEC-28 | Low | **Implemented, Tested locally.** `/account/new`, `/register`, `/forgot` refuse a foreign or `null` Origin (403) and a non-JSON Content-Type (415). | request-guard.js `guardUnauthPost`, index.js | ratelimit-shared C1-C19; phase1-claim-oauth-regressions SEC-28 |
| SEC-29 / Inspector F1 | Low (production blocker) | **Implemented, Tested locally (Miniflare only).** OAuth start is a top-level GET to the Worker with an allow-listed `return`; the Worker sets the bind cookie first-party and hands the session back as `#session=` to the allow-listed site. Integrator hardening: the site accepts `#session=` only in the tab that started sign-in within 10 minutes (`sessionStorage` marker), so a crafted link cannot sign a browser into another account. **Not verified in a real browser or on the production split-origin layout.** | oauth.js `start`, `validateReturnUrl`, `DONE_JS`; site/app.js | phase1-security F1 (server side); app.js change Inspected only |
| SEC-31 | Low | Open | — | — |
| SEC-03 / SEC-05 / SEC-08 | Low | Tested locally (f4f1231, unchanged) | accounts.js, index.js | phase1-security |
| SEC-12 | Low | **Implemented, Tested locally.** Hashes carry `alg`/`iter`; legacy hashes are upgraded on login; new hashes use 100,000 iterations (hosted limit still unverified). | accounts.js `hashPassword`, `writePassword`, `hashNeedsUpgrade` | accounts.mjs |
| SEC-13 | Low | Open (the OAuth hand-off now also writes the session to `localStorage` on the site) | site/app.js | — |
| SEC-14 | Low | Open (single-use tokens on KV) | — | — |
| SEC-15 | Low | Open, deferred (payments excluded) | — | — |
| SEC-22 | Low | Open. Related fix: unverified login now answers the generic 401 and re-sends confirmation silently; confirm/reset mail capped at 5 per email per hour. | accounts.js `login`, `takeMailSlot` | accounts.mjs 2 |
| SEC-23 | Low | Open | — | — |
| SEC-16..21, SEC-32..34 | Info | No change | — | — |

Additional items integrated from SC Admin and SC Messenger (not SEC-numbered by Scout):

| ID | Sev | Final status | Where | Test evidence (local) |
|---|---|---|---|---|
| Admin H1 (no per-account login throttle) | High | Implemented, Tested locally (see SEC-11). **Owner trade-off:** anyone can lock an email out of login for up to 15 minutes. | ratelimit.js `guardLogin` | ratelimit-shared B5 |
| Admin H2 (reset-mail flooding) | High | Implemented, Tested locally | ratelimit.js `guardForgot` | ratelimit-shared |
| Admin M1 (verification resend loop) | Medium | Mitigated, Tested locally (login throttle + 5/h mail cap) | ratelimit.js, accounts.js | ratelimit-shared, accounts.mjs |
| Admin M2 / M3 (clear-all eviction, IPv6 per-address) | Medium | Implemented, Tested locally | ratelimit.js `createLimiter` | ratelimit-shared A2-A9 |
| Admin M4 (`/ipn`, `/paypal-webhook` unlimited) | Medium | Open (payments excluded) | — | — |
| Admin L1 (Access certs refetch storm) | Low | Implemented, Tested locally (30 s backoff) | ops/auth.js | ratelimit-shared A11-A12 |
| Admin L2-L5 | Low | Open | — | — |
| DEF-1 (non-object JSON body gives 500) | Low-Medium | Implemented twice (router guard and handler), Tested locally | request-guard.js `guardNullBody`; accounts.js `readJsonBody` | accounts.mjs 19; phase1-testing-defects |
| DEF-2 (bogus bearers lock out a shared IP) | Low-Medium | Implemented, Tested locally (lookup first; `afh:` 60/min hard ceiling) | index.js | ratelimit-shared D1-D5; phase1-testing-defects |

## Rules applied

- Each claim in the previous revision was checked against the code at f4f1231. The result is **Confirmed**, **Corrected** or **Confirmed with caveat**.
- New findings continue the numbering from SEC-24.
- Each finding has evidence, severity, impact, fix and a test that would prove the fix.
- **"Confirmed locally"** means reproduced by a scratch script under `/workspace/signedchange-reports/phase1-team/security-architect/scratch/`, run against a local Miniflare build of f4f1231 or an in-memory KV mock. Nothing was run against the preview or production.
- **"Unverified"** means code inspection only.

**Statuses:** TESTED, NOT STARTED and DEFERRED. TESTED means the fix is in f4f1231 and passes local tests. It is not deployed and not browser-verified. Nothing here is ACCEPTED.

**Severity scale** (unchanged from the previous revision):
- **High:** breaks a security or ownership guarantee, or locks real users out of their own data.
- **Medium:** exploitable, with a precondition.
- **Low:** defence in depth, or a narrow leak.
- **Info:** reviewed and acceptable.

## 1. Summary

| ID | Sev | Title | Status at f4f1231 | Verdict on previous revision |
|---|---|---|---|---|
| **SEC-24** | **High** | Legacy-key claim from an OAuth-only account locks the legacy account out | NOT STARTED | **New** (SEC-06's fix does not cover it) |
| SEC-01 | High | Session owners refused on own PDF/status | TESTED | Confirmed |
| SEC-07 | High | OAuth completion page blocked by CSP | TESTED | Confirmed (no browser run) |
| **SEC-30** | Medium | Pre-account takeover through OAuth auto-link by email | NOT STARTED | **New**; corrects SEC-18 |
| **SEC-25** | Medium | Revocation undone by sliding renewal | NOT STARTED | **New**; corrects SEC-14 |
| **SEC-26** | Medium | Concurrent logins drop a session from the index | NOT STARTED | **New**; caveat to SEC-02 |
| SEC-02 | Medium | Evicted sessions stayed alive | TESTED | Confirmed for sequential logins |
| SEC-04 | Medium | OAuth login CSRF | TESTED | Confirmed; same-origin caveat, see SEC-29 |
| SEC-06 | Medium | Claim strands the signed-in account's data | TESTED | Confirmed but incomplete, see SEC-24 |
| SEC-09 | Medium | Anonymous document creation | DEFERRED | Confirmed |
| SEC-10 | Medium | Legacy keys never expire | DEFERRED | Confirmed; see SEC-27 |
| SEC-11 | Medium | Per-isolate rate limits | NOT STARTED | Confirmed |
| **SEC-27** | Low | Retired account still authenticates with its legacy key | NOT STARTED | **New** |
| **SEC-28** | Low | Unauthenticated POSTs accept cross-site simple requests | NOT STARTED | **New**; corrects SEC-17 |
| **SEC-29** | Low | OAuth binding cookie needs app and API on one origin | NOT STARTED | **New** (unverified) |
| **SEC-31** | Low | Signing and view tokens in API query strings | NOT STARTED | **New** |
| SEC-03 | Low | No absolute session lifetime | TESTED | Confirmed |
| SEC-05 | Low | Login timing enumeration | TESTED | Confirmed |
| SEC-08 | Low | Unhandled exceptions returned HTML | TESTED | Confirmed |
| SEC-12 | Low | PBKDF2 at 100k iterations, no version field | NOT STARTED | Confirmed |
| SEC-13 | Low | Tokens in localStorage | NOT STARTED | Confirmed |
| SEC-14 | Low | KV eventual consistency of single-use tokens | NOT STARTED | Corrected (the revocation case is SEC-25) |
| SEC-15 | Low | paypal-sub exception text | DEFERRED | Confirmed (`paypal-rest.js:49`) |
| SEC-22 | Low | Register and forgot timing | NOT STARTED | Confirmed (not timed) |
| SEC-23 | Low | Length-only password policy | NOT STARTED | Confirmed |
| SEC-16 to SEC-21 | Info | Logging, CSRF/Origin, OAuth, Ops, webhooks, ownership | — | Confirmed, with the corrections below |
| **SEC-32 to SEC-34** | Info | Key reuse, no password change, revocation writes with no TTL | NOT STARTED | **New** |

**Counts (all 34 findings):** High 3, Medium 9, Low 13, Info 9.

**Open at f4f1231** (NOT STARTED or DEFERRED, Info excluded):
- High 1: SEC-24.
- Medium 6: SEC-09, SEC-10, SEC-11, SEC-25, SEC-26, SEC-30.
- Low 10.

The previous revision counted High 2, Medium 6, Low 9 and Info 6.

**Priority order:** see `vulnerability-register.md`.

## 2. Corrections to the previous revision

1. **SEC-06 is incomplete.**
   - The `ownsData` refusal (`accounts.js:284-288, 303`) protects the signed-in account's documents and Pro. It does not protect its credentials.
   - Claim copies only `email`, `ph` and `salt` (`accounts.js:304-307`) and deletes `kh` (`:309`).
   - OAuth links (`acct.oauth` and the `oauth:<provider>:<sub>` keys) stay on the retired account. See **SEC-24**.
   - `ownsData` uses `PAYMENTS.list`, which is eventually consistent, so a document created seconds before a claim can be missed.
2. **SEC-14 understates the revocation risk.**
   - The previous revision says KV staleness weakens revocation "for up to about 60 s".
   - In fact a renewal that reads the stale record writes it back without `revoked`, so the revocation is lost **permanently**. See **SEC-25**.
3. **SEC-02's guarantee holds only for sequential logins.**
   - The `sessix:` index is updated by an unguarded read-modify-write (`accounts.js:146-149`), so concurrent logins can leave a live session outside it. See **SEC-26**.
4. **SEC-17: "classic CSRF does not apply" is true only for authenticated routes.**
   - Unauthenticated state-changing POSTs accept cross-site `text/plain` requests and act on them. See **SEC-28**.
5. **SEC-18 leaves out one auto-link risk.**
   - Auto-linking by verified email (`oauth.js:361-371`) also links to password accounts whose password a third party chose before the email was verified. See **SEC-30**.
6. **SEC-04's same-origin assumption should be a deploy check, not a note.**
   - The production-shaped `site/app.js:5,148` calls a cross-origin API without `credentials:'include'`.
   - Only the preview build rewrites the API to the same origin (`preview/build-preview.mjs:28-29,76`). See **SEC-29**.
7. **SEC-10 needs an extra note.** `docs.js` `auth()` (32-42) does not check `retiredInto`. See **SEC-27**.
8. **Line references have moved since 9a8088f.** At f4f1231:
   - Login limiter: `index.js:273`.
   - Coordinator logs: `docs.js:655, 1089, 1092`.
   - OAuth email linking: `oauth.js:343-371`.
   - Callback: `oauth.js:388-426`.
   - `canReadDoc`: `docs.js:1207-1212`.
   - `pdfResponse` / `docStatus`: `docs.js:1309 / 1321`.
9. **Counts:** see section 1.

## 3. SEC-01..08 regression check

- **Result:** the eight fixes do what the previous revision says for the paths their tests cover.
- **Tests:**
  - `worker/test/phase1-security.mjs`: 27/27 on Node 22.23.5 and on Node 24.22.1.
  - Full `--group worker`: 25/25 suites, 637 checks, 0 failures on each Node version.
- **Functional regressions:** none observed.
- **Gaps in the fixes:**
  - SEC-02 under concurrency (SEC-26).
  - SEC-06 for credentials (SEC-24).
  - SEC-04 outside a same-origin deployment (SEC-29).
- **SEC-01:**
  - `index.js:265-266` passes `principal`.
  - When there is no bearer, `principal` is `null`, not `undefined`. `canReadDoc` then denies unless a view key matches (`docs.js:1211`).
  - `blockedAuth` returns early (`docs.js:47`), so only the router's `af:` bucket counts failures. No bypass found.
- **SEC-07:**
  - `done.js` is served as `text/javascript` with `nosniff` (`oauth.js:124-126`).
  - `preview-entry.js:29-33` keeps Content-Type and Set-Cookie when it adds headers.
  - Not browser-verified.
- **SEC-03:** a record with no parseable `created` is refused (`accounts.js:164-167`), which is fail-closed.
- **SEC-08:** the wrapper logs only `e.name` (`index.js:220`).

## 4. New findings in detail

### SEC-24 (High): claiming a legacy key from an OAuth-only account locks the legacy account out

**Evidence:**
- A Google-created account has `email` and `emailVerified` but no `ph` (`oauth.js:373-385`).
- `claim` (`accounts.js:290-329`) accepts it, because it needs only a verified email (`:293`). It then:
  - sets `old.ph = current.ph` (undefined) and `old.salt` (`:306-307`);
  - deletes `old.kh` (`:309`);
  - points the email at the legacy id (`:311`);
  - marks the Google account `retiredInto` (`:313`).
- `acct.oauth` and `oauth:google:<sub>` are not moved, so the next Google sign-in hits a retired holder and is rejected (`oauth.js:339-340`).
- `forgot` issues no token without `ph` (`accounts.js:208`), and password login has nothing to check against (`:130`).

**Proof (Confirmed locally):** `scratch/proof-http.mjs` F-01.
- Before the claim: the legacy key created a draft.
- The Google session's claim returned 200.
- After logout:
  - legacy key → 401;
  - same Google `sub` → 401;
  - password login → 401;
  - forgot-password → 0 reset mails recorded.
- The legacy record has no `ph`, no `kh` and no `oauth`.
- Logs: `evidence/proof-http-node22.log` and `evidence/proof-http-node24.log`.

**Impact:**
- The documented recovery path ("sign in with Google, then claim your old key") permanently strands the legacy account, its documents and its Pro entitlement as soon as the moving session ends: logout, the 14-day expiry or the 90-day cap.
- Only manual KV repair recovers it.
- Email+password accounts that also linked Google keep the password but lose Google sign-in.

**Fix (Gatekeeper, `accounts.js`):**
- Either refuse the claim with 409 when the signed-in account has no `ph`,
- or, in the same step:
  - merge `current.oauth` into `old.oauth`;
  - repoint every `oauth:<provider>:<sub>` key to `legacy.id`;
  - delete `kh` only after the legacy record has a working credential.

**Test:**
1. Google fixture sign-in, create a key, claim it, log out.
2. Sign in with the same `sub`.
3. Expect 200 for `legacy.id`, with the legacy draft listed in `/account/me`.
4. Also test the 409 path if the fix chooses refusal.

### SEC-30 (Medium): pre-account takeover through OAuth auto-link by email

**Evidence:**
- `register` (`accounts.js:104-121`) lets anyone create an unverified account for any email with a password they choose.
- `login` re-sends the confirmation mail each time that password is used (`:131-134`).
- Once the mailbox owner confirms (`:188-199`), the account is verified, with the attacker's password.
- `linkIdentity` (`oauth.js:361-371`) auto-links the owner's Google sign-in to that account because the emails match and both are verified.

**Proof (Confirmed locally):** `proof-http.mjs` F-pre.
- The verification token was taken from the fake-mail record, simulating the victim's click.
- Victim's Google sign-in → `linked:true`; the victim created a draft.
- The attacker's password login → 200, and `/account/me` listed the victim's document.

**Precondition:** the victim must click a confirmation link for a sign-up they did not make. Real mail is off on the preview today, so this is not exploitable there now.

**Impact:** the attacker can read and act on everything the victim later creates.

**Fix:**
- When auto-linking OAuth to an account that has a password, either:
  - do not link silently, and require a signed-in link (the password proves ownership); or
  - on first link, clear the password, revoke all sessions and audit it.
- Add "ignore this if you did not sign up" to the confirmation mail.

**Test:** the proof's sequence must end with the attacker's login refused, or with the Google identity on a new account.

### SEC-25 (Medium): session revocation can be undone by sliding renewal

**Evidence:**
- `readSession` renews by writing back the whole record it read (`accounts.js:179-181`).
- `logout` (`:246`), `revokeSession` (`:267`), `revokeAll` (`:239`) and eviction (`:160`) write `revoked:true` to the same key, with no compare-and-set.
- If a renewal reads the pre-revocation value (a race, or a KV read up to about 60 s stale at another location), its write erases `revoked`.

**Proof:** `scratch/proof-sessions.mjs` F-03.
- Uses the bundled `accounts.js` against an in-memory KV that returns the pre-logout value once.
- Result: logout wrote `revoked:true`; then a renewal request was served; then a fresh read accepted the session.
- **Not reproduced on hosted KV.**

**Precondition:** the session is in its last 7 days, so renewal triggers.

**Impact:** a stolen session survives "sign out", "revoke this session" and password reset, for up to the 90-day cap.

**Fix:**
- Store revocation where renewal never writes: a `sessrev:<id>` key, or a per-account `sessions_valid_after` timestamp that `readSession` checks against `rec.created`.
- Or move sessions to a Durable Object.

**Test:** with a stale-read mock: logout, then a renewal request, then a fresh `readSession` must return null. Also test a reset followed by a renewal.

### SEC-26 (Medium): concurrent logins drop a session from the index

**Evidence:**
- `createSession` reads, appends and writes `sessix:<acct>` without a lock (`accounts.js:146-149`). `claim` does the same (`:320-324`).
- `revokeAll` (`:235-241`), `sessions` (`:251-260`) and `revokeSession` (`:262-270`) see only indexed ids.

**Proof:** `proof-sessions.mjs` F-04.
- Two parallel `createSession` calls with 5 ms mock latency → index length 1.
- The unindexed session stayed valid after a revoke-all walk. The walk emulates `revokeAll`, because that function is not exported.
- **Not reproduced on hosted KV.**

**Impact:** someone who knows the password can fire parallel logins and keep a hidden session that survives the owner's password reset. This is exactly what SEC-02 set out to prevent.

**Fix:**
- Serialize index updates through a Durable Object (the existing `GIFT_LOCK` class can host an `op`).
- Or use a per-account `sessions_valid_after` that reset bumps. This also fixes SEC-25.

**Test:** two parallel logins, then a reset: both sessions answer 401.

### SEC-27 (Low): a retired account still authenticates with its legacy key

**Evidence:** `docs.js` `auth()` (32-42) ignores `retiredInto`, while `readSession` checks it (`accounts.js:184`). A legacy account that gained a session (OAuth start with its key, `index.js:279`) and then claimed another key is retired but keeps `kh`.

**Proof (Confirmed locally):** F-05. The retired account's key → `/account/me` 200 and `/doc/draft` 200.

**Impact:** documents created there are invisible to the merged account. This is integrity confusion, not cross-user access.

**Fix:** have `auth()` return null when `retiredInto` is set, and delete `kh` when retiring.

**Test:** the proof's sequence must give 401.

### SEC-28 (Low): unauthenticated state-changing POSTs accept cross-site simple requests

**Evidence:**
- `/account/register|forgot|reset|verify|new` and `/redeem` parse `req.json()` whatever the Content-Type (`index.js:244-246, 261, 272-276`; e.g. `accounts.js:203`).
- `cors()` (`index.js:44-54`) only stops the response being read.

**Proof (Confirmed locally):** F-08. `Origin: https://evil.example` with `text/plain`:
- forgot → 200, and one reset mail record written;
- `/account/new` → 200, with no `Access-Control-Allow-Origin`.

**Impact:**
- Any website can make visitors' browsers send password-reset or confirmation mail once mail is on.
- It can also use up the visitor network's 5-per-day anonymous-account quota (`docs.js:13,55`).

**Fix:** for POST under `/account/` and `/doc/`:
- require `Content-Type: application/json`, which forces a CORS preflight;
- refuse a request whose `Origin` is present and is not `SITE_ORIGIN`.

**Test:** the proof requests must get 403 and write no mail record.

### SEC-29 (Low, unverified): the OAuth binding cookie needs one origin

**Evidence:**
- `start` sets `__Host-sc_oauth` on the JSON response the app fetches (`oauth.js:197-198`).
- In the production-shaped `site/app.js`, the API is `https://signedchange-unlock…workers.dev` (`:5`), fetched without `credentials:'include'` (`:148`). A cross-origin response's cookie is not stored, so the callback (`oauth.js:407-409`) would refuse every real sign-in.
- The preview build rewrites the API to the same origin, so the preview is not affected.

**Impact:** fails closed (sign-in unavailable), not open. It matters for any production rollout.

**Fix:** either
- a deploy-time check that OAuth is enabled only where the API origin equals the site origin, or
- start OAuth by top-level navigation (the 302 path).

**Test:** a browser fixture sign-in on a production-shaped build.

### SEC-31 (Low): signing and view tokens in API query strings

**Evidence:**
- `/doc/get?t=` (`index.js:263`, `docs.js:1110-1135`).
- `/doc/history?t=` (`index.js:270`).
- `/doc/pdf?v=` and `/doc/status?v=` (`docs.js:1207-1211`).
- Observability is off on the preview (`preview/wrangler.preview.jsonc:26`). The production logging setting is unverified.

**Impact:** anyone who can read request logs gets bearer-equivalent signing or view rights.

**Fix:**
- Move the tokens to a POST body or a header.
- Make sure logs and Logpush do not keep query strings.

**Test:** the token routes accept a header or body and refuse query tokens.

### Info: SEC-32 to SEC-34

- **SEC-32:** `TOKEN_SECRET` signs both Pro tokens (`index.js:67-70`) and identity callbacks (`identity.js:88`) with no domain separation. The message formats differ, and the identity path is test-only (`identity.js:76`). Recommend per-purpose derived keys.
- **SEC-33:** there is no signed-in password change and no "sign out everywhere". Logout ends only the current session (`accounts.js:243-249`).
- **SEC-34:** revocation writes drop `expirationTtl` (`accounts.js:239, 246, 267`), so revoked records stay in KV indefinitely. This is storage hygiene only.

## 5. Existing findings: verification notes

- **SEC-01, 03, 05, 07, 08:** confirmed as described. Locations at f4f1231 are listed in section 3.
- **SEC-02:**
  - `trimSessionIndex` is at `accounts.js:155-163`, and the evicted record keeps a 1-day TTL.
  - Confirmed for sequential logins. See SEC-26.
- **SEC-04:**
  - Cookie: `oauth-bind.mjs:10-12`.
  - The hash is stored only for real-provider states (`oauth.js:179-183`).
  - Callback check: `oauth.js:406-410`. The state is deleted before validation (`:399-400`), so a refused attempt still spends the state.
  - Confirmed. See SEC-29.
- **SEC-06:** confirmed, but incomplete (SEC-24).
- **SEC-09:**
  - `index.js:261` mints keys without a credential.
  - `docs.js:53-60` caps this at 5 per IP-hash per day.
  - `index.js:296-299` accepts any principal for create, draft and send.
  - Confirmed.
- **SEC-10:** confirmed (`docs.js:32-42`). Note SEC-27.
- **SEC-11:**
  - `index.js:10-19` (the Map is cleared at 5,000 entries, `:17`).
  - Login limit `:273`.
  - The `af:` bucket (`:255`) also refuses valid bearer users who share an IP with an attacker.
  - Confirmed.
- **SEC-12:** `accounts.js:10, 27-31`. The hosted iteration limit is still unverified.
- **SEC-13:** `site/app.js:145-146`; CSP at `preview-entry.js:26`. Confirmed.
- **SEC-14:** confirmed for verify (`accounts.js:191-197`), reset (`:220-229`) and OAuth state (`oauth.js:399-400`). Revocation is now SEC-25.
- **SEC-15:** `paypal-rest.js:49`. Confirmed.
- **SEC-22:**
  - Register returns early for an existing email (`accounts.js:111`).
  - Forgot does token and mail work only for accounts that have `ph` (`:208-212`).
  - Confirmed by inspection, not timed.
- **SEC-23:** `accounts.js:45-48`. Confirmed.
- **SEC-16:**
  - `console.*` calls in the request path: `index.js:220` and `docs.js:655, 1089, 1092`.
  - Whether Durable Object error text could ever hold sensitive data is unverified.
  - Tokens are hashed before use as KV keys (`accounts.js:95, 144, 190, 219`; `docs.js:1101`; `oauth.js:398`).
  - See SEC-31.
- **SEC-17:** confirmed for authenticated routes. Corrected by SEC-28.
- **SEC-18:**
  - PKCE S256: `oauth.js:193-194`.
  - Nonce: `:322`.
  - `iss`/`aud`/`azp`/`exp`/`nbf`/`iat`: `:312-320`.
  - Algorithm pinned to RS256: `:297-299`.
  - Redirect built from the request origin and allow-listed: `:171-174, 401-405`.
  - Provider tokens never returned: `:256, 425`.
  - Confirmed. Auto-link caveat: SEC-30.
- **SEC-19:**
  - `ops/auth.js:36-39` (gate), `:61-85` (JWT), `:107-113` (staff row and `sessions_valid_after`).
  - Partly inspected. The ops suites were not run; that is Minibot 3's scope.
- **SEC-20:** `index.js:137-199`; `paypal-rest.js:60-89`. Inspection only; payments are excluded.
- **SEC-21:** confirmed. Owner or invitee checks are at:
  - `docs.js:504` (revise), `:549` (readDraft), `:567` (invite), `:604` (send);
  - `:821-828` (history);
  - `:861-862` and `:896` (cancel/delete);
  - `:870-871` (invite-note), `:897-899` (draft actions);
  - `:927-930` (counter/accept);
  - `:921` (sign/decline token).
  - `pdfResponse` and `docStatus` authorise after the lifecycle read (`docs.js:1312-1315, 1331-1337`). Error codes before authorisation (409 integrity, 503) reveal only that a 144-bit random id exists. Info.

## 6. Route inventory and authentication requirement (index.js at f4f1231)

| Route | Method | Line | Requirement |
|---|---|---|---|
| /ops, /ops/* | any | 238-241 | Ops gate plus Cloudflare Access JWT plus a staff row (`ops/auth.js`); otherwise falls through to 404 |
| /ipn | POST | 242 | None; PayPal postback verification |
| /paypal-webhook | POST | 243 | None; PayPal signature verification (blocked on the preview) |
| /redeem | POST | 244-247 | None; 130-bit gift code, 5/min/IP |
| /account/new | POST | 261 | **None** (SEC-09); DO quota 5/day per IP-hash |
| /account/identity/provider | POST | 262 | None; HMAC; 404 unless `IDENTITY_MOCK=test-only` |
| /doc/get | GET | 263 | Signing token `t` |
| /doc/sign, /doc/decline | POST | 264, 267 | Signing token, checked in the coordinator (`docs.js:921`) |
| /doc/pdf, /doc/status | GET | 265-266 | Owner principal or view key `v` |
| /doc/templates | GET | 268 | Public (schema only) |
| /doc/counter, /doc/history | POST, GET | 269-270 | Signing token or owner |
| /doc/verify | GET | 271 | Public by document id (names, companies, roles, hashes; no contacts or amounts) |
| /account/register, /login, /forgot | POST | 272-274 | None (by design); per-IP limits |
| /account/reset, /account/verify | POST | 275-276 | Single-use token |
| /account/oauth/providers, /done.js | GET | 277-278 | Public |
| /account/oauth/{google,apple,microsoft}/{start,callback} | GET, POST | 279 | Public; state, PKCE, nonce and bind cookie; an optional bearer links |
| /account/me, /logout, /sessions, /session/revoke | GET, POST | 286-289 | Any principal (session or legacy key) |
| /account/claim | POST | 290 | Session plus verified email |
| /account/identity, /identity/start | GET, POST | 291-292 | Any principal |
| /account/link | POST | 293 | Any principal plus a Pro token |
| /account/paypal-order, /paypal-capture, /paypal-sub | POST | 294-295 | Any principal (blocked on the preview) |
| /doc/create, /doc/draft, /doc/send, /doc/invite, /doc/compare, /doc/cancel, /doc/accept | GET, POST | 296-303 | Any principal plus an ownership check |
| /fx/suggest, /fx/rates | GET | 306-313 | Public, 30/min/IP |
| /verify, /check | GET | 315-331 | Public: a payment transaction id plus email (or `ret=1` within 2 h), or an HMAC token |

**Routes with no credential that change state** (excluding token-bearing and webhook routes):
- `/account/new` (SEC-09);
- `/account/register`, `/account/forgot` (SEC-28);
- `/redeem`.

**Routes with no credential that read data:** `/doc/verify`, `/doc/templates`, `/account/oauth/providers`, `/fx/*` and `/check`.

**No authenticated route was found without an ownership check.**

## 7. What this revision does not cover

- No real browser, real provider, hosted KV, preview or production run. Every proof is local.
- `site/*` was reviewed only for the auth calls. Payment logic was not reviewed beyond ownership checks.
- Ops (Minibot 3) and rate-limit internals were not reviewed in depth.
- No fuzzing.
- SC Inspector's independent review is still PENDING.
