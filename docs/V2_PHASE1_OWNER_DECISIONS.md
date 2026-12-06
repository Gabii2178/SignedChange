# SignedChange V2 Phase 1: owner decisions

- **Prepared by:** Grok Bot (Phase 1 closure integrator), 6 Dec 2026, WAT (UTC+1).
- **Code base:** the Phase 1 closure candidate on branch `Gabii2178-patch-1`, built on `ee8607f6f0035a32cc0d57da7c223b4846a6221e`. The closure commit is `00264a12ba2434e271684d2a9a3b33ffcf03b2bf` (CI run 47702507158 failed on two test-stability issues, not code regressions; the follow-up commit `20d8839` passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`)). Where "closure commit" appears below it means `00264a1`. Every `file:line` is at the closure candidate, under `worker/src/` unless another path is given.
- **Sources:** `docs/V2_PHASE1_SECURITY_CLOSURE_REVIEW.md` (SC Scout), `docs/V2_PHASE1_AUTH_RECOVERY_CLOSURE.md` (SC Gatekeeper), `docs/V2_PHASE1_RATE_LIMIT_CLOSURE.md` (SC Messenger), `docs/V2_PHASE1_DATA_CLOSURE.md` (SC Agreements), `docs/V2_PHASE1_FINAL_TEST_REPORT.md` (SC Admin), `docs/V2_PHASE1_MIGRATION_AND_RECOVERY_DESIGN.md` (D1-D9 list), `docs/V2_PHASE1_INSPECTOR_REPORT.md` (O1 / S2-F2).

**Status of every entry: Awaiting owner.** A current default in the code is **not** owner approval. Nothing in this file has been implemented as a policy change; the "recommended option" is a proposal only. Implementing any recommendation that changes auth, recovery, billing or retention behaviour needs the owner's explicit written approval first.

Evidence labels: **Inspected** (code read), **Tested locally** (Miniflare / local headless Chrome on the box, Node 22.23.5 and 24.22.1), **Mock** (in-memory KV model). Nothing here was tested against real Google, on a preview deploy, on hosted Workers KV, or accepted by the owner.

## Summary

| ID | Decision | Owner approval required | Blocks Phase 2 | Status |
|---|---|---|---|---|
| B1 (SEC-30, Scout P1/L1) | Cold Google sign-in to an existing password account | Yes | Yes | Awaiting owner |
| O1 (S2-F2) | First password / Google-only recovery | Yes | Yes | Awaiting owner |
| D1 (DEF-3, L2, MIG-01, O-1) | Copy provider identities on claim; read-only S0 inventory | Yes | Yes | Awaiting owner |
| D2 | Bearer key after an email/provider is linked | Yes | No | Awaiting owner |
| D3 | Key and view-link expiry / revocation | Yes | No | Awaiting owner |
| D4 | B5 legacy-create cutoff | Yes | Yes (B5 is Phase 2 work) | Awaiting owner |
| D5 (DEF-4) | Protect Lifetime from a weaker pointer in `grantPro` | Yes (payment flow) | No (but must be decided before any payment work) | Awaiting owner |
| D6 | Owner-set account merge (path C) | Yes | No | Awaiting owner |
| D7 (DEF-2) | Claim race: serialise or accept | Yes | Yes, if the claim UI is promoted | Awaiting owner |
| D8 (DEF-5) | Retention and TTL alignment | Yes | No | Awaiting owner |
| D9 | Production fingerprint epoch | Yes | No (before first production deploy) | Awaiting owner |
| L1 (DOS-1..5, Scout P4) | Login / reset throttling policy | Yes | Yes | Awaiting owner |

Configuration items that also need the owner (not policy, but environment changes the integrator may not make) are listed at the end (L3/L4 origins, C2 deploy check).

---

## B1: cold Google sign-in to an existing password account (SEC-30; includes Scout P1 / L1)

- **Current implementation:** `oauth.js:403-423` (`linkIdentity`, cold branch). When a signed-out Google sign-in carries a verified email that matches an account with `emailVerified` or a password hash, it links Google to that account, clears the password fields (`clearPasswordFields`, `accounts.js:283`) and revokes every session (`revokeAll`, `oauth.js:418`). Since the closure candidate this is written to the customer audit trail as `oauth-autolink` with `passwordCleared` / `sessionsRevoked` (`oauth.js:421`). `forgot` then sends no reset mail because it requires a password hash (`accounts.js:350`).
- **Risk:** a legitimate verified password customer who clicks "Sign in with Google" while signed out loses the password permanently and is signed out everywhere; Google becomes the only way in (Scout L1, confirmed locally). A compromised Google identity can strip the password the same way. The defence it provides (an attacker pre-registering the victim's email with a password) is real and must be kept for unverified accounts.
- **Options:**
  - (a) Keep today's behaviour.
  - (b) Auto-attach and clear the password only for **unverified** password accounts; for a **verified** password account refuse the cold link with "sign in with your password, then link Google" (signed-in linking already keeps the password).
  - (c) Auto-link without clearing; notify the email instead (an attacker-set password survives).
  - (d) Never auto-link when the email is taken.
  - (e) Keep (a) but let `forgot` issue a reset for a verified account with no password (ties to O1).
- **Recommended option:** (b), paired with O1 so a Google-only customer can still add a password. Recommended by SC Gatekeeper and SC Scout (C3a).
- **Owner approval required:** Yes (auth/recovery policy).
- **Blocks Phase 2:** Yes (customer lockout risk on the main sign-in path).
- **Status:** Awaiting owner.

## O1: first password / Google-only recovery (Inspector S2-F2; Gatekeeper policy items 3 and 4)

- **Current implementation:** `forgot` issues a reset token only when `acct.ph` exists (`accounts.js:350`). There is no route to set a first password. Native Google-only accounts and every account after a B1 password clear can sign in only with Google. The Operations Console has no customer-recovery permission (`worker/src/ops/roles.js`).
- **Risk:** a customer who loses access to the Google account is locked out with no self-service path (lockout, not takeover).
- **Options:**
  - (a) None (current).
  - (b) Email a first-password link to a verified address (extend `forgot`, same rate limits and generic answers).
  - (c) Let a signed-in Google session set a first password.
  - (d) Both (b) and (c).
  - Support-assisted: (s1) none; (s2) a redacted auth-posture read plus "send recovery link" and "revoke sessions" under a new `account.recovery` console permission, fail-closed audit, two-person rule without a verified email; (s3) staff set passwords directly (not recommended).
- **Recommended option:** (d) plus (s2). Staff never see or choose a customer password.
- **Owner approval required:** Yes (recovery policy).
- **Blocks Phase 2:** Yes, if B1 stays at (a); otherwise strongly recommended before Phase 2.
- **Status:** Awaiting owner.

## D1: provider identity on claim (DEF-3, Scout L2/L6, MIG-01 residual; O-1 S0 inventory)

- **Current implementation:** `claim` (`accounts.js:445`) refuses a provider-only caller with 409 `claim-oauth-only` (`accounts.js:465`, MIG-01 interim, key keeps working). A password caller that also linked Google can claim; the claim copies only email/password fields (`accounts.js:466-473`) and leaves `oauth:<provider>:<sub>` pointing at the retired id, so Google sign-in then answers 401 (`oauth.js:378-382`).
- **Risk:** a password+Google customer loses Google sign-in after claiming a key (Low, confirmed locally by Scout and Gatekeeper); a Google-first customer cannot merge an old key (Info, not a lockout). Copying identities has its own risk: a conflict with a different `sub` on the legacy record must be refused.
- **Options:** (a) keep the refusal and the current copy rules; (b) copy `acct.oauth` and re-point every `oauth:<p>:<sub>` for provider-only callers; (c) (b) for every caller with providers, 409 on a provider conflict, audit the providers moved; keep `kh` until the surviving record has a working login.
- **Also requested:** approve a **read-only S0 inventory** (counts and hashed ids only) to find accounts already stranded before ee8607f, `doc:` rows whose `adoc:` row is gone, documents owned by a retired id, and Lifetime pointers replaced by weaker ones (O-1). None of these can be measured without it. The inventory reads production KV, so it needs explicit approval and was not run.
- **Recommended option:** (c), plus the read-only S0 inventory.
- **Owner approval required:** Yes (account-merge policy; the inventory touches production data).
- **Blocks Phase 2:** Yes (claim UI and migration work depend on it).
- **Status:** Awaiting owner.

## D2: bearer key after linking

- **Current implementation:** a legacy key keeps working after an email/password or a provider is linked to its account (`docs.js:52` `auth`; a claim deletes `kh` on the legacy record, `accounts.js:473`, and on the retired caller, `:479`).
- **Risk:** an old key copied elsewhere stays a full credential.
- **Options:** (a) keep keys working (current); (b) retire the key once a stronger login exists, with notice; (c) keep but allow the user to revoke it.
- **Recommended option:** (c) in Phase 2, then (b) after a notice period.
- **Owner approval required:** Yes. **Blocks Phase 2:** No. **Status:** Awaiting owner.

## D3: key and view-link expiry / revocation (SEC-10, P-E-6)

- **Current implementation:** keys do not expire; signing links expire after `SIGN_DAYS = 14` (`docs.js:14`); view links have no separate revocation beyond document deletion.
- **Risk:** long-lived bearer credentials.
- **Options:** (a) rotation only; (b) inactivity expiry with notice; (c) both.
- **Recommended option:** (a) now, (b) in Phase 2 with notice.
- **Owner approval required:** Yes. **Blocks Phase 2:** No. **Status:** Awaiting owner.

## D4: B5 legacy-create cutoff

- **Current implementation:** `/account/new` still mints bearer-key accounts (`index.js:268`, `docs.js:73` `newAccount`), capped at 5 per day per network (now per IPv6 /64, closure candidate).
- **Risk:** new legacy accounts keep adding to the migration backlog.
- **Options:** (a) keep minting; (b) set `LEGACY_CREATE_CUTOFF` and stop minting under `enforce` after a transition window; (c) stop immediately.
- **Recommended option:** (b) with an announced window.
- **Owner approval required:** Yes. **Blocks Phase 2:** Yes (B5 is Phase 2 scope). **Status:** Awaiting owner.

## D5: Lifetime vs a weaker pointer (DEF-4; payment flow)

- **Current implementation:** `grantPro` (`docs.js:98`) overwrites `acct.pro` with whatever pointer it is given. Callers: monthly subscription IPN (`index.js:170`), Lifetime IPN (`index.js:190`), gift/redeem (`index.js:202`). A live Lifetime pointer can be replaced by a subscription or gift pointer (Agreements R-D1, Tested locally).
- **Risk:** a Lifetime buyer is downgraded to an entitlement that later expires. Payment-adjacent.
- **Options:** (a) keep; (b) in `grantPro`, keep a live `life` pointer and store the new one as `proAlt`; (c) store all entitlements and compute the best one at read time.
- **Recommended option:** (b) now; (c) when billing is reworked. Plus S0 inventory (D1) to find affected buyers and a restoration plan.
- **Owner approval required:** Yes (payment flow; explicitly excluded from integrator authority).
- **Blocks Phase 2:** No, but must be decided before any payment change. **Status:** Awaiting owner.

## D6: owner-set account merge (path C)

- **Current implementation:** none.
- **Risk:** without it, customers with two accounts cannot combine them; with it, a wrongly set `mergedFrom` would transfer data (Agreements §4).
- **Options:** (a) none; (b) server-side merge only after both credentials are proven in one request, audited, with tests that client-supplied `mergedFrom` is ignored.
- **Recommended option:** (b) in Phase 2.
- **Owner approval required:** Yes. **Blocks Phase 2:** No. **Status:** Awaiting owner.

## D7: claim race (DEF-2, MIG-03)

- **Current implementation:** `claim` (`accounts.js:445-492`) is a series of separate KV reads and writes with no lock. The SEC-06 guard (`ownsData`, `accounts.js:438`) now also reads the durable `used:` counter (closure candidate), but a document created in parallel with a claim can still be orphaned, and a double claim can leave inconsistent `em:` rows (Tested locally by SC Agreements).
- **Risk:** orphaned documents (still signable through their links, but invisible to the owner); inconsistent email mapping.
- **Options:** (a) accept and document; (b) serialise per legacy id and per caller through the existing `GIFT_LOCK` DO, re-check `ownsData` inside, and make `createDoc`/`saveDraft` refuse while a claim is pending.
- **Recommended option:** (b) before the claim UI is promoted to customers.
- **Owner approval required:** Yes (changes claim behaviour and adds a refusal to document creation).
- **Blocks Phase 2:** Yes, if the claim UI is promoted. **Status:** Awaiting owner.

## D8: retention and TTL alignment (DEF-5, P-E-4)

- **Current implementation:** documents, versions and `adoc:` rows use `DOC_TTL` = 2 years from their own write (`docs.js:14`, `:396-398`, `:556-563`, `:711`); a `doc:` rewrite refreshes `doc:` but not its `adoc:` row or photo blobs (`putPhotoBlob`, `docs.js:437-444`).
- **Risk:** an active document can outlive its index row (hidden from `/account/me`) or its photos. The closure `ownsData` change makes the claim guard fail closed in that case, but the listing gap remains.
- **Options:** (a) keep; (b) refresh `adoc:` and referenced photo TTLs on every `doc:` write (never shorten); (c) decide a retention length (2 years or another) and whether signed agreements outlive it.
- **Recommended option:** (b) plus an explicit retention decision (c).
- **Owner approval required:** Yes (retention). **Blocks Phase 2:** No. **Status:** Awaiting owner.

## D9: production fingerprint epoch

- **Current implementation:** the legacy-fingerprint epoch is the deploy-time KV stamp `sc:fp-epoch:v1`, unless `SC_LEGACY_FP_CUTOFF` pins it (`docs.js:1272` and following).
- **Risk:** during a rollout, an old-code instance can still write legacy fingerprints after the stamp.
- **Options:** (a) deploy-time stamp (default); (b) pin `SC_LEGACY_FP_CUTOFF` to a time after the last old instance drained.
- **Recommended option:** (b).
- **Owner approval required:** Yes (production configuration). **Blocks Phase 2:** No (needed before the first production deploy). **Status:** Awaiting owner.

## L1: login and reset throttling (Messenger DOS-1..DOS-5; Scout P4/L5)

- **Current implementation:** per-email login reservation 10 per 15-minute fixed window, counted before the password check (`ratelimit.js:97`, `:146`); per-email forgot 3 per hour (`ratelimit.js:98`, `:159`); per-IP `login:` 8/min including successes (`index.js:280`); a new forgot deletes the previous live reset token (`issueToken`, `accounts.js:142-148`); a successful reset does not clear the login counter.
- **Risk:** anyone who knows an email can keep that customer's password login and reset mail blocked indefinitely (availability, Medium-High per Messenger; confirmed locally). Google sign-in stays available but, under B1 (a), clears the password.
- **Options:** (a) keep; (b) Messenger's progressive design: per (email, client /64) tiers 3/1 min, 6/15 min, 20/day; a high per-email ceiling (e.g. 30/15 min) applied only to callers without a 30-day hashed trust marker; forgot per (email, client) 3/h plus per-email 10/h; reuse a live reset token instead of replacing it; bump a per-account generation on reset so the login counter clears; generic "use Google or email me a reset link" message; optional proof-of-work step-up. (Turnstile needs new infrastructure and is out of scope.)
- **Recommended option:** (b), with the owner choosing the numbers and approving the trust marker as stored data.
- **Integrator note:** SC Messenger classed "do not replace a live reset token" and "clear the throttle after reset" as code fixes. The closure brief assigns both to L1, so they are **not** implemented in the closure candidate.
- **Owner approval required:** Yes. **Blocks Phase 2:** Yes (account-DoS on the main login path). **Status:** Awaiting owner.

---

## Configuration and deferred engineering items (owner approval needed to change)

- **L3 / L4 origins:** the closure candidate makes OAuth `start` and `callback` share one origin predicate (`oauth.js:106` `isOAuthOriginAllowed`: `SITE_ORIGIN`, `OAUTH_ALLOWED_ORIGINS`, fixture hosts). A split-origin deployment (site on `signedchange.com`, Worker on `*.workers.dev`) therefore needs the Worker origin listed in `OAUTH_ALLOWED_ORIGINS`; before the closure this was already required by `callback`, so no working flow is removed. Whether `www.`, the legacy surge.sh site, or preview origins should be listed (Scout P3/L4) is an environment change for the owner. **Awaiting owner.**
- **C2 deploy check (Scout):** a pre-deploy check that fails when Google is configured, the site and Worker origins differ, and `OAUTH_ALLOWED_ORIGINS` does not list the Worker origin. Deploy tooling; not changed in the closure. **Proposed.**
- **C6 (Scout, SEC-26 residual / L7):** store `sva` in its own key and compare strictly. Changes the session data layout and adds a KV read per session check; deferred together with Scout P5 (session/token Durable Object in Phase 2). **Proposed.**
- **DOS-7:** DO storage cleanup (`alarm`/`deleteAll`) for rate-limit and spent-token DO names. Changes the `GiftLock` class (no new binding). The closure candidate adds one small DO name per spent verify/reset token (`spent:`), bounded by the 5-per-hour mail cap per address. **Proposed.**
- **Monthly free-document cap per network** (`freeip:`, `docs.js:366`, `:504`) still uses the raw-IP hash, because that hash is also stored as signing evidence; keying it on /64 is a small follow-up the owner should confirm (audit-hash side effect). **Proposed.**
- **`takeMailSlot` atomicity** (`accounts.js:129`): KV read-modify-write; could move to the DO. **Proposed.**
