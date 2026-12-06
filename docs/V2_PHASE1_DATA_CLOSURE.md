# SignedChange V2: Phase 1 closure, data migration and ownership (Minibot 4)

Code basis: `ee8607f6f0035a32cc0d57da7c223b4846a6221e` (checked locally with `git rev-parse HEAD`, clean tree; remote not queried). Author: SC Agreements (Minibot 4), 6 Dec 2026, WAT.
**Report only.** No migration was run. No code, KV, Durable Object, D1, Cloudflare, PayPal or Gemini resource was touched, no mail was sent and no live account was created. **Status of every item: not ACCEPTED.** It needs SC Inspector review.

**Evidence types:**
- `file:line` means the code was read at ee8607f.
- **R-xx** means a local Miniflare reproduction against an esbuild bundle of ee8607f: script `data-closure-repro.mjs`, 16/16 on Node 24.22.1 and on Node 22.23.5.
- **T:** means an existing repo test, run on the same bundle:
  - `worker/test/accounts.mjs`: 42/42 on Node 24 and Node 22.
  - `worker/test/phase1-security.mjs`: 41/41 on both.
  - `worker/test/phase1-claim-oauth-regressions.mjs`: 10/10 on both.
- **UNVERIFIED** means it can't be shown from the repo, for example live data or platform timing.
- Reproduction PASS means "current behaviour is as described", including when the behaviour is a defect.
- Some reproductions seed records directly, using the exact shapes the cited code writes: an OAuth account, a Lifetime pointer, a redeemed gift, and deleting an `adoc:` row to stand in for TTL expiry. No full OAuth callback or PayPal flow was run.

Evidence files, outside the repo: `<reports>/phase1-closure/data/evidence/`, holding the script and the Node 22 and Node 24 logs. Scratch build: `<box-scratch>/agreements-scratch/`.

---

## 1. Summary

| # | Topic | Result at ee8607f |
|---|---|---|
| 1 | `ownsData()` / `adoc:` (Inspector F4) | A forged or stale `adoc:` row **cannot grant** access; it can only **deny** a claim (fails closed). A **missing or expired** `adoc:` row **lets a stranding claim through, and the documents are orphaned** (R-A1). **Code defect DEF-1.** |
| 2 | Legacy bearer-key migration | The account id is kept, the key is retired on claim, and a retired key is refused (SEC-27). Claim still can't be undone (`kh` deleted, no copy kept). The audit row has no detail. |
| 3 | Provider-only accounts (MIG-01) | **Interim fix in place:** `409 claim-oauth-only`, nothing moved (R-B1; T: accounts 17, SEC-24). **What's left (DEF-3):** a *password* account that also has a linked provider can claim, and its provider sign-in is stranded on the retired account (R-B2). |
| 4 | Claim races (MIG-03 / D7) | **Reproduced.** A claim racing a draft from the same session created the document under the retiring id in 7/20 runs on Node 24 and 6/20 on Node 22, leaving it orphaned. A double claim of one key gave two successes, with inconsistent `em:` records, in 2/20 runs on Node 24 and 0/20 on Node 22. **Code defect DEF-2.** |
| 5 | Lifetime downgrade (MIG-04 / D5) | **Reproduced.** `/account/link` with a gift replaces a live `life` pointer. When the gift is later revoked, the Lifetime buyer shows no Pro. The `txn:` record is untouched. **Code defect DEF-4**, but it touches payments, so it needs owner approval. |
| 6 | Retention (D8 / P-E-4) | **Reproduced.** The `doc:` TTL restarts at send, but `adoc:` and the photo blob keep the draft-time TTL (R-E1). Long-lived documents can lose their list row and their photos before the body expires. **DEF-5**, plus owner decision O-4. |
| 7 | Fingerprint epoch (D9) | The code hasn't changed since Phase G. The rollout window, different epochs across instances, and records with no `created` date are risks. **Owner decision O-5**, plus UNVERIFIED live state. |
| 8 | Design doc proposals | None rewrites `doc.acct` or `signHash`. Three proposals need corrections to avoid orphaning or wrongly transferring access (§4). All `file:line` references in the design doc are still at f4f1231 and are stale (§5). |
| 9 | Invited signing links | Not touched by any account path. They survive the claim and the orphaning (R-A1 `/doc/get` 200). `accounts.js` and `oauth.js` contain no `signHash`/`viewHash`/`doc:` reference. Their only `adoc:` use is the read at accounts.js:429. |

---

## 2. Findings with evidence

### 2.1 `ownsData()` and the `adoc:` index (F4)
- **Code:** `ownsData` (accounts.js:427-431) returns true if `acct.pro` is set (any pointer, live or not) or if any `adoc:<id>:` key exists (`list limit 1`). It is used only by `claim` (accounts.js:448), and only to *refuse*.
- **Where `adoc:` rows come from:** they are written only on create and draft (docs.js:378, :543), with a 2-year TTL set once. They are deleted only by `eraseDoc` (docs.js:783), which lists without pagination. No endpoint takes an `adoc:` key from the client.
- **Can a row grant access? No.**
  - `me` uses `adoc:` only as a list of candidates. It re-checks `d.acct === acct.id` or `snapshot.acct === acct.id` before listing (docs.js:1401, :1406, :1410).
  - PDF and status use `canReadDoc`, which checks `doc.acct` (docs.js:1208-1213).
  - Draft, send, invite and cancel/delete check `doc.acct` or the DO owner (docs.js:505, :550, :568, :605, :862-897).
  - **R-A2:** a forged row on account X pointing at a victim's document gave: not listed, PDF 404, draft 404, cancel 404. A forged cursor is already covered by T: `phase1-testing-gaps.mjs:80` (not re-run here).
- **Can a row deny wrongly? Yes, but it fails closed.**
  - R-A2: a forged or stale row makes a legitimate claim return `409 claim-would-strand`.
  - Stale rows can also come from `eraseDoc` missing a row past the first KV list page (more than 1,000 rows). That is inferred from the code at docs.js:783 and is UNVERIFIED by test.
- **Missing row: the dangerous direction.**
  - **R-A1:** with the session account's `adoc:` row deleted (standing in for expiry), the claim returns 200.
  - The document keeps `doc.acct` set to the retired id. The owner gets PDF 404, status 404 and an empty list, through both the moved session and a fresh login, because `readSession` and `auth` refuse retired accounts (accounts.js:313; docs.js:36).
  - The signer's link still works (200). Nothing is deleted, but **the owner can't reach the document without a manual repair.**
  - Rows can go missing naturally because of DEF-5 (TTL misalignment).
  - R-A3: a cancelled document keeps its row, and a deleted document loses it, which is correct.

### 2.2 Legacy bearer-key migration
- **Keys and the claim:**
  - A key account is `{kh, created, pro}` (docs.js:58).
  - The claim copies `email`, `ph`, `salt`, `alg` and `iter` onto the legacy record, deletes `kh`, re-points `em:`, retires the caller and moves only the calling session (accounts.js:454-477).
  - The account id is kept. T: phase1-security "SEC-06 claim into a fresh account still works and keeps the legacy id": PASS.
- **Retired keys:** `auth` refuses a record with `retiredInto` (docs.js:36). T: accounts "20 SEC-27 a retired account key no longer authenticates": PASS.
- **No undo:** `kh` is deleted with no `khRetired` copy (accounts.js:461). Path A is irreversible. That's MIG-02, still open.
- **Audit:** `audit` stores only `{action, at}` (accounts.js:79-82), and the claim audits only the legacy id (accounts.js:478). Owner-approved repairs (§4) need before/after detail, which doesn't exist. Tracked as DEF-6.

### 2.3 Provider-only accounts (MIG-01)
- **Fixed for provider-only accounts:**
  - accounts.js:449-453 refuses with `409 claim-oauth-only` when the caller has no `ph`. `kh` is kept and the key still works.
  - R-B1 PASS. T: accounts "17 MIG-01 an OAuth-only account cannot claim a key": PASS. T: claim-oauth-regressions SEC-24 ×2: PASS.
- **Still open (DEF-3, "MIG-01b"):**
  - A password account that has *also* linked a provider (shape written by oauth.js:393-403) can claim (200).
  - The legacy record gets the password but **not** the `oauth` map, and `oauth:google:<sub>` still points at the retired id (R-B2).
  - A later sign-in with that provider hits `linkIdentity`'s existing-mapping branch, which rejects the retired account (oauth.js:382-385). It never reaches the email-holder branch.
  - The owner keeps the password, so at least one sign-in method survives. But **the provider sign-in is silently lost.** The rejection step is read from the code, not executed.
- **SEC-30 interaction (new since f4f1231):**
  - A cold OAuth sign-in to an email-holder account clears its password and revokes its sessions (oauth.js:412-423).
  - For a claimed legacy account (email + password), that swaps the password for the provider sign-in, so it never leaves the account with no way to sign in.
  - Ownership is unchanged. T: oauth "5 SEC-30 …" exists but was not re-run here.

### 2.4 Claim races (MIG-03 / D7)
- **Cause:** the claim is a series of separate KV reads and writes with no lock: `ownsData` check (accounts.js:448), then legacy write (:462), `em:` write (:463), retire (:468).
- **R-C2, claim racing a draft from the same session:** a document was created under the retiring id in 7/20 runs (Node 24) and 6/20 (Node 22). Each such document is orphaned exactly like R-A1.
- **R-C1, two sessions claiming the same key:** both got 200 in 2/20 runs (Node 24) and 0/20 (Node 22). In those runs both emails map to the legacy id, but the legacy record holds only one email and password. Only holders of the same key can trigger this; it gives no new access, but the account state ends up inconsistent.
- **Caveat:** Miniflare runs a single local instance. How often this happens in production is **UNVERIFIED**.

### 2.5 Lifetime entitlements (MIG-04 / D5)
- **Code:**
  - `grantPro` overwrites `a.pro` without conditions (docs.js:78-82).
  - `linkToken` maps a gift token to `{type:'gift'}` and a subscription token to `{type:'sub'}` (index.js:194-204).
  - `proStatus` for `life` needs a live, non-subscription `txn:` record (docs.js:64-76).
- **R-D1:** with a live `life` pointer, the account showed `{"plan":"lifetime"}`. After linking a redeemed gift, the stored pointer became `gift`. After the gift was revoked, `/account/me` showed `pro:null`. The `txn:` record was untouched, so the Lifetime purchase can be re-attached by its token, subject to the 3-account `links:` cap at index.js:199-200.
- **Not reproduced:** the same downgrade path for a subscription token (index.js:201) and for the subscription webhook (index.js:170). Both are read from the code only.
- No entitlement record is lost; only the account's pointer is.

### 2.6 Retention alignment (D8 / P-E-4)
- **Code:**
  - Everything uses `DOC_TTL` = 2 years (docs.js:13).
  - The `doc:` record is rewritten with a fresh TTL at create, draft and every coordinator write (docs.js:376, :536, :691).
  - `adoc:` gets its TTL only at create and draft (docs.js:378, :543).
  - `putPhotoBlob` skips the write when the bytes are unchanged, so it keeps the photo's first TTL (docs.js:417-424).
- **R-E1:** with send 2.5 s after the draft, the expiry times were doc 1859660293, adoc 1859660290, ver1 1859660293, photo 1859660290 (seconds). The document body outlives its list row and its photo.
- **Effects:**
  - Once the photo expires, `fingerprintsMatch` fails, because `loadPhoto` returns null (docs.js:459-469, and the integrity check in `fingerprintsMatch`). The document then reports an integrity failure.
  - Once `adoc:` expires, `me` hides the document, and `ownsData` stops counting it (§2.1).
- Real-world size: up to the time between draft and the last write, which can be months. Impact on live data is UNVERIFIED.

### 2.7 Fingerprint epoch (D9)
- **Code (unchanged since f4f1231):**
  - `fingerprintEpoch` (docs.js:1246-1263) uses `SC_LEGACY_FP_CUTOFF` when set. Otherwise it reads or writes `sc:fp-epoch:v1` once and keeps the result in each instance's memory.
  - It is first written at an in-person create (docs.js:349) or at the first `legacyUnverifiable` call (docs.js:1267).
  - `legacyUnverifiable` (docs.js:1264-1275) needs `Date.parse(doc.created) < epoch`.
- **Concerns** (from reading the code; none reproduced):
  1. **Rollout window:** if any instance still runs the old code after the new code has stamped the epoch, unfingerprinted in-person records it writes are post-epoch. They become integrity failures (409), not "legacy".
  2. **Different epochs across instances:** two instances can stamp seconds apart before KV settles. Each keeps its own value, so a record created in that gap may be judged differently. The window is tiny.
  3. **No `created` date:** a record without a parsable `created` gives NaN, which is never "legacy", so it fails integrity. Whether such records exist is UNVERIFIED.
  4. **Live state:** whether preview already has `sc:fp-epoch:v1`, and its value, is UNVERIFIED (no KV access).

---

## 3. CODE DEFECTS (file, function, proposed fix)

| ID | Severity | File / function | Defect | Proposed fix | Owner | Status |
|---|---|---|---|---|---|---|
| DEF-1 | Medium | `worker/src/accounts.js` `ownsData` (427-431) + `claim` (448) | Guard trusts `adoc:` alone; a missing or expired row lets a claim orphan documents (R-A1) | Also treat the account as owning data if the durable DO counter `used:<id>` > 0 (`lock(env,'used:'+id,{op:'get'})`, as `me` already does at docs.js:1384). That fails closed. Keep the `adoc:` check. | SC Gatekeeper | Tested locally (reproduced); not fixed |
| DEF-2 | Medium | `accounts.js` `claim` (433-480) | Not atomic; claim racing a create orphans documents (R-C2) and a double claim gives inconsistent `em:` records (R-C1) | Serialise per caller and per legacy id through a `GIFT_LOCK` claim DO (for example `claim:<legacyId>` holding the caller id). Re-check `ownsData` inside it. Write a `claimPending:<sessionId>` marker that `createDoc`/`saveDraft` refuse (409) while it is set. Re-read `legacy.acct.kh` inside the lock. | SC Gatekeeper; docs.js check by the coordinator | Tested locally; not fixed. D7 decides between this and accepting the race |
| DEF-3 | Medium | `accounts.js` `claim` (454-468) | Provider links of a password caller are not moved (R-B2) | Copy `current.oauth` into `old.oauth` (refuse 409 on a provider conflict) and re-point each `oauth:<p>:<sub>` to `legacy.id` *before* retiring the caller. Or extend the interim refusal to `current.oauth` non-empty. | SC Gatekeeper (D1) | Tested locally; not fixed |
| DEF-4 | Medium (payment-adjacent) | `worker/src/docs.js` `grantPro` (78-82); callers index.js:170, :190, :202 | Live `life` replaced by a weaker pointer (R-D1) | In `grantPro`, if the existing pointer is `life` and `proStatus` is live and the new type isn't `life`, keep it and store the new one in `proAlt`. | Coordinator (docs.js); **owner approval required** (payment flow) | Tested locally; not fixed |
| DEF-5 | Low-Medium | `docs.js` `putPhotoBlob` (417-424); `adoc:` writes (378, 543); `doc:` writes (376, 536, 691) | TTL misalignment (R-E1) | Whenever `doc:` is written, refresh the TTL of its `adoc:` row and of every `att:<id>:h:<hash>` blob it references (re-put with the same value). Never shorten a TTL. | Coordinator (docs.js) | Tested locally; not fixed. Retention length is O-4 |
| DEF-6 | Low | `accounts.js` `audit` (79-82), `claim` (478) | No before/after detail; the retired id isn't audited | `audit(env, acct, action, detail)` with hashed before/after; audit both ids on claim | SC Gatekeeper | Inspected; not fixed |
| DEF-7 | Low | `docs.js` `eraseDoc` (783) | `adoc:` delete lists one page only | Paginate with `cursor` until `list_complete` | Coordinator | Inspected only (UNVERIFIED by test) |

None of these fixes rewrites `doc.acct`, `life.owner`, `signHash`, `viewHash`, fingerprints or payment records.

## 4. Proposed migrations in the design doc: orphan, transfer and link risk

| Design item | Orphan / transfer / link risk | Required correction |
|---|---|---|
| §5.1 copy provider identities | Safe if conflicts are refused. It also fixes DEF-3. | Apply to *every* caller with `oauth`, not only provider-only accounts |
| §5.2 claim reversal ("restore `kh`, clear email link") | **Could orphan.** Reversal as written doesn't un-retire the caller or restore `em:` to its old id. Any documents created under the caller (R-A1/R-C2 cases) stay unreachable, and the email ends up unmapped. | Reversal must restore the caller's `email`, `em:` mapping and remove `retiredInto`, using the audit detail from DEF-6. So DEF-6 is a prerequisite. |
| §5.3 `adoc:` TTL refresh / `used:` counter | Safe; fails closed | Same as DEF-1/DEF-5 |
| §6 owner-set merge | **Wrong transfer risk** if `mergedFrom` can be set without proving both credentials. Missing the alias at the strict DO checks (docs.js:871-929) leaves documents readable but not cancellable, so nothing is orphaned. | `mergedFrom` may only be written server-side after both credentials are proven in one request, and audited. Add tests that a foreign id in `mergedFrom` from any client input is ignored. |
| §7 S2 repair (re-point `oauth:` to `retiredInto` target) | **Wrong transfer** if a `retiredInto` chain is wrong or stale. Today there's no audit detail to check it against. | Check that the target's `migratedAt` and the `aud:<target>` claim row exist, refuse chains (more than one hop), dry-run first. S0 inventory first (O-1). |
| §8 B5 creation contract | Doesn't change ownership. The "existing drafts may be sent" rule keeps links valid. | None |
| Signing links | No proposal touches `signHash`, `signExp` or `viewHash`, and orphaning keeps links working (R-A1). An orphaned *pending* document can still be signed, but its owner can't see the result: a real harm. | Fix DEF-1/DEF-2 before promoting the claim UI |

## 5. Stale claims in `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` (vs ee8607f)

1. **All `file:line` references** are at f4f1231, as its own integration note admits. Examples that moved:
   - accounts.js `claim` 290-329 → 433-480; `ownsData` 284-288 → 427-431; `legacyOk` 272-282 → 415-425; `readSession` 169-186 → 292-318; `audit` 49-52 → 79-82; `forgot` reset gate :208 → :345.
   - oauth.js `linkIdentity` 333-386 → 378-…
   - index.js `/account/new` 261 → 265; claim route 290 → 294; create/draft/send 296/298/299 → 300/302/303; `linkToken` 201-210 → 194-204; `DOC_LIMITS` :39 → :27.
   - docs.js `grantPro` 77-81 → 78-82; `adoc:` 377/542 → 378/543; `canReadDoc` 1207-1212 → 1208-1213; `me` 1381 → 1382.
2. §0 and §3 present MIG-01 as an open "High" lockout. It is now **refused (409 `claim-oauth-only`)** for provider-only callers. What's left is DEF-3 (provider link lost for password+provider callers).
3. §1 "`auth` (key) needs `kh`": it now **also refuses `retiredInto`** (docs.js:36, SEC-27).
4. §1 and §3: the claim now also copies `alg`/`iter` (accounts.js:458-459) and deletes `kh` on the retired caller (:467). Session moves go through `addToSessionIndex` (:475).
5. §2 I7 "Violated today": it now holds for provider-only callers. It is still partly unmet for provider *links* (DEF-3).
6. §3 and §4 don't mention **SEC-30**: a cold OAuth sign-in clears the holder's password and revokes its sessions (oauth.js:412-423). That changes the recovery table: a claimed legacy account that later uses a cold Google sign-in loses its password.
7. §4 `readSession` also refuses sessions born before `acct.sva` (accounts.js:316, SEC-26). The forgot flow is mail-capped (accounts.js:345, `takeMailSlot`).
8. §5.2 reversal text is incomplete (§4 above).
9. §8.1 rate-limit references now live in `worker/src/ratelimit.js` and index.js:27 (`DOC_LIMITS`, which now includes `authFailHardPerIp`). The "per-isolate in-memory" description should be re-checked against `ratelimit.js` by SC Admin. It is **UNVERIFIED** in this report.

## 6. OWNER-DECISION items (not code defects)

| ID | Decision |
|---|---|
| O-1 (D1) | Copy provider identities on claim (DEF-3 fix, recommended) or keep refusing. Approve a **read-only S0 inventory** (counts and hashed ids only) to find: accounts stranded by a pre-ee8607f MIG-01 claim; documents whose `doc.acct` is a retired id (R-A1/R-C2 victims); `doc:` rows with no `adoc:` row; `life` pointers replaced by weaker ones. None of this can be verified without it. |
| O-2 (D7) | Lock the claim through a DO (DEF-2) or accept and document the race |
| O-3 (D5) | Approve the payment-adjacent `grantPro` change (DEF-4), and how to restore any downgraded Lifetime buyers found in S0 |
| O-4 (D8) | Retention length (2 years) for documents, photos, versions and index rows, and whether signed agreements should outlive it |
| O-5 (D9) | Production epoch: pin `SC_LEGACY_FP_CUTOFF` to a timestamp *after* the last old-code instance is drained (recommended, because it removes the rollout-window risk), or accept the deploy-time stamp |
| O-6 (D2/D3) | Whether a key keeps working after a provider is linked; key and view-link expiry policy |
| O-7 | Approve claim reversal as a support action only after DEF-6 (audit detail) exists |

## 7. Statuses

| Item | Status |
|---|---|
| F4 / DEF-1 | Tested locally (reproduced); open |
| MIG-01 interim refusal | Implemented in ee8607f (not by this report); tested locally (R-B1, accounts 17, SEC-24); not ACCEPTED |
| DEF-3 (MIG-01b) | Tested locally; open |
| MIG-02 irreversible claim | Inspected; open |
| DEF-2 (MIG-03 race) | Tested locally; open |
| DEF-4 (MIG-04) | Tested locally; open; owner approval needed |
| DEF-5 (D8) | Tested locally; open |
| DEF-6, DEF-7 | Inspected; open |
| D9 epoch concerns | Inspected; UNVERIFIED live state |
| Design doc §5 corrections | Not done in the repo (report only) |

## 8. Limitations
- Seeded records (§ header) stand in for OAuth callbacks, PayPal and gift redemption, and TTL expiry. The provider-login rejection after DEF-3 is read from the code (oauth.js:382-385), not executed.
- How often the races happen in production, platform KV timing, and all live-data impact are UNVERIFIED.
- `oauth.mjs` (SEC-30) and `phase1-testing-gaps.mjs` were cited but not re-run. `scripts/test-all.mjs` was not run (report only, usage-sensitive).
- I recommend SC Messenger port `data-closure-repro.mjs` into `worker/test/`, with the DEF cases as expected failures until they are fixed.

## Integrator note (Phase 1 closure, 6 Dec 2026, WAT)

Added by the closure integrator (Grok Bot). The author's text is unchanged except that absolute box paths were replaced with placeholders. Closure commit `00264a1` (CI run 47702507158 failed on two test-stability issues; the follow-up commit `20d8839` passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`), see the final test report). Evidence: Tested locally only. No S0 inventory or production read was run.

| Defect / item | Outcome | Evidence |
|---|---|---|
| DEF-1 `ownsData` trusts `adoc:` alone | **Implemented as proposed.** It still checks `acct.pro` and `adoc:`, then the durable `used:<id>` counter (`docs.js` `docsUsed`). An unreadable counter counts as "owns data", so the claim is refused (fail closed, `accounts.js:438`). It is used only to refuse a claim. It never rewrites `doc.acct`, `signHash` or any link. **Residual:** `used:` is charged only when a document is created or a draft is sent, so an account that has only never-sent drafts, and whose `adoc:` rows expired, is still not detected (DEF-5 / D8 covers the TTL side). | `phase1-closure-regressions.mjs` OWN: the claim is refused after the `adoc:` row is removed; the owner session and the legacy key still work; the signing link still opens; an account without documents can still claim. 2 checks fail at ee8607f |
| DEF-2 claim race | Deferred to owner (D7) | OWNER_DECISIONS D7 |
| DEF-3 provider links not moved | Deferred to owner (D1) | OWNER_DECISIONS D1 |
| DEF-4 Lifetime overwritten by a weaker pointer | Deferred to owner (D5, payment flow) | OWNER_DECISIONS D5 |
| DEF-5 TTL misalignment | Deferred to owner (D8, retention) | OWNER_DECISIONS D8 |
| DEF-6 audit detail | **Partly.** `audit` now accepts an optional object of non-secret facts, used for the OAuth link rows. Claim before/after detail and auditing the retired id are not added; they belong with the D1/D6 reversal design. | closure-regressions AUD |
| DEF-7 `eraseDoc` deletes only one `adoc:` page | **Implemented.** The deletion now pages through the index with `cursor` until `list_complete` (bounded loop). | closure-regressions ERA: 1001 newer index rows; 1 stale row is left at ee8607f, 0 now |
| §5 stale claims in the migration design | **Corrected** with a closure banner at the top of `V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` and the moved line references | — |
| O-1 S0 inventory, O-2..O-7 | Deferred to owner (under D1, D7, D5, D8, D9, D2/D3, D6) | OWNER_DECISIONS |

Disputed: none. The final inspector review of `00264a1`, `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`, is delivered: PASS WITH CONDITIONS.
