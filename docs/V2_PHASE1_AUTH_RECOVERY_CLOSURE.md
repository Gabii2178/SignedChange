# V2 Phase 1 auth and account-recovery closure

Report only. No behaviour changes. Checkout examined: `<read-only ee8607f checkout>`, detached at `ee8607f6f0035a32cc0d57da7c223b4846a6221e` (confirmed clean, not edited). Scratch (tests and repros only): `<box-scratch>/gatekeeper-scratch`. Date: 6 December 2026, Africa/Lagos (WAT, UTC+1).

The earlier Phase 1 auth/session work **is** present in this commit (`claim-oauth-only`, `clearPasswordFields`, `validateReturnUrl`, `sessrev`, `acct.sva`, DEF-1 `readJsonBody`). Citations below are from this tree, not from memory of the patch.

## Built vs Not built / findings summary

**Built (already in ee8607f):** cold Google (OAuth) sign-in auto-links to an email holder and, if that record has a password, clears `ph`/`salt`/`alg`/`iter` and calls `revokeAll` before minting a new session (SEC-30). Signed-in linking does not clear the password. A Google-only account is refused when claiming a bearer key (`409 claim-oauth-only`); a password claim still moves email/password onto the legacy id and keeps the documents. `forgot` only issues a reset mail when `acct.ph` is set. The Operations Console can look up **billing** records for an account (reason required, fail-closed audit) but cannot recover a customer login. `docs.js` `auth()` already rejects `retiredInto`.

**Not built:** no first-password-set path for a verified email that has no `ph`; no Google-only recovery if the user loses Google; no support-assisted customer recovery in the Operations Console; claim does not copy `oauth` mappings (owner decision D1). SEC-30 takeover is not written to the customer `aud:` log.

**Main findings:** clearing the password is a deliberate defence against an attacker-registered password, and it is applied to **both** unverified and verified holders. A legitimate customer who already has a verified password and then uses "Sign in with Google" while signed out will lose password login, have other sessions revoked, and then **cannot use forgot-password** to get a password back. A compromised Google account for that email can do the same and lock the customer out of the password. A user who has **both** password and Google and then claims a legacy key keeps the documents and the password, but the Google mapping stays on the retired account, so a later Google sign-in is rejected.

## A. Google linking (SEC-30)

### What the code does

`POST /account/oauth/{provider}/callback` (`callback`, `oauth.js:440`) verifies the ID token, then calls `linkIdentity` (`oauth.js:378`, invoked at `oauth.js:473`). Auto-link uses only a **provider-verified** email: `verifiedEmail` (`oauth.js:372-376`) returns an empty string unless `payload.email_verified` is `true` or `"true"` and the address passes `emailOk`.

Cold sign-in (no session) at `oauth.js:406-424`: if `em:<hash>` already names an account with the same `email`, the account is not retired, and (`emailVerified` **or** `ph`) is set, the handler writes `acct.oauth[provider] = sub`, and if `hadPassword` it calls `clearPasswordFields` (`accounts.js:280-286`) and `revokeAll` (`accounts.js:372-384`, called from `oauth.js:421`). It then sets `emailVerified = true`. `callback` mints a **new** session afterwards (`createSession` at `oauth.js:475`), so the Google sign-in itself still succeeds.

Signed-in linking (`oauth.js:388-405`) attaches the `sub` to the current account and does **not** call `clearPasswordFields`. If the account has no email yet and the address is free, it may store the verified email.

Why the password is cleared (code comment at `oauth.js:409-411`): so an attacker-set password cannot survive a later Google sign-in — including the case where the victim confirmed an email they did not request and the account is then `emailVerified`.

The same function is shared by Google, Apple, and Microsoft; only Google is wired as a live customer button.

### Verified vs unverified local accounts

The auto-link condition is `acct.emailVerified || acct.ph` (`oauth.js:413`). An unverified password account and a verified password account are treated the **same**: both are linked, both lose `ph`, both have sessions revoked. That is safe against pre-account takeover (attacker registered the email, victim later signs in with Google). It is **not** a milder rule for already-verified customers.

An unverified holder **without** `ph` does not take this branch; a new OAuth account may be created without that email (`oauth.js:425-438`) because `em:` is already taken.

### Can a legitimate customer lose password access unexpectedly?

Yes. Sequence: register, verify, use a password, then (signed out) Sign in with Google with the same verified Google email. The official suite covers this:

- `worker/test/oauth.mjs` test "5 a verified provider email links to the verified password account" — `hasPassword === false`, documents still listed.
- test "5 SEC-30 a cold Google link invalidates the password and existing sessions" — subsequent password login fails, the pre-link session is 401, the Google session works.

After that, `forgot` will not help. `forgot` (`accounts.js:336-351`) only issues a token when `acct && acct.ph && takeMailSlot(...)` (`accounts.js:345`). `reset` (`accounts.js:353`) can write a new password only if a `rst:` token already exists. Scratch repro `B3` (post-clear shape, verified email, oauth set, no `ph`): forgot issued **no** `rst:` token. `B2`: `POST /account/register` for the same email returns the public 200 and does **not** attach a password (`register` returns early when `em:` exists, `accounts.js:171-172`).

Signed-in "add Google to my password account" does not take this path (`oauth.js:388-405`). That is the less surprising option, but production split-origin start is a top-level GET and cannot carry `Authorization` (F1). A customer who is not already signed in will hit the cold path.

### Are sessions revoked correctly?

Yes, for the intended mechanism. `revokeAll` writes `acct.sva = Date.now()` and `markSessionRevoked` (including `sessrev:<id>`) for every id in `sessix`. `readSession` (`accounts.js:292-318`) rejects `revoked` / `sessrev` and any session with `created <= acct.sva`. Official tests: oauth.mjs SEC-30 "existing sessions" 401; accounts.mjs "18 SEC-26 a session dropped from the index still dies on password reset". The new Google session is created **after** `revokeAll`, so its `created` is after `sva`. Residual: a session dropped from `sessix` is not walked by `revokeAll` itself but still dies via `sva` (documented in Phase 1 gaps).

### Could a malicious or compromised Google identity take over an account?

- Auto-link requires a provider-verified email (`oauth.js:372-376`). A random Google account with a different email cannot attach to the holder. An unverified provider email does not take a password account (oauth.mjs test "5 an unverified provider email does not take the password account").
- If the attacker only registered a **local** password (unverified or later verified by a mail the victim clicked), a later legitimate Google sign-in **takes the account away from the attacker** (password cleared, sessions revoked). Official test "5 SEC-30 Google takes over an unverified password account and drops the attacker password". This is the case SEC-30 is designed for, and it is the right direction.
- If the attacker **compromises the customer's Google account** (or otherwise has a Google identity whose verified email is the customer's), a cold Google sign-in **links, clears the password, and revokes sessions**. The customer is left Google-only, and the attacker holds the only remaining login. That is worse than auto-linking **without** clearing the password, because the password can no longer be a second recovery path. `forgot` also will not issue a token (`accounts.js:345`).

### Safe alternatives (implications)

1. **Require password confirmation before linking a verified password account** (signed-in link, or a step that checks the password / emails a confirmation). Implication: stops compromised Google from stripping the password; pre-account takeover that already reached `emailVerified` is **not** auto-healed by a later Google click (the victim would need to use forgot, or support). The cold GET start would need a return trip (sign in with password, then link).
2. **Auto-takeover only when the local account is unverified** (`ph` and `!emailVerified`). Implication: still fixes the "attacker registered, victim never verified, victim uses Google" case; a victim who clicked the attacker's confirmation mail remains linked to the attacker password until they reset. Safer for legitimate verified customers.
3. **Auto-link but do not clear the password; notify the verified email instead.** Implication: no unexpected password loss; an attacker-set password **survives**; the customer and the Google identity both work until the customer resets or support acts.
4. **Never auto-link; always create a distinct account or refuse when `em:` is taken.** Implication: no surprise merge, but a verified-email uniqueness conflict, and the original pre-account-takeover hole stays if the victim later verifies the attacker-owned password account.

A recommended policy is in the policy list below.

## B. Google-only recovery (proposal)

### What exists today

- A Google-only account has `oauth.google`, a verified email, and no `ph`. `login` needs a password hash (`accounts.js` login / `passwordOk`). Scratch `B1`/`B2`: forgot issued no `rst:` token; password login failed; register did not add `ph`.
- After SEC-30, a former password account is in the **same** shape (`B3` and official oauth.mjs test 5).
- Customer `audit` (`accounts.js:79-81`) writes `aud:<acct>:<iso>` with `{ action, at }` only (1-year TTL). `oauth.js` contains **no** `audit(` calls. Scratch `C4`: observed customer actions were only `register`, `verify`, `login`, `claim`.
- Operations Console (`worker/src/ops/`): `ACCOUNT_LOOKUP` (`roles.js:10`) is **billing** lookup (`queries.js` `accountSearch` — payments, subscriptions, entitlements). `GET /ops/account` (`handler.js:39`, `112-118`) requires an account id and a reason of at least 10 characters; the audit row is written **before** data is returned (fail closed, `handler.js:128-129`). Roles: `support_agent`, `ops_admin`, `super_admin` have lookup; `support_viewer` does not (`roles.js:47-53`). There is **no** permission or route to set a customer password, issue a recovery mail, revoke customer sessions, or unlink OAuth. `session/end` and `staff/revoke` apply to **staff**, not customers.

### Proposed model (not implemented)

**1. Verified-email first-password set (self-service).** Extend `forgot` (or add `POST /account/set-password`) so a record with `emailVerified` and a stored email may receive a single-use, short-lived token even when `!acct.ph`. Reuse `reset` (already calls `writePassword` + `revokeAll` + `audit(..., 'reset')`). Keep `takeMailSlot`, public 200 responses, and the generic body. Alternatively, a signed-in Google session can set a first password without mail (the user already proved the provider). Implication: control of the inbox (or of Google) is treated as ownership; this is the usual email-recovery tradeoff.

**2. Google-only recovery when the user still has Google.** Sign in with Google, then set a password as above, or add a second provider while signed in (`oauth.js:388-405`). When the user has **lost** Google and the verified mailbox **is** that Google inbox, self-service mail will not reach them; say so in the product and use support-assisted recovery.

**3. Audited support-assisted recovery, Operations Console only.** Add a new permission, e.g. `account.recovery`, not granted to `support_viewer`, and not implied by billing lookup. Suggested actions, all POST, CSRF-protected like other ops writes (`handler.js` `postAllowed`):

- Read a **redacted auth posture** (email, `emailVerified`, `hasPassword`, provider names, live session count — never hashes, never session secrets, never agreement content).
- Issue a single-use recovery or first-password **link to the verified email only** (staff must not choose or see the password).
- Revoke all customer sessions (`revokeAll`).
- Unlink a provider only with a tighter rule (for example two-person approval) when the user has at least one remaining login.

Ownership verification before any mutation: support ticket id; reason (≥10 characters, already the console pattern); evidence that the requester owns the email or a documented exception (recent billing last-four via `ACCOUNT_LOOKUP`, document counts/dates via `AGREEMENT_META_READ` — not document text, which no role can read). If there is no verified email, require a second staff approver (`super_admin` or a recovery-officer role). Provision recovery officers out of band, like `super_admin`.

Audit: reuse the console `audit_log` (actor id, role, action, outcome, target account, reason, request id) and **fail closed** (`handler.js:128-129`). Also write a customer-visible `aud:` action (`recovery-mail`, `recovery-revoke-sessions`). Never log tokens.

## C. Legacy claiming

`POST /account/claim` (`claim`, `accounts.js:433`). Requires a verified-email **session** (401/403 otherwise, `accounts.js:434-436`). The key is checked by `legacyOk` (`accounts.js:415-425`).

- **`claim-oauth-only` (409)** at `accounts.js:449-453` when `legacy.id !== session.id && !current.ph`. Nothing is written; `kh` stays. Official accounts.mjs test "17 MIG-01 an OAuth-only account cannot claim a key (409, nothing moved)": key still authenticates, session still works, `oauth:` mapping unchanged, document `acct` unchanged. This is the interim fix for the lockout where claim used to copy only email/password, delete `kh`, and leave `oauth:` pointing at a retired account (`oauth.js:385` then 401; `forgot` needs `ph`).
- **Password claims** (`accounts.js:454-479`) copy `email`, `emailVerified`, `ph`, `salt`, `alg`, `iter` onto the **legacy** id, delete `old.kh`, point `em:` at the legacy id, set `current.retiredInto`, delete `current.email` and `current.kh`, and move **this** session onto the legacy index. Other sessions of the retired id fail `readSession` because of `retiredInto` (`accounts.js:313`). Documents stay on the legacy account id (`doc.acct` is not rewritten; the id in the signing links does not change). Official claim tests 6–7 and SEC-06; scratch `C1`.
- **SEC-06** `ownsData` (`accounts.js:427-431`) refuses with `409 claim-would-strand` if the signed-in account has `pro` or any `adoc:<id>:` row, so those documents are not retired out of reach. Residual: `ownsData` does not scan `doc:` (MIG-03); an expired `adoc:` index could under-count.
- **Provider identity is not copied** (comment at `accounts.js:449-452`, owner decision D1). Scratch `C2`/`C3`: a password+Google account can still claim (it has `ph`); after 200, `oauth:google:<sub>` still names the **retired** id, `kept.oauth` is absent, `em:` points at the legacy id, `kh` is gone, the document remains on the legacy id, and the moved session lists it. A later Google sign-in loads that `sub` at `oauth.js:382-385` and returns 401 because `retiredInto` is set. So a dual-credential user who claims a key **keeps password access and documents, and loses Google**.

### Risks of copying provider identities during a merge (not done; no data transfer in this work)

Copying `acct.oauth` and repointing every `oauth:<provider>:<sub>` in the **same step**, and only after a working login exists on the surviving id, would fix Google-only claim lockout and the dual-credential loss above. Risks to control if the owner approves D1:

- Do not copy if the legacy record already has a **different** `sub` for that provider (same 409 shape as `oauth.js:414-415`).
- Do not copy before SEC-06 (would attach a provider to an account whose documents would otherwise have been refused).
- Do not delete `kh` until the surviving record has at least one usable credential (`ph` or a rewritten `oauth:` + `em:`).
- Copy is a credential transfer: the signed-in user must already be a verified-email session, and the key must match (current rules). Treat it as a privileged write and `audit` it (`claim` already writes `audit(..., 'claim')` at `accounts.js:478`, but does not record providers moved).
- No further document merge is required: ownership stays on the legacy id. This report does not propose a data transfer or content merge.

`docs.js` `auth()` at `docs.js:36` already returns null when `retiredInto` is set, so a retired record's leftover `kh` (if any) should not authenticate. Claim also deletes `current.kh` (`accounts.js:467`).

## Test evidence

Commands, from a writable scratch tree whose `src` was copied from ee8607f (base was not edited). `node_modules` was linked from a lockfile-matching tree (`package-lock.json` SHA `cc447ccd…`). Runtime: Node 24.22.1. Date: 6 December 2026, Africa/Lagos.

```
# build
cd <box-scratch>/gatekeeper-scratch/worker
./node_modules/.bin/esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js --log-level=error

# existing relevant suites
/usr/local/bin/node test/accounts.mjs      # 42/42
/usr/local/bin/node test/oauth.mjs         # 51/51
/usr/local/bin/node test/phase1-security.mjs  # 41/41
/usr/local/bin/node test/access.mjs        # 14/14
# four-suite total: 148/148 (logs in <box-scratch>/gatekeeper-scratch/logs/)

# scratch-only repros
cd <box-scratch>/gatekeeper-scratch
/usr/local/bin/node repro/auth-recovery-repro.mjs   # 7/7
```

Logs: `gatekeeper-scratch/logs/gk-accounts.log` (copied as the suite logs), `logs/auth-recovery-repro.log`. Official checks that this report relies on include oauth.mjs SEC-30 tests 5 (unverified takeover, verified cold link, password and session invalidation) and accounts.mjs test 17 (MIG-01 / `claim-oauth-only`). Scratch checks: `B1`–`B3` (no forgot token without `ph`; register does not add a password), `C1`–`C3` (dual-credential claim keeps documents, leaves `oauth:` on the retired id), `C4` (no oauth-autolink audit action in `aud:`).

Payment suites, `test/live.mjs`, and real Google / mail / Cloudflare were not used.

## (1) Non-policy code defects

These are implementation gaps that can be fixed without first choosing a new product rule, or that leave an already-chosen control incomplete. Proposed fixes are suggestions only; this work did not apply them.

1. **`forgot` cannot start recovery once `ph` is gone.** `forgot` (`accounts.js:336`, gate at `accounts.js:345`) and the lack of any other first-password route. Affects native Google-only accounts and every account after a SEC-30 clear. Evidence: scratch `B1`–`B3`; official oauth.mjs test 5 leaves `hasPassword === false`. Proposed fix: allow a `rst:` (or dedicated first-password) token when `emailVerified` is set and an email is stored, still public-200 and rate-limited; or allow a signed-in (Google) session to set a first password. `reset` already applies a new hash and `revokeAll`.

2. **SEC-30 auto-link / password clear is not audited.** `linkIdentity` / `callback` in `oauth.js` never call `audit`. Customer `audit` (`accounts.js:79-81`) would otherwise be the natural place. Evidence: no `audit(` in `oauth.js`; scratch `C4`. Proposed fix: `audit(env, holder, 'oauth-autolink')` and, when `hadPassword`, `'oauth-password-cleared'` (or one action with a field), after the KV writes succeed.

3. **`ownsData` still depends on `adoc:` + `pro` (MIG-03 residual).** `ownsData` (`accounts.js:427-431`). A claim could miss documents if the `adoc:` index expired while `doc:` is still live. Proposed fix remains outside a cheap accounts.js-only change (durable used flag or a `doc:` check coordinated with `docs.js`).

Defect 1 is closely tied to policy on SEC-30 (if passwords are no longer auto-cleared, the hole shrinks but Google-only accounts still need a first-password path). It is listed here because the current code already produces ph-less verified accounts and then refuses `forgot`.

The dual-credential Google loss after a successful claim is **not** listed here; it is the direct result of pending decision D1 (policy item 2).

## (2) Policy items that need owner approval

1. **SEC-30 rule for a cold Google sign-in when a password account has the same verified email.** Options: (a) keep today's behaviour (clear password + revoke sessions on both unverified and verified holders); (b) auto-takeover only unverified password accounts, and require password confirmation (or a confirmation mail) before linking a **verified** password account, without clearing a verified customer's password on a cold GET; (c) auto-link all, but do not clear the password, and notify the email instead; (d) never auto-link when `em:` is taken. **Recommendation: (b).** It keeps the defence for attacker-registered unverified accounts, and it stops a compromised Google identity (or an unexpected "Sign in with Google") from deleting a legitimate customer's password and the only self-service recovery path that `forgot` supports today. Pair with defect 1 (first-password / recovery mail) so a Google-only user can still add a password later.

2. **D1 — copying provider identity on claim.** Options: (a) keep `409 claim-oauth-only` for ph-less accounts and never copy `oauth` (current; password+Google users who claim a key lose Google, scratch `C2`/`C3`); (b) allow Google-only claims by copying `acct.oauth` and repointing every `oauth:<p>:<sub>` in the same step, and do not delete `kh` until the surviving record has a working login; (c) do (b) and also copy mappings when a **password+Google** account claims, so Google is not left on the retired id. **Recommendation: (c)**, with a 409 if the legacy record already has a different `sub`, after the SEC-06 stranding check, and with an explicit audit of providers moved. Do not merge document data; the legacy id already remains the document owner.

3. **Self-service first password for a verified, ph-less account.** Options: (a) none (Google is the only login; current); (b) email a first-password link (`forgot` extended); (c) allow a signed-in Google session to set a password; (d) both (b) and (c). **Recommendation: (d).** (c) is the least surprising when the user can still open Google; (b) covers "I have the inbox but not Google." Rate-limit and revoke other sessions on success.

4. **Support-assisted recovery in the Operations Console.** Options: (a) remain billing-lookup only (current); (b) add a redacted auth-posture read plus an emailed recovery link and session revoke, under a new `account.recovery` permission, reason + ownership checks, fail-closed audit; (c) let staff set a password or unlink Google directly from the console. **Recommendation: (b), not (c).** Staff should never choose or see a customer password. Require a second approver when there is no verified email. Keep agreement content out of scope (already no such permission).

No commits, deploys, or production contact were made for this report.

## Integrator note (Phase 1 closure, 6 Dec 2026, WAT)

Added by the closure integrator (Grok Bot). The author's text is unchanged except that absolute box paths were replaced with placeholders. Closure commit `00264a1` (CI run 47702507158 failed on two test-stability issues; the follow-up commit `20d8839` passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`), see the final test report). Evidence: Tested locally only.

| Recommendation | Outcome | Evidence |
|---|---|---|
| (1) Defect 2: audit the SEC-30 auto-link and password clear | **Implemented** as one row, `oauth-autolink` with `{provider, cold: true, passwordCleared, sessionsRevoked}`, written after the KV writes. One row rather than two, because `aud:` keys are per millisecond and two rows could collide. A signed-in link is also audited, as `oauth-link`. The rows contain no email, subject or token. | `phase1-closure-regressions.mjs` AUD (3 of its 4 checks fail at ee8607f) |
| (1) Defect 1: `forgot` cannot start recovery without `ph` | **Deferred to owner (O1).** Allowing a first password is a recovery-policy change. | `V2_PHASE1_OWNER_DECISIONS.md` O1 |
| (1) Defect 3: `ownsData` relies on `adoc:` | **Implemented.** The check now also reads the durable `used:<id>` DO counter, and fails closed if that read fails (`accounts.js:438`). Never-sent drafts are not counted by `used:`. | closure-regressions OWN (5 checks; 2 fail at ee8607f). Documents, signing links and the owner's access are unchanged |
| (2) policy 1 SEC-30 rule | Deferred to owner (B1) | OWNER_DECISIONS B1 |
| (2) policy 2 D1 | Deferred to owner (D1) | OWNER_DECISIONS D1 |
| (2) policy 3 first password | Deferred to owner (O1) | OWNER_DECISIONS O1 |
| (2) policy 4 support-assisted recovery | Deferred to owner (O1, support options) | OWNER_DECISIONS O1 |

Disputed: none. The final inspector review of `00264a1`, `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`, is delivered: PASS WITH CONDITIONS.
