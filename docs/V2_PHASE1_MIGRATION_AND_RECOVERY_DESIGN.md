# SignedChange V2: Phase 1 account migration, recovery and authenticated-creation design (revision 2)

> **Closure correction (Phase 1 closure integrator, 6 Dec 2026, WAT).** The Phase 1 integration candidate described in this file is commit `ee8607f6f0035a32cc0d57da7c223b4846a6221e` on `Gabii2178-patch-1`. It is **pushed**, and GitHub Actions run 47600768734 passed on it. Statements below that the candidate is "uncommitted", "staged" or "not pushed" are historical. Where this banner and the body disagree, this banner and the closure reports (`docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md`, `_AUTH_RECOVERY_CLOSURE.md`, `_RATE_LIMIT_CLOSURE.md`, `_DATA_CLOSURE.md`, `_FINAL_TEST_REPORT.md`) take precedence. No status in this file is ACCEPTED.

Corrections from SC Agreements (`docs/V2_PHASE1_DATA_CLOSURE.md` §5), applied here:
- The body's `file:line` references are at f4f1231. Use the list below for the closure candidate.
- MIG-01 is no longer an open "High" lockout. Provider-only callers are refused with 409 `claim-oauth-only` and nothing is moved. The remaining problem is DEF-3: a password+provider caller loses the provider link (owner decision D1).
- Key `auth` refuses a key whose record has `retiredInto` (SEC-27, `docs.js:52`).
- A claim also copies `alg`/`iter` and deletes `kh` on the retired caller, and session moves use `addToSessionIndex`.
- SEC-30 changes the recovery table. A cold OAuth sign-in clears the holder's password and revokes its sessions, so a claimed legacy account that later uses cold Google loses its password (owner decision B1/O1).
- `readSession` refuses sessions created before `acct.sva` (SEC-26). `forgot` is mail-capped (`takeMailSlot`).
- §5.2 claim reversal is incomplete. It must also restore the caller's `email`, its `em:` mapping and `retiredInto`, and it needs audit detail first (DEF-6).
- §5.3: the `used:` counter check is implemented in the closure candidate (DEF-1). TTL refresh (DEF-5) is owner decision D8.
- §8.1 rate-limit references are now in `worker/src/ratelimit.js` and `index.js:27`.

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

Owner briefs t338u (sections 2D, 2E) and t339u. **Code basis: `f4f1231` (branch `Gabii2178-patch-1`)**; every "current behaviour" claim below cites `file:line` at that commit. Revision 2 by SC Agreements (Minibot 4), 6 Dec 2026 (WAT). Replaces revision 1 shipped in f4f1231; the change list is in `minibot4-migration-report.md` §2.

**Status: DESIGN ONLY. Not ACCEPTED.** No migration has been run. No code, KV, Durable Object, preview or production data was touched. One local Miniflare reproduction was run against a bundle of f4f1231 (`repro/claim-repro.mjs`, 16/16, Node 24.22.1 only). SC Inspector independent review: PENDING.

Labels: **[V]** verified in code at f4f1231 · **[R]** also reproduced locally · **[U] UNVERIFIED** (not checkable from the repo, e.g. live data) · **[P]** proposal.

> **Integration note (Phase 1 integrator, 6 Dec 2026, WAT; candidate in `/workspace/p1-integration`, uncommitted at that time [closure correction: now commit ee8607f, pushed; CI run 47600768734 passed]).**
> **MIG-01 now has the interim 409.** In the integration candidate, `POST /account/claim` from a signed-in account that has no password hash (a provider-only Google/Apple/Microsoft account) answers `409 {ok:false, error:'claim-oauth-only'}`, moves nothing and keeps the legacy `kh`, so the legacy key keeps working and invariant I7 holds for new claims (accounts.js `claim`, SC Gatekeeper). Status: **Implemented, Tested locally** (accounts.mjs check 17; phase1-claim-oauth-regressions SEC-24, Node 24.22.1 and 22.23.5). Not deployed, not independently reviewed at stage 2, not accepted.
> Still open: **D1** (copy provider identities on claim, the recommended fix, versus keeping the refusal) and the read-only **S0 inventory** of accounts already in the MIG-01 state. Also integrated and relevant here: claim deletes `kh` on the retired record and `docs.js auth()` refuses a key whose record has `retiredInto` (SEC-27). MIG-02, MIG-03, MIG-04 and D2-D9 are unchanged. The `file:line` references below remain at f4f1231.

---

## 0. Headline findings that change the plan

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| **MIG-01** | **High** | Claiming a key from an **OAuth-only** email account (Google/Apple/Microsoft sign-up, no password) leaves the legacy account with **no usable credential** once the one moved session ends: `kh` is deleted, no `ph`/`salt` exist to copy, the `oauth` map is not copied, and `oauth:<provider>:<sub>` still points at the now-retired account, which `linkIdentity` rejects. Forgot-password issues nothing because it requires `ph`. Documents are intact but unreachable without manual KV repair. | [R] accounts.js:304-310 (copies only email/ph/salt, deletes kh), :313 (retire), oauth.js:337-340 (retired holder → 401), accounts.js:208 (reset needs `ph`); oauth.js:373-384 (OAuth accounts have no `ph`); repro R1 |
| MIG-02 | Medium | Claim is irreversible today: `kh` is deleted and no copy is kept. | [R] accounts.js:309; repro R1 |
| MIG-03 | Medium | SEC-06 guard is check-then-write over KV (not atomic) and relies on `adoc:` presence; `adoc:` TTL runs from creation and is never refreshed, while `doc:` TTL restarts on every write, so an old document can lose its index row and become invisible to both the guard and `/account/me`. | [V] accounts.js:284-288, :303; docs.js:377, :542 (adoc TTL once) vs :375, :535, :690 (doc TTL on each write); docs.js:1388-1409 (`me` lists only via adoc) |
| MIG-04 | Medium | A `life` Pro pointer **can** currently be replaced by a weaker one: `grantPro` overwrites `acct.pro` unconditionally and `/account/link` calls it with `gift`/`sub`. Revision 1 stated this as an invariant; it is not current behaviour. | [V] docs.js:77-81; index.js:208-209 |
| MIG-05 | Info | Claim kills every other session of the claiming email account (only the calling session is moved). Correct for security, but must be stated in UI copy. | [R] accounts.js:184, :316-325; repro R5 |
| MIG-06 | Info | All document-side records expire after 2 years (`DOC_TTL`), so "preserve documents" is bounded by retention unless the owner changes it (Phase E P-E-4). | [V] docs.js:13, :375-377, :535, :541-542, :582, :690 |

MIG-01 must be fixed (or claim must refuse OAuth-only accounts) **before** any claim UI is promoted. Whether any live account is already in the MIG-01 state is **[U]**: it needs a read-only owner-approved KV inventory (§7, stage S0), not done here.

---

## 1. Current data model (as built at f4f1231)

| Record (KV `PAYMENTS` unless noted) | Holds | Written by (evidence) |
|---|---|---|
| `acct:<id>` | Key account: `{kh, created, pro:null}` with `kh = SHA-256('acct-v1:'+secret)`. Email account: `{email, emailVerified, salt, ph, created, pro}`. OAuth account: `{created, pro, emailVerified, oauth:{provider:sub}, email?}`. After claim: legacy gains `email, emailVerified, ph, salt, migratedAt`, loses `kh`; claiming account gains `retiredInto`, loses `email`. | [V] docs.js:58; accounts.js:115; oauth.js:374-383; accounts.js:304-315 |
| `em:<sha256('email-v1:'+email)>` | account id | [V] accounts.js:43, :116, :311; oauth.js:326, :354, :380 |
| `oauth:<provider>:<sub>` | account id | [V] oauth.js:334, :358, :369, :384 |
| `sess:<sid>` / `sessix:<acct>` | `{acct, sh, exp, created, ua, revoked?}` / newest-20 id list; evicted ids revoked | [V] accounts.js:141-150, :155-163, :18 |
| `ver:<tok-hash>`, `rst:<tok-hash>` (+ `ver:ix:`/`rst:ix:`) | `{acct, exp}`, 24 h / 1 h, previous token deleted on reissue | [V] accounts.js:11-12, :93-101 |
| `doc:<docId>` | document; **`acct` = owner id**; `hash`, `finalHash`, `otherSigHash`, `creatorSigHash`, `signHash`, `signExp`, `viewHash`, `version`, `atts[]`; TTL 2 y restarted on each write | [V] docs.js:365-375, :535, :690, :733 |
| `ver:<docId>:<n>` | KV version rows (create/draft/send/counter), TTL 2 y | [V] docs.js:376, :541, :1027, :1061 |
| `adoc:<acct>:<revTs>:<docId>` | owner's list index; TTL 2 y **from creation only** | [V] docs.js:377, :542; deleted on erase :782 |
| `att:<docId>:…`, `invite:<docId>:…`, `notice:<docId>:…` | photos, invite log, owner notices; TTL 2 y | [V] docs.js:423, :434, :582, :1189 |
| DO `GIFT_LOCK` named `sign:<docId>` | per-document lifecycle `life` (`owner`, `status`, `gen`, `finalHash`…), `versions` (last 40), `terminalDoc`, pending ops | [V] docs.js:644-648, :849-875, :959 |
| DO `GIFT_LOCK` other names | counters `used:<acct>`, `freeip:<ipHash>:<month>`, `newacct:<ipHash>:<day>`; gift `claim` | [V] docs.js:16-19, :55, :342-347; index.js:98-117 |
| `txn:`, `sub:`, `gift:`, `links:<t>` | payment truth; Pro recomputed by `proStatus` | [V] docs.js:64-76; index.js:194-210 |
| `sc:fp-epoch:v1` | fingerprint epoch per environment, written once if absent | [V] docs.js:1243-1262 |
| `aud:<acct>:<iso>` | `{action, at}` only (no before/after), TTL 365 d | [V] accounts.js:49-52 |

Facts this design depends on:
- **Signing links** `#d=<docId>&t=<token>` are bound to the document by `signHash = SHA-256('sign-v1:'+token)`, never to an account [V] docs.js:374, :704, :1113-1117. They expire after 14 days [V] docs.js:13, :374, :701, are replaced on counter-proposal [V] :1161-1162, and are removed on cancel [V] :740. **No account operation reads or writes them** [V] (no `signHash` reference in accounts.js / oauth.js).
- **View links** `#v=` (`viewHash = SHA-256('view-v1:'+key)`) are set at signing and never expire or rotate [V] docs.js:733, :1209 (Phase E P-E-6).
- **History** lives in DO `versions` (capped at 40, oldest dropped) and in `ver:<docId>:<n>` KV rows, keyed by document id [V] docs.js:873-881, :376. Access is decided in the DO from `observed.acct`/`life.owner` [V] :861, :879-881.
- **Fingerprints** (`hash`, `finalHash`, `otherSigHash`, `creatorSigHash`, photo hashes) are checked by `fingerprintsMatch` [V] docs.js:1216-1228. Pre-epoch unfingerprinted in-person records are served with a legacy label, never rewritten (GAP-E-V1-3 policy now implemented) [V] docs.js:1229-1275.
- **Ownership** is `doc.acct`, mirrored as `life.owner` (initialised from `doc.acct`) and as the `adoc:` index [V] docs.js:694, :852-859, :377. Owner checks: PDF/status `canReadDoc` [V] :1207-1212; draft/send/invite [V] :504, :549, :567, :604; DO cancel/delete/revise/send [V] :861-862, :896-899.
- **Principals**: the router resolves session first, then bearer key [V] index.js:252-258. `readSession` → `{id, created, pro, session}` and rejects retired accounts [V] accounts.js:169-186. `auth` (key) → `{id, created, pro}` and needs `kh` [V] docs.js:32-42. Key secret format: `auth` accepts 40-60 chars, `legacyOk` 40-80 [V] docs.js:33, accounts.js:273; minted keys are `rand(32)` = 43 chars [V] docs.js:57.

## 2. Invariants every migration step must keep

Status column: **Current** = already true in code; **Target** = must be implemented/enforced.

| # | Invariant | Status |
|---|---|---|
| I1 | The legacy account id never changes; new identities attach to it. | Current for claim [V] accounts.js:310, :328 and path B [V] oauth.js:343-359 |
| I2 | `doc.acct`, `life.owner`, `adoc:` are never rewritten by migration; joins widen access via an owner set (§6). | Current: no account code writes them [V] (grep: no `doc:`/`adoc:` writes in accounts.js/oauth.js) |
| I3 | `signHash`, `viewHash`, `hash`, `finalHash`, `otherSigHash`, `creatorSigHash`, photo hashes, versions and `sc:fp-epoch:v1` are read-only to migration. Migration never sets `SC_LEGACY_FP_CUTOFF`. | Current [V]; target to keep |
| I4 | `txn:`/`sub:`/`gift:`/`links:` are never written by migration; `acct.pro` is only kept or copied; a `life` pointer is never replaced by a weaker one. | **Target.** Not current: `grantPro` overwrites unconditionally (MIG-04) |
| I5 | Every step writes an `aud:` row with before/after hashes of changed fields; no secrets. | **Target.** Current `audit` stores only `{action, at}` [V] accounts.js:49-52; claim audits only the legacy id [V] :327 |
| I6 | Every step is idempotent and refuses rather than partially applies: write new links first, retire last. | **Target.** Claim writes the legacy record before retiring the other [V] :310-315 (correct order) but is not atomic and has no compensation |
| I7 | **No account is left without a working credential.** After any step, the surviving account must have at least one of: `kh`, `ph`+`salt`, or an `oauth:` mapping that points to it. | **New. Violated today** by MIG-01 |
| I8 | No bulk/offline migration of production data in V2 preview work; user-initiated only; production needs separate owner approval. | Policy |

## 3. Migration paths (verified)

| Path | Exists | What actually happens at f4f1231 | Gaps |
|---|---|---|---|
| **A. Claim key into a fresh email account** `POST /account/claim` | Yes | Requires a **session** principal (key principal → 401) [R] accounts.js:291, repro R6; email verified [V] :293; valid key [V] :295-296, :272-282; refuses if legacy already has a different verified email (409) [V] :298; idempotent "already" answers [V] :299-300; **SEC-06**: refuses 409 `claim-would-strand` if the signed-in account has any `acct.pro` pointer or any `adoc:` row [V] :284-288, :303. Then copies `email, emailVerified, ph, salt`, sets `migratedAt`, deletes `kh` [V] :304-310; repoints `em:` [V] :311; marks caller `retiredInto`, drops its email [V] :313-315; moves only the calling session [V] :316-325; audits `claim` on legacy id [V] :327. | MIG-01 (OAuth-only lockout), MIG-02 (irreversible), MIG-03 (guard race / adoc expiry), MIG-05 (other sessions die), I5 |
| **B. Link a provider while signed in with a key** `/account/oauth/<p>/start` with the key as `Authorization` | Yes | Router passes the key principal to `start` [V] index.js:279; state row stores `acct` [V] oauth.js:180-183; callback uses `row.acct` (and rejects a different header principal, 409) [V] oauth.js:412-416; `linkIdentity` adds `oauth[p]`, and email only if no account holds it [V] oauth.js:343-359; `kh` kept. Later provider login resolves to the legacy id [V] oauth.js:337-341. Refuses if the provider identity belongs to another account [V] :338. | No audit row (I5). This is today's **safest** recovery path: it adds a credential without removing one |
| **C. Join two accounts that both own data** | No | Refused by SEC-06 | §6 owner-set proposal |
| **D. Key rotation / revocation** | No | Only claim retires a key (`delete old.kh`) [V] accounts.js:309 | §5 |

## 4. Recovery (verified)

| Situation | Today (evidence) | Target |
|---|---|---|
| Forgot password, account with `ph` | `forgot` issues 1 h single-use `rst:` token only if `acct.ph` [V] accounts.js:202-213; `reset` sets new hash, marks email verified, revokes all indexed sessions [V] :216-241; previous token invalidated on reissue [V] :97-98 | Keep. SEC-22 timing |
| OAuth-only account | No password reset path by design (`ph` absent) [V] :208; recovery = provider login [V] oauth.js:337-341 | Keep, but MIG-01 must not break the provider mapping |
| **OAuth-only account after claim** | **No path**: provider login rejected (mapping points at retired id), no reset, key deleted [R] repro R1 | Fix (§5.1) |
| Lost browser, unclaimed key | None; key is the only credential [V] docs.js:32-42 | Prompt path B or A while the key is present. Never "recover by document/signing link" (a signing link holder would take the account) |
| Revoke a session | `/account/session/revoke` [V] index.js:289, accounts.js:262-270; logout [V] :243-249; eviction revokes [V] :155-163; 90-day absolute cap [V] :15, :164-167, :180 | Keep. KV propagation (SEC-14) [U] for exact delay |
| Revoke a leaked key | Impossible except by claim [V] accounts.js:309 | §5.2 rotation |

Recovery-token rules (spec 4.3): random `rand(32)` via `crypto.getRandomValues` [V] docs.js:10, accounts.js:94 · expiring 24 h / 1 h [V] accounts.js:11-12, :192, :221 · single use by KV delete [V] :197, :229 (subject to SEC-14 [U]) · bound to account `{acct}` [V] :99 · identical response bodies [V] :105-120, :202-213, timing differs (SEC-22) · tokens not logged [V] (only `sc-unhandled` class name is logged, index.js:220; no token in `console.*` in accounts.js) — full log audit is SEC-16 [U] beyond these files.

## 5. Proposed changes (Phase 2, Gatekeeper owns accounts.js/oauth.js) [P]

### 5.1 Fix MIG-01 (claim must keep a credential) — prerequisite for any claim UI
Option 1 (recommended): in `claim`, before retiring the caller, copy `current.oauth` into `old.oauth` (refuse 409 `claim-provider-conflict` if `old.oauth[p]` exists with a different sub), then re-point each `oauth:<p>:<sub>` to `legacy.id`; write order: `acct:<legacy>` → `oauth:` mappings → `em:` → retire caller. Option 2: refuse with 409 `claim-needs-credential` when `!current.ph && !current.oauth`. In both, assert I7 before deleting `kh` (if the assertion fails, keep `kh` and refuse).
Repair for any existing MIG-01 accounts is a per-account support action (re-point `oauth:` rows to `retiredInto`), audited, owner-approved; scope is [U] until stage S0.

### 5.2 Key rotation and retirement (SEC-10, Phase E P-E-6)
- `POST /account/key/rotate` (key principal only): new `rand(32)` secret (43 chars, fits both regexes), replace `kh`, keep `khRetired: [{hash, at, reason}]`, audit before/after hashes. Old key fails at once subject to KV propagation [U].
- Claim keeps `khRetired` too (fixes MIG-02); reversal = Ops Console support action at `STAFF_MANAGE` level restoring `kh` and clearing the email link, audited. A hash is not a secret.
- No forced expiry of unclaimed keys (would strand customers). Inactivity expiry with notice is an owner decision (D3).
- After path B the key keeps working today [V]; whether to retire it is owner decision D2.

### 5.3 Harden SEC-06 (MIG-03)
- Serialise claim per account pair through a DO lock (e.g. `GIFT_LOCK` name `claim:<legacyId>`), re-run `ownsData` inside it, and have `createDoc`/`saveDraft` refuse for an account with a pending claim marker; or accept the race and document it (owner decision D7).
- Refresh the `adoc:` TTL whenever `doc:` is rewritten (coordinator-integrated docs.js change, flagged), or make `ownsData` also consult a durable per-account counter (`used:<acct>` via `lock(...,{op:'get'})`, docs.js:1383) so expired index rows still count.

### 5.4 Enforce I4 (MIG-04)
`grantPro` must not replace a `life` pointer whose `proStatus` is live with `gift`/`sub`; keep the weaker one in `proAlt`. Payment code is out of Phase 1 scope (no payment changes) — flag to coordinator/owner.

### 5.5 Audit (I5)
Extend `audit(env, acct, action, detail)` with before/after hashes; audit both ids on claim, and path B links.

## 6. Owner-set design for path C (proposal, not implemented) [P]
Unchanged in substance from revision 1: survivor (older legacy id) gets `mergedFrom:[id…]`, the other `retiredInto`; owner checks become `doc.acct === principal.id || doc.acct ∈ principal.mergedFrom` at `canReadDoc` (docs.js:1211), DO `owns` (:861) and the stricter `observed.acct === body.acct` checks (:871, :896, :898, :929), `readDraft`/`saveDraft`/`sendDraft`/`inviteDoc` (:504, :549, :567, :604), and `me` (list both `adoc:` prefixes, :1388). The DO receives `body.acct` as a single id today, so the router must pass the alias set — a coordinator-integrated change to index.js and docs.js. No document, DO or index is rewritten; reversible by removing the alias. Pro: strongest live entitlement wins, other kept in `proAlt`. Counters summed for display only. Requires owner approval (D6).

## 7. Migration stages, validation, rollback

| Stage | What | Validation (must all pass) | Rollback |
|---|---|---|---|
| **S0 Inventory** (read-only, owner-approved, preview first) | Count: key-only accounts; claimed accounts; OAuth-only accounts with `retiredInto` targets lacking `ph`/`kh` (MIG-01 victims); `doc:` rows whose `adoc:` row is missing; accounts with `pro.type` downgraded from `life` (needs txn lookup). Script reads only, writes a local report, no customer data in output (counts + hashed ids). Note the `ver:` prefix is shared by verify tokens (`ver:<64-hex>`, accounts.js:99) and document versions (`ver:<docId>:<n>`, docs.js:376), so prefix scans must distinguish them. | Script run twice gives identical counts; zero writes (verified by KV write metrics) | None needed |
| **S1 Fix claim** (5.1, 5.2 `khRetired`, 5.5) | Code change, tests | Repro R1 inverted: after claim from an OAuth-only account, provider login reaches legacy id; `khRetired` present; I7 assertion test; existing accounts test 6 and SEC-06 ×4 still pass | Revert code; records written with extra fields (`khRetired`, copied `oauth`) are additive and harmless to old code |
| **S2 Repair MIG-01 victims** (if S0 finds any) | Per-account support action, audited | Each repaired account: provider login → legacy id; docs/PDF/verify unchanged; fingerprints recomputed match | Restore the previous `oauth:` value from the audit row |
| **S3 Promote path B / claim UI** (Phase 4) | UI only | Browser test: key user links Google, signs in on second device, sees same documents, PDF fingerprints unchanged | UI flag off |
| **S4 Key rotation** (5.2) | New endpoint | Old key 401, new key opens same id/docs; signing links and view links of that account's documents still work | Restore `kh` from `khRetired` |
| **S5 B5 warn** (§8) | `CREATE_AUTH_MODE=warn` on preview | Header + audit appear; zero behaviour change | Set `off` |
| **S6 B5 enforce** | `enforce` on preview, then owner decides production | Full matrix §9 test 5; legacy access preserved in every cell | Set `off` (no data change) |
| **S7 Path C** | Owner-set | §9 test 4 | Remove alias |

Global checks after every stage: for a sample of documents, `/doc/verify` result unchanged; `signHash`/`viewHash`/`finalHash` byte-identical before/after; `sc:fp-epoch:v1` unchanged; `txn:`/`sub:`/`gift:` untouched; no account violates I7.

## 8. Authenticated document creation: B5 / SEC-09 contract

### 8.1 Current boundary (evidence, f4f1231)
- `POST /account/new` (index.js:261) mints `{id, key}` for anyone. Durable limit: DO counter 5 per IP-hash per day (docs.js:13, :53-56). Additional **per-isolate, in-memory** limits apply to all `/doc/*` and `/account/*` calls: 300/min per IP ceiling, 60/min anonymous per IP, 120/min per account, 8 auth failures per IP (index.js:10, :39, :251-260) — these reset per isolate and are not durable (SEC-11; Phase E's "60 per minute per IP" finding is this `anonPerIp` bucket).
- The principal gate (index.js:281-285) accepts any principal, session or key. Creation routes behind it: `/doc/create` (:296), `/doc/draft` POST (:298), `/doc/send` (:299).
- Free allowance: 3 per account (`used:<acct>`) plus 10 per IP-hash per month (`freeip:`) (docs.js:13, :342-347 for create, :480-485 for send). Volume control, not authentication.

### 8.2 Required boundary (Phase 2/4)

| Action | Who may do it after enforcement |
|---|---|
| Create/publish a **new** document | Session principal with verified email or linked OAuth identity, OR grandfathered key: `acct.created < LEGACY_CREATE_CUTOFF` (D4). Revision 1 also allowed "owns at least one document"; **dropped** as the sole test because it depends on `adoc:` rows that expire (MIG-03) — use `created` or a durable `used:<acct>` count instead |
| Edit, send, cancel, delete, invite, accept, compare, history, PDF, status, list **existing** documents | Owner principal, session or key, as today. Never removed by B5 |
| Sign, decline, counter | Signing-link holder, no account (unchanged) [V] docs.js:1110-1125, :1192-1201 |
| Explore builder without saving | Anyone, client-side, labelled "not saved" |

### 8.3 Interface contract
- Principal shape: `{ id, kind:'session'|'key', session?, created, pro, emailVerified, hasOAuth }`. Today `readSession` returns `{id, created, pro, session}` (accounts.js:185) and `auth` `{id, created, pro}` (docs.js:41); both already read `acct:` so adding `emailVerified`/`hasOAuth`/`kind` costs no extra KV read [V].
- Pure `policy.js`: `canCreate(principal, {now, cutoff, mode}) → {ok:true} | {ok:false, status, error}`.
- `CREATE_AUTH_MODE` = `off` (default) | `warn` (allow + `X-SC-Create-Auth: would-block` + audit) | `enforce`. Each change needs owner approval.
- Errors: `401 sign-in-required`, `403 email-unverified`; bodies must not reveal whether a key exists.
- `/doc/send` of an **existing** draft created before enforcement must be allowed for its owner (it is "existing", not new); the policy applies to `/doc/create` and `/doc/draft` without `d`.
- Rollback: `CREATE_AUTH_MODE=off`, no data change.

### 8.4 Ownership and sequencing
| Step | Phase | Lead | Files |
|---|---|---|---|
| MIG-01 fix, `khRetired`, audit detail, rotation | 2 | SC Gatekeeper | accounts.js, oauth.js; coordinator for index.js |
| `adoc:` TTL refresh, alias-aware owner checks | 2 | Coordinator (docs.js is coordinator-integrated), SC Agreements patch | docs.js |
| `kind` on principals, `policy.js`, flag, API tests | 2 | SC Gatekeeper | accounts.js, docs.js `auth`, policy.js |
| Builder gating, claim/link prompts | 4 | SC Agreements + SC Designer | site/* |
| warn → enforce on preview | after Phase 4 tests | Coordinator, owner approval | preview vars |
| Production | not in mandate | Owner | — |

## 9. Test plan

1. Claim into fresh **password** account: id, docs, signing link, view link, history, fingerprints, Pro unchanged (existing accounts test 6; SEC-06 ×4 in worker/test/phase1-security.mjs:106-121).
2. **New:** claim from an **OAuth-only** account keeps a working provider login (inverts repro R1); I7 assertion.
3. **New:** claim kills other sessions of the retired account (repro R5) — keep as regression.
4. Claim refused when caller owns data (covered, SEC-06); **new:** caller whose `adoc:` row expired but `doc:` exists is still refused.
5. Path B keeps `kh`, adds provider; later provider login reaches the legacy id.
6. Owner set (§6): both prefixes listed; PDF/cancel allowed; foreign ids refused.
7. `CREATE_AUTH_MODE` matrix (off/warn/enforce × verified session / unverified session / OAuth session / key pre-cutoff / key post-cutoff / none) with legacy access preserved in every cell.
8. Key rotation: old key 401, new key same id/docs; `khRetired` restore works.
9. `life` entitlement survives every path, and `/account/link` with a gift cannot downgrade a live `life` (fails today, MIG-04).
10. Integrity: before/after each migration step, `/doc/verify` and PDF fingerprints identical; legacy-unverifiable records keep their label.

## 10. Unresolved owner decisions

| ID | Decision |
|---|---|
| D1 | MIG-01 fix: copy provider identities on claim (recommended) or refuse OAuth-only claims; and approve a read-only S0 inventory to find existing victims |
| D2 | After path B, keep the bearer key working (today) or retire it |
| D3 | Key and view-link expiry/revocation policy (SEC-10, P-E-6): rotation only, or inactivity expiry with notice |
| D4 | B5: `LEGACY_CREATE_CUTOFF`, transition-window length, whether `/account/new` stops minting under `enforce` |
| D5 | Protect `life` from downgrade in `grantPro` (touches payment flow; needs explicit owner approval) |
| D6 | Approve path C owner-set merge for Phase 2 |
| D7 | Claim race (MIG-03): DO-serialise claim or accept and document |
| D8 | Retention: 2-year TTL on documents and the `adoc:`/photo TTL misalignment (P-E-4) |
| D9 | Production fingerprint epoch: deploy-time `sc:fp-epoch:v1` (default) or pin `SC_LEGACY_FP_CUTOFF` (P-E-3 follow-up) |
