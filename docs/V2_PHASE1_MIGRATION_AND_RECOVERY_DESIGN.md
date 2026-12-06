# SignedChange V2: Phase 1 account migration, recovery and authenticated-creation design

Owner brief t338u, sections 2D and 2E. Baseline `9a8088f`; Phase 1 working tree (6 Dec 2026, WAT).
**Status: DESIGN ONLY.** No migration has been run. No customer data, production KV or Durable Objects were touched, and the customer account-creation journey is unchanged.
The single Phase 1 code change in this area is a refusal guard: SEC-06, a claim that would strand data now returns 409.
**SC Inspector independent review: PENDING.**

## 1. Current data model (as built, evidence)

| Record (KV `PAYMENTS` unless noted) | Holds | Written by |
|---|---|---|
| `acct:<id>` | `kh` (SHA-256 of legacy key), `created`, `pro`, optional `email`, `emailVerified`, `ph`/`salt` (PBKDF2), `oauth{provider:sub}`, `retiredInto`, `migratedAt` | `docs.js newAccount` (key accounts), `accounts.js register`, `oauth.js linkIdentity`, `claim` |
| `em:<sha256(email)>` | account id for an email | register, OAuth, claim |
| `oauth:<provider>:<sub>` | account id | `linkIdentity` |
| `sess:<sid>` / `sessix:<acct>` | session hash, `acct`, `exp`, `created`, `revoked` / newest-20 index | `createSession` |
| `doc:<docId>` | document; **`acct` = owner id**; `hash`, `finalHash`, `signHash`, `viewHash`, versions | `createDoc`, `saveDraft`, `sendDraft`; coordinator DO |
| `adoc:<acct>:<revTs>:<docId>` | owner's document list index | create/draft (docs.js:377, 542) |
| DO `GIFT_LOCK` (per name) | lifecycle state per document (`owner`, status, generation); counters `used:<acct>`, `freeip:…`, `newacct:…`, `cono:<acct>:…`, invite caps | `runLifecycle`, `lock()` |
| `txn:<id>`, `sub:<id>`, `gift:<hash>`, `links:<t>` | payment truth; Pro is recomputed from these by `proStatus` (docs.js:60-72) | IPN, REST webhook, redeem, `/account/link` |
| `sc:fp-epoch:v1` | fingerprint epoch (per environment, never overwritten) | `fingerprintEpoch` (docs.js:1240) |
| `aud:<acct>:<ts>` | account audit (register, login, verify, reset, claim, …), TTL 365 days | `accounts.js audit` |

Facts this design depends on:
- **Signing links** (`#d=<docId>&t=<token>`) are bound to the document by `signHash`, not to the account.
- **History and fingerprints** live in the document and its coordinator DO, keyed by document id.
- **Ownership** is the single field `doc.acct`, mirrored as `life.owner` in the DO and as the `adoc:` index.
- **Pro and Lifetime** are a pointer (`acct.pro = {type, ref}`) to payment records that are never edited by account operations.

## 2. Invariants every migration step must keep

1. **The account id never changes.** The legacy id stays canonical. A new email/OAuth identity is attached to it, never the reverse.
2. **`doc.acct`, `life.owner` and `adoc:` entries are never rewritten** by migration. If two accounts must be joined, access is widened by an owner set (see §5); ownership is not moved.
3. **Signing links, `signHash`, `viewHash`, `hash`, `finalHash`, versions and `sc:fp-epoch:v1` are read-only** to every migration path.
4. **`txn:`/`sub:`/`gift:`/`links:` are never written by migration.** `acct.pro` may only be copied or kept, never cleared. A `type:'life'` pointer is never replaced by a weaker one.
5. **Every step writes an `aud:` record** with the before and after of the fields it changed. Secrets are never logged; only hashes are stored.
6. **Every step is idempotent and refuses rather than partially applies** (all-or-nothing order: write new links first, retire last).
7. **No bulk or offline migration of production data in V2 preview work.** Migration is user-initiated (claim/link) and runs only on the preview KV until the owner approves production separately.

## 3. Migration paths

| Path | Exists today | Preserves | Phase 1 change | Remaining work |
|---|---|---|---|---|
| **A. Claim key into a fresh email account** (`POST /account/claim`) | Yes (accounts.js `claim`) | id, docs, links, history, fingerprints, Pro (credentials are copied onto the legacy record; the email account is retired into it) | Guard: refuse with 409 `claim-would-strand` if the signed-in account owns documents or Pro (SEC-06). Session-index trim on claim now revokes evicted sessions (SEC-02) | Store `khRetired` (hash + time) so support can reverse a claim (§7). UI copy (Phase 2) |
| **B. Link Google while signed in with a key** (`/account/oauth/google/start` with the key as `Authorization`) | Yes (`linkIdentity` with the key principal) | All: the legacy record gains `oauth.google` and, if free, a verified email; `kh` is kept | None | Product decision: after B, should the key keep working (today yes) or be retired like A? |
| **C. Join two accounts that both own data** | No (refused since Phase 1) | — | Refusal only | Owner-set design (§5); Phase 2, owner approval |
| **D. Key rotation/revocation for unclaimed accounts** | No | — | None | §4; Phase 2 |

## 4. Recovery design

| Situation | Today | Target (Phase 2) |
|---|---|---|
| Forgot password (email account or claimed key) | `forgot` / `reset`: 1-hour single-use token, revokes all sessions (SEC-02 makes "all" true) | Keep. Add constant-time behaviour (SEC-22) |
| Lost browser, **unclaimed key** | No recovery. The key is the only credential | State this honestly in the UI. Prompt claim/link while the key is still present. No server-side "recover by document" path (it would let anyone holding a signing link take an account) |
| Lost browser, claimed or linked | Email login or Google | Keep |
| Another device | Session per device. Key can be copied | Encourage claim. Show the session list (exists) |
| Revoke a session | `/account/session/revoke`, logout. Evicted sessions now revoked (SEC-02). Absolute 90-day cap (SEC-03) | Keep. Document the ~60 s KV propagation (SEC-14) |
| Revoke a leaked legacy key | Not possible except by claim | `POST /account/key/rotate` (key principal): issue a new key and replace `kh`, audited; old key fails at once (subject to KV propagation). No forced expiry of unclaimed keys, which would strand customers. Optional owner decision: inactivity expiry with prior notice |

Recovery-token rules (spec 4.3), status:
- Cryptographically random: `rand(32)` uses `crypto.getRandomValues`. Met.
- Expiring: 24 h verify, 1 h reset. Met.
- Single use: KV delete, subject to SEC-14.
- Bound to the account: `{acct}` in the row. Met.
- Enumeration protection: response bodies identical, timing still differs (SEC-22).
- Excluded from logs and analytics: no logging of tokens found (SEC-16). Met.

## 5. Owner-set design for path C (proposal, not implemented)

- Add an `acct.mergedFrom: [id…]` field on the surviving account and `retiredInto` on the other. The survivor is the older (legacy) id.
- Owner checks become "`doc.acct === principal.id` **or** `doc.acct ∈ principal.mergedFrom`". Implementation points:
  - `canReadDoc`
  - the coordinator owner checks (`runLifecycle` `owns`)
  - `readDraft`/`inviteDoc`
  - `me` (list both `adoc:` prefixes)
- No document, DO or index is rewritten, so the step is reversible by removing the alias.
- Pro: keep the strongest live entitlement (`life` > `sub`/`gift`). Keep the other pointer in `proAlt` for audit; never drop a `life` pointer.
- Counters: `used:<acct>` free-document counts are summed for display only. No refund or reset.
- Requires SC Agreements' agreement on the coordinator change, the coordinator's sign-off on index.js, and owner approval before Phase 2 builds it.

## 6. Authenticated document creation: B5 boundary and Phase 2/4 contract

### 6.1 Current boundary (evidence, 9a8088f)

- `POST /account/new` (index.js:246) mints `{id, key}` for anyone. The only limit is a global Durable Object counter of 5 per IP-hash per day (docs.js:13, 49-56).
- The principal gate (index.js:265-268) accepts **any** principal, whether session or key. Creation routes behind it:
  - `/doc/create` (280)
  - `/doc/draft` POST (282)
  - `/doc/send` (283)
- The free allowance is 3 per account (DO `used:<acct>`) plus 10 per IP-hash per month (DO `freeip:`, docs.js:473-483). This limits volume but is not authentication.

### 6.2 Required boundary (what Phase 2/4 must make true)

| Action | Who may do it after enforcement |
|---|---|
| Create, publish or start a new document (`/doc/create`, `/doc/draft` without an existing `d`, `/doc/send` of a new draft) | A **session principal whose account has a verified email or a linked OAuth identity**, OR a **grandfathered legacy key**: an account whose `created` is before `LEGACY_CREATE_CUTOFF`, or that already owns at least one document. Grandfathering lasts only for a transition window the owner sets |
| Edit, send, cancel, delete, invite, accept, compare, history, PDF, status and list for **existing** documents | The owner principal, session **or** key, exactly as today. **Never removed by the B5 change** |
| Sign, decline or counter-propose | Invited signer with the link token. No account (unchanged) |
| Explore the builder without saving | Anyone. Client-side only, clearly labelled "not saved" (spec 4.4) |

### 6.3 Interface contract

- **Principal shape (router, index.js):** `principal = { id, kind: 'session'|'key', session?, created, pro, emailVerified, hasOAuth }`.
  - `readSession` and `auth` add `kind`. The other fields come from the account record they already read, so there is no extra KV read.
- **Policy function** (new `worker/src/policy.js`, pure): `canCreate(principal, { now, cutoff, mode }) → { ok: true } | { ok: false, status, error }`.
- **Mode flag** `CREATE_AUTH_MODE` (Worker var, default `off`). Changing it on any deployment requires the owner's approval:
  - `off`: today's behaviour.
  - `warn`: allow, but add the response header `X-SC-Create-Auth: would-block` and an `aud:` entry.
  - `enforce`: block.
- **Errors (JSON, stable codes):**
  - `401 {ok:false, error:'sign-in-required', message}`: key not grandfathered, or no principal.
  - `403 {ok:false, error:'email-unverified', message}`: session without a verified email.
  - The bodies must not reveal whether a key exists.
- **Legacy safety:** a test must prove that, in `enforce` mode, a pre-cutoff key account can still list, open, PDF, cancel, invite and sign-link its existing documents, and can create during the transition window.
- **`/account/new`:**
  - Stays available in `off`/`warn`.
  - In `enforce`, keys minted after the cutoff cannot create. Whether to stop minting entirely is a Phase 2 product decision (spec allows non-persistent exploration).
- **Rollback:** set `CREATE_AUTH_MODE=off`. No data changes are involved.

### 6.4 Ownership and sequencing

| Step | Phase | Lead | Files |
|---|---|---|---|
| `kind` on principals; `policy.js`; flag; API tests | 2 | SC Gatekeeper | accounts.js, docs.js `auth`, policy.js; index.js integration by the coordinator |
| Builder gating, "not saved" exploration mode, sign-in prompts, claim/link prompts | 4 (with 3 for visuals) | SC Agreements + SC Designer | site/* |
| Flip to `warn` on the preview, then `enforce` | After Phase 4 tests | Coordinator, owner approval | preview vars only |
| Production | Not in this mandate | Owner | — |

## 7. Rollback and audit

- **Claim (path A) today deletes `kh`**, so a claim cannot be reversed: the key hash is gone.
  - Proposal (Phase 2): keep `khRetired: {hash, at}` on the record. Reversal is a support action (Ops Console, audited, `STAFF_MANAGE`-level) that restores `kh` and clears the email link.
  - A hash is not a secret, so storing it adds no exposure.
- **Guard (SEC-06):** refusal changes nothing, so there is nothing to roll back.
- **Session changes (SEC-02/03):**
  - Evicted sessions are marked `revoked:true, revokedReason:'evicted'`. No data is lost; the user signs in again.
  - Rolling back the code would not un-revoke those sessions. Re-login is the expected recovery.

## 8. Test plan for the implementation phases

1. Claim into fresh account: id, docs, signing link, history, fingerprints and Pro (`life`, `sub`, `gift`) are all unchanged. Existing `accounts` test 6 plus Phase 1 SEC-06 cover id, docs and PDF.
2. Claim refused when the signed-in account owns data. **Covered (SEC-06)**.
3. Path B link keeps `kh` and all data.
4. Owner set (§5): both prefixes listed, PDF/cancel allowed, foreign ids refused.
5. `CREATE_AUTH_MODE` matrix (off/warn/enforce × session-verified/session-unverified/key-pre-cutoff/key-post-cutoff/none), with legacy access preserved in every cell.
6. Key rotation: old key gives 401, new key opens the same id and documents.
7. A `life` entitlement survives every path. Phase 1 check: `payment-local life` 21/21 on both Node versions after the changes.
