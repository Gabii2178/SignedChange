# SignedChange V2 Phase B — Authentication and account lifecycle

**Agent:** SC Gatekeeper (local executor on the box)  
**Date:** 1 December 2026, Africa/Lagos (WAT, UTC+1)  
**Repository:** `https://github.com/Gabii2178/SignedChange`  
**Working copy:** `/workspace/sc-gatekeeper`  
**Branch:** `Gabii2178-patch-1`  
**Inspected HEAD:** `79e8a047c905076cdd7b4c7186114df3597a165a` (`79e8a04 docs: add Phase A ledger, gap register, deployment history and PayPal preview guard report (1 Dec 2026)`). Matches the requested tip.  
**Working tree:** uncommitted local edits only (see git diff). **No commit, push, merge, or deploy.**

**Standards read:** `/workspace/signedchange-standards/agent-engineering-verification-standard.md` (present at dispatch). `/workspace/signedchange-standards/eight-agent-directive-t307u.md` appeared during this pass and was read. `/workspace/signedchange-standards/v2-phase-instructions-t300u.md` was still missing at the end of this pass.

**Repo docs read:** `docs/V2_PHASE_A_ENVIRONMENT_AUDIT.md`, `docs/V2_GAP_REGISTER.md`, `docs/v2-auth-completion-report.md`, plus the delivery ledger and traceability register for requirement IDs.

Statuses use the nine V2 words: NOT STARTED, IN PROGRESS, IMPLEMENTED, INTEGRATED, TESTED, DEPLOYED, ACCEPTED, BLOCKED, DEFERRED. **Nothing in this report is ACCEPTED.** Owner acceptance is required for that status. This pass did not deploy, so no Phase B change is DEPLOYED.

---

## Built vs not built

### Built (present in this working tree and verified locally)

- Email/password registration, login, email confirmation, forgot/reset, sessions, logout, and per-session revoke.
- Password hashing: PBKDF2-SHA-256, 100,000 iterations, 16-byte random salt, 32-byte hash, constant-time compare (`hashPassword`, `passwordOk`).
- Verification and reset tokens: 32-byte `crypto.getRandomValues` secrets, stored only as SHA-256 hashes, single-use, 24-hour / 1-hour expiry. Public HTTP responses do not return raw tokens.
- **New in this pass:** issuing a new verification or reset token retires the previous token for that account (`issueToken` in `worker/src/accounts.js`). Unverified login is the resend path.
- Password reset still calls `revokeAll` and signs out every session on that account.
- Case-insensitive email storage and login (`normEmail` lower-cases).
- Generic public bodies for repeat registration and unknown forgot addresses (no address echo, `emailed: false`).
- Account-first document creation: `/account/new` or an email/OAuth session is required to create documents. Invited signers open the signing link with no account.
- Legacy bearer-key claim: keeps the old account ID, documents, and signing-link hash; the key stops working after a successful claim; a different verified email cannot take the claimed account.
- Google OAuth (authorization code + PKCE S256, single-use 10-minute state, callback origin/redirect binding, RS256 JWKS with one refetch, `iss`/`aud`/`exp`/`nbf`/`iat`/`nonce`/`sub`, Google `azp`, `email_verified` required before email linking, session creation). Exercised with the local fixture token server only.
- Fixture OAuth and fake mail cannot activate when `ENVIRONMENT`/`SC_ENV` is `preview`, `production`, or `prod`, or on a public host.
- **New in this pass:** unfinished Apple and Microsoft sign-in buttons removed from the customer account page (`site/app.html`) in English and French. Backend Apple/Microsoft routes were not deleted.
- Automated tests for the gaps above, plus the existing non-payment suites, run locally (see Tests).

### Not built / not done in this pass

- No preview or production deploy. Phase B edits are only in this working copy.
- No real email delivery and no real Google login (correctly not attempted; owner approval required). Resend domain status was not checked.
- No dedicated `POST /account/resend` route. Resend is the unverified-login path.
- No user-facing “revoke all other sessions” route. `revokeAll` runs on password reset; individual sessions can be revoked; logout revokes the current session.
- Apple and Microsoft provider credentials remain deferred (GAP-OAUTH-DEFER). Backend code remains.
- Shared-file UI wiring in `site/app.js` still mentions Apple and Microsoft. A proposal diff is waiting for coordinator approval; it was not applied.
- Bearer-key expiry and revocation as a stored credential (GAP-BK-EXP-1) was not implemented; it still needs the owner to confirm the requirement.
- Per-isolate rate limiter (`worker/src/index.js`) was not changed (shared file; GAP-CF-LIMIT).
- `TOKEN_SECRET`, payment, Stripe, PayPal, Gemini, and production Worker paths were not touched.

---

## Requirements

Phase A had already recorded A-1–A-6 and O-1–O-4 as DEPLOYED on preview deployment `bf7536b1` / SHA `b1259558`. This pass re-tested the same code at branch tip `79e8a04` and added local changes that are **not** on that deployment.

| ID | Requirement | Status this pass | Files / functions | Test evidence | Browser evidence | Limitations |
|---|---|---|---|---|---|---|
| A-1 | Email/password registration, PBKDF2 | IMPLEMENTED, INTEGRATED, TESTED locally. Not DEPLOYED for the new token-index behaviour. | `worker/src/accounts.js` `register`, `hashPassword`, `passwordOk` | `accounts.mjs` 35/35, including hash parameter check | Account form visible EN/FR | Preview still has the previous `issueToken` until a later approved deploy |
| A-2 | Email verification link, single use, expiry | IMPLEMENTED, INTEGRATED, TESTED locally | `verify`, `issueToken`, `app.html#verify=` | `accounts.mjs` tests 2 and 11 | Static `#account` form visible; live confirm not exercised | Real delivery NOT VERIFIED (E-1 / GAP-A5-4 / GAP-MISS-LIVE) |
| A-2b | Resend verification | IMPLEMENTED as unverified login; TESTED locally. No dedicated route. | `login` (issues a new `ver:` token and retires the previous one) | `accounts.mjs` test 2 and test 15 (404 on `/account/resend`) | Confirm-email button visible; no Resend button | Dedicated route would need coordinator-owned `index.js` + `app.js` |
| A-3 | Login, generic errors | IMPLEMENTED, INTEGRATED, TESTED locally | `login` | wrong and unknown share one 401 body; case-insensitive login | Login form visible EN/FR | Unverified login returns distinct 403 `email-unverified` (see security notes) |
| A-4 | Forgot/reset; reset revokes sessions; single use, expiry | IMPLEMENTED, INTEGRATED, TESTED locally | `forgot`, `reset`, `revokeAll`, `issueToken` | tests 8, 12, 14 | Reset field visible | Real delivery NOT VERIFIED. New reset now retires the previous token (local only) |
| A-5 | Sessions, renewal, logout, revoke | IMPLEMENTED, INTEGRATED, TESTED locally | `createSession`, `readSession`, `logout`, `sessions`, `revokeSession` | tests 4, 9, 10, 14 | “Sessions on this account” heading visible | No revoke-all-other-sessions API. Renewal is sliding inside 7 days of expiry (14-day sessions) |
| A-6 | Claim existing bearer key | IMPLEMENTED, INTEGRATED, TESTED locally | `claim`, `legacyOk` | tests 5–7; `access.mjs` 14/14; `oauth.mjs` bearer-link test | “Claim an existing key” visible | GAP-BK-EXP-1 (key expiry/revocation) remains open / deferred pending owner confirmation |
| D-2 (auth slice) | Invited signing without an account; ownership intact after claim | IMPLEMENTED, INTEGRATED, TESTED locally | `docs.js` signing token + `accounts.js` `claim` | `accounts.mjs` tests 5–6 | Not re-driven in a browser this pass | No document was created on the preview |
| O-1 | Google OAuth (code, PKCE, state, JWKS, iss/aud/exp/nonce, linking, session) | IMPLEMENTED, INTEGRATED, TESTED locally with a fixture. Live login NOT VERIFIED. | `worker/src/oauth.js`, `oauth-claims.mjs` | `oauth.mjs` 48/48 | Google button remains on `#account`. No `/start` and no live login | GAP-MISS-LIVE. Redirect URI registration at Google was not checked |
| O-2 | Apple OAuth | Backend unchanged: IMPLEMENTED, TESTED locally, BLOCKED / DEFERRED on credentials. Customer buttons removed locally (TESTED in screenshots). Not DEPLOYED. | Backend `oauth.js`; UI `site/app.html` | `oauth.mjs` still covers Apple fixture cases | Apple button absent EN/FR, desktop and mobile | Backend kept. `app.js` proposal not applied |
| O-3 | Microsoft OAuth | Same as O-2 | Same | `oauth.mjs` tenant-issuer cases | Microsoft button absent EN/FR | Same |
| O-4 | Fixture / fake-mail isolation | IMPLEMENTED, INTEGRATED, TESTED locally | `fixtureOn`, `fakeMailAllowed` | `oauth.mjs`, `accounts.mjs` test 13 | Not a UI feature | — |
| E-1 | Real verification / reset email | IMPLEMENTED in code; NOT VERIFIED; out of scope for a live send in this pass | `deliver` in `accounts.js` | Fake mail only | None | GAP-A5-4, GAP-MISS-LIVE |
| BK-EXP-1 | Bearer-key expiry and revocation | NOT STARTED (unchanged). DEFERRED pending owner confirmation | — | — | — | GAP-BK-EXP-1 |
| UI-AM | Remove unfinished Apple/Microsoft customer options | IMPLEMENTED in `app.html`, TESTED locally. Not INTEGRATED in `app.js` (proposal). Not DEPLOYED | `site/app.html`; proposal `/workspace/sc-gatekeeper-proposals/app.js.diff` | i18n suites still 435/435; screenshots | `shot-account-{desktop,mobile}-{en,fr}.png` | Coordinator must apply `app.js` before a coordinated deploy |

---

## Independent inspection (not taken on trust from earlier reports)

### Password hashing and secrets

- Algorithm: WebCrypto PBKDF2, hash SHA-256, 100,000 iterations, 256-bit derived key, 16-byte `crypto.getRandomValues` salt, stored as Base64 (`ph`, `salt`).
- Compare: length check then XOR fold (`passwordOk`) — constant-time on equal-length hashes.
- Recomputed in `accounts.mjs` test 14 against the stored record; 100,000-iteration PBKDF2-SHA-256 matched; a wrong password did not.
- Tokens and session secrets use `rand(n)` = Base64URL(`crypto.getRandomValues` of n bytes). Verify/reset and session secrets are 32 bytes (test: token length ≥ 43). State/nonce are 24 bytes; account IDs are 18 bytes.
- Raw verify/reset tokens are not stored (only `sha256hex(prefix + token)`). Fake mail may store the raw token in `mailauth:…` and is refused on preview/production and on a non-test host.

### Registration, login, verification, reset

- Backend creates the account first (`rand(18)` id, unverified) and indexes `em:` + SHA-256(`email-v1:` + lower-cased email).
- Repeat registration and bad JSON return the same public mail body as a new registration; they do not reveal that the address exists.
- Login of a missing or wrong-password account returns the same generic 401, “Email or password was not accepted.”
- Unverified login returns 403 `email-unverified`, does not open a session, and resends confirmation. This is the only resend path.
- Password shape is length 10–200 only (no other complexity rule). Shorter passwords are rejected with 400 and no account row.
- Reset of a valid token sets a new salt/hash, marks `emailVerified` true (the reset mail is proof of inbox access), deletes the token, and revokes all sessions.

### Sessions

- Cookie is not used. The browser holds `v2s.{id}.{secret}`. The secret is stored as SHA-256(`sess-v1:` + secret) and compared in constant time.
- Lifetime 14 days, with renewal when fewer than 7 days remain.
- Logout revokes that session id. `POST /account/session/revoke` can revoke any of the account’s listed sessions, including the current one. After reset, all listed sessions are revoked.
- Session index keeps the last 20 ids (`sessix:`).

### Bearer-key claim and invited signing

- `/account/new` still creates a key account (`kh` = SHA-256 of the key). Invited signers use `/doc/get` with the signing token and do not need an account (test 5).
- `claim` requires a verified email session. A matching key moves email, password hash, and the current session onto the **legacy account id**. Documents stay on that id. The signing-link hash was unchanged after claim (test 6). The old key then fails (401). A second claim or a different verified email cannot take it.

### Google OAuth (fixture only)

- `start` stores hashed state with provider, origin, redirect, PKCE verifier, nonce, expiry (10 minutes), and optional session account. The verifier is not returned to the browser.
- `callback` deletes state first, then checks provider, expiry, origin, and redirect before any token exchange. Browser-supplied ID tokens are ignored.
- `verifyIdToken` allows RS256 only, looks up `kid` in JWKS with one refetch, and checks issuer, audience, expiry, nbf, iat, nonce, subject, and Google `azp`.
- `verifiedEmail` requires `email_verified === true` or `'true'`. An unverified provider email does not take a password account (oauth test 5). A verified email can link to an already verified local account. A provider subject cannot move to a second account (409, documents stay put).

### Edge cases

- Rate limits in `index.js`: register 5/min/IP, login 8, forgot 5, reset 8, verify 8, plus a 60/min `/account` cap. Login rate limit was confirmed (test 15, 429). The limiter is per isolate and `hits.clear()` resets all keys when the map exceeds 5,000 (GAP-CF-LIMIT; not changed).
- There is no per-email limit, so many source IPs could request many reset or confirm messages once a real mail transport is live.
- CORS is restricted to `SITE_ORIGIN`.

---

## Files and functions changed (this working tree, uncommitted)

| Path | What changed |
|---|---|
| `worker/src/accounts.js` | `issueToken`: store `ver:ix:{acct}` / `rst:ix:{acct}` and delete the previous hashed token before issuing a new one |
| `worker/test/accounts.mjs` | Existing test 2 now uses the resent confirmation token and asserts the old link is dead. Added tests 14–15 (short password, token length, case-insensitive email, PBKDF2 parameters, reset supersession, revoke-other-session, login rate limit, no `/account/resend` route) |
| `site/app.html` | Removed `#oauthApple` and `#oauthMicrosoft` buttons. Google button and “Other sign-in” / “Autre connexion” heading remain |

`TOKEN_SECRET` handling was not modified. `worker/src/oauth.js`, `oauth-claims.mjs`, and `index.js` were not modified.

---

## Proposal diffs needing coordinator approval

Owned shared files were **not** edited. Exact diffs:

- `/workspace/sc-gatekeeper-proposals/app.js.diff` — `site/app.js` `loadOauth` and the `[data-provider]` click handler: wire Google only, follow only `https://accounts.google.com/…` start URLs, and show the pending-help text only when Google is not ready.
- `/workspace/sc-gatekeeper-proposals/README.md` — notes that no i18n key change is required for the button removal.

Optional later (not drafted as a formal route patch): a dedicated resend route and a revoke-all-other-sessions route would need coordinator-owned `worker/src/index.js` and UI in `site/app.js`.

---

## Tests

Worker bundle (gitignored), same command as Phase A:

```text
cd /workspace/sc-gatekeeper/worker
npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js
```

`node_modules` was copied from `/workspace/phaseA-b125955/worker/node_modules` after confirming the `package-lock.json` SHA-256 matched.

### Worker, non-payment suites (all exit 0)

| Command | Result |
|---|---|
| `node test/access.mjs` | 14/14 |
| `node test/accounts.mjs` | **35/35** (was 26/26; +9 gap tests) |
| `node test/oauth.mjs` | 48/48 |
| `node test/phase4.mjs` | 14/14 |
| `node test/phase5.mjs` | 12/12 |
| `node test/lifecycle.mjs` | 23/23 |
| `node test/lifecycle-draft.mjs` | 31/31 |
| `node test/reliability.mjs` | 33/33 |
| `node test/sign-race.mjs` | 20/20 |
| `node test/three-fixes.mjs` | 16/16 |
| `node test/confirming.mjs` | 6/6 |
| `node test/m5-audit.mjs` | 13/13 |
| `node test/trust.mjs` | 55/55 |

**Worker non-payment total: 320/320 passed, 0 failed.** (Phase A comparable total was 311/311.) Logs: `/workspace/sc-gatekeeper-evidence/test-logs/`.

### Site suites (from `/workspace/sc-gatekeeper`)

| Command | Result |
|---|---|
| `node site/test/i18n-coverage.mjs` | PASS, English 435 keys, French 435 keys, 0 missing |
| `node site/test/fr-coverage.mjs` | PASS, 38 pages, 0 uncovered |
| `node site/test/fr-render.mjs` | PASS |
| `node site/test/trust-browser.mjs` | 12/12 |
| `node site/test/rc-hardening.mjs` | 17/17 |
| `node site/test/v2-acceptance.mjs` | First run exit 1: `EADDRINUSE 127.0.0.1:8775` (another `v2-acceptance.mjs` process already bound the port). Retried after the port was free: **31/31**, exit 0 |

### Not run (and why)

- Payment / billing / PayPal / gift / smartsub / IPN / welcome-mail suites (`test/billing-*.mjs`, `run.mjs`, `gift.mjs`, `smartsub.mjs`, `life.mjs`, `email.mjs`, `v2.mjs`, and related). Phase B hard rule: do not touch payment paths.
- `test/live.mjs` — it calls the production Worker `signedchange-unlock`. Not run.
- `site/test/m4-browser.mjs` — Phase A already recorded 153/154 (GAP-A5-5, signed-document duplicate). Outside this workstream; not re-run.

---

## Browser evidence

`wrangler dev` was not started (no preview deploy, no secrets, no local Wrangler config in this clone). Screenshots are from the static site served at `http://127.0.0.1:8891/` (`python3 -m http.server`) and opened in headless Chrome. PayPal and analytics hosts were blocked. Because no Worker was attached, the Google button correctly showed “configuration pending” / “configuration en attente”. That is not evidence of preview provider state.

| File | What it shows |
|---|---|
| `/workspace/sc-gatekeeper-evidence/shot-account-desktop-en.png` | Account view, 1440×900, English. Google only; no Apple or Microsoft button or label |
| `/workspace/sc-gatekeeper-evidence/shot-account-mobile-en.png` | Same, 390×844 |
| `/workspace/sc-gatekeeper-evidence/shot-account-desktop-fr.png` | French account view (“Compte”, “Autre connexion”). Google only |
| `/workspace/sc-gatekeeper-evidence/shot-account-mobile-fr.png` | Same, 390×844 |
| `shot-account-*-viewport.png` | Matching viewport captures |
| `/workspace/sc-gatekeeper-evidence/screenshot-notes.json` | Button counts: Apple 0, Microsoft 0, Google 1, all four cases |

No live registration, verification email, password reset email, or Google authorization was performed in the browser.

Git: `/workspace/sc-gatekeeper-evidence/git-diff-stat.txt` and `git-diff.patch`.

---

## Security findings (by severity)

### Medium

1. **Per-isolate rate limit, global reset (GAP-CF-LIMIT, unchanged).** `rateLimited` in `worker/src/index.js` is in-memory. When the map exceeds 5,000 keys it calls `hits.clear()`, which drops limits for every address. An isolate restart also resets it. Not fixed here (`index.js` is not in Gatekeeper file ownership).
2. **Unverified-login error is distinguishable.** A correct password on an unverified account returns 403 `email-unverified`; all other failures return a generic 401. This is the resend path and is asserted by tests. It reveals account state only when the password is already known. Left unchanged to avoid a silent UX break.
3. **No per-address mail cap.** Forgot and unverified login can each issue mail, limited only per IP. Once Resend is live, many IPs could bombard one inbox. Related to GAP-A5-4; a cap would need a shared-file route or a KV counter design.

### Low (fixed locally, not deployed)

4. **Superseded verification and reset tokens used to remain valid** until expiry. `issueToken` now keeps one live token per account and kind, and the new tests fail if the old token still works. This is only in the working tree.

### Low / deferred

5. **No dedicated resend or revoke-all-other-sessions API.** Behaviour exists through login-resend and reset-`revokeAll`. Individual revoke and logout work.
6. **Bearer keys do not expire or get revoked as a credential** (GAP-BK-EXP-1), except that a successful claim deletes `kh`. Sign-out on a key account only clears this browser. Not implemented; waiting for owner confirmation.
7. **`site/app.js` still maps Apple and Microsoft** and will follow those authorize hosts if a button were put back. Harmless after the HTML removal. Coordinator should apply `app.js.diff` before deploy.
8. **Password policy is length-only** (10–200 characters). Recorded, not changed.

Live Google login and live mail were correctly not attempted (GAP-MISS-LIVE). Secrets were not read, printed, or created. The Google client secret / Resend key rotation recommendation (GAP-A5-3) remains for the owner.

---

## Limitations and blockers

- Phase B changes are local only. Integrating them onto the preview requires coordinator review, owner approval to commit/push, and a separate owner approval to deploy.
- `site/app.js` proposal is not applied, so a coordinated preview build that uses this HTML plus the current `app.js` still works (missing buttons are skipped) but will always paint the pending-help line.
- Real Google login, real verification/reset email, and Resend domain checks remain BLOCKED on owner approval and on GAP-A5-1 / GAP-A5-2 containment, as Phase A recommended.
- Apple and Microsoft remain DEFERRED / BLOCKED on credentials (owner decision).
- `v2-phase-instructions-t300u.md` was never available. Work followed the eight-agent directive, the verification standard, the Phase A documents, and the coordinator brief.
- `wrangler dev` was not used; browser evidence is static-page UI only. API evidence is Miniflare.

---

## Git and deploy

- Starting and ending HEAD of the clone: `79e8a047c905076cdd7b4c7186114df3597a165a`.
- `git diff --stat`: 3 files, 59 insertions, 4 deletions (`site/app.html`, `worker/src/accounts.js`, `worker/test/accounts.mjs`).
- The Phase B report file itself (`docs/V2_PHASE_B_AUTHENTICATION_REPORT.md`) is also uncommitted once written.
- No commit, no push, no pull request, no merge, no `wrangler deploy` / publish, no secret change, no production contact.
