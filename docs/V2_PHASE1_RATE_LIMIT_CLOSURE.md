# V2 Phase 1 closure: rate limiting and API security (Minibot 3, report only)

Base: `ee8607f6f0035a32cc0d57da7c223b4846a6221e` (read-only; nothing in it was edited). Scratch copy: `<box-scratch>/messenger-scratch/repo` (node_modules symlinked from `<box-scratch>/p1-testing/worker`, `dist/worker.js` built with esbuild; Node v24.22.1, Miniflare, `MAIL_TRANSPORT=fake`, no network, no real mail, no secrets, no live accounts).
No commits, pushes, deploys, Cloudflare/PayPal/Gemini calls, or MAIL_SEND_ENABLED. Everything below is under `worker/src/` of the base unless a path says otherwise.

## 0. Direct answer

**Yes. Anyone who knows a customer's email can block that customer's password login, with no account, no credentials and no CAPTCHA.**

- Cost to the attacker: 10 `POST /account/login` requests with that email and any wrong password. One IP is stopped at 8/minute (`index.js:277`), so 2 IPs or 2 minutes is enough. It works the same for non-existent emails.
- Effect: from the 11th attempt on, every login for that email gets 429, **including the correct password from the victim's own IP** (proof P1; existing check B5 calls this "a documented trade-off").
- Duration: until the end of the current fixed 15-minute clock bucket (`ratelimit.js:120-123`, `LOGIN_LIMITS.windowMs`). Observed `Retry-After=753 s` (proof P1), so between 1 s and 900 s, depending on when in the bucket the attacker fires. Further attempts while locked do not extend the window (P1c).
- It is repeatable: 10 requests per 15 minutes (about 40/hour) keep the victim out indefinitely. In practice this is a permanent lock-out for a determined attacker.
- Reset EMAIL is blockable the same way: 3 `POST /account/forgot` per email per fixed hour (`ratelimit.js:98,159-167`). After the attacker's 3, the victim's own request gets 429 for up to 3600 s (P2, observed `Retry-After=2553 s`). Repeating 3 requests/hour keeps it blocked.
- Worse, the attacker's forgot request kills a reset link the victim already received (P3, `accounts.js:143-144`).
- A reset link that is still valid does work, but afterwards password login stays 429 until the bucket ends (P4a/P4b).
- What still works: Google/Apple/Microsoft sign-in is not touched by the email counters (the route only uses `oauth:<ip>` 20/min, `index.js:283`; P4c shows start is not 429). A cold OAuth sign-in with the verified matching email attaches to the account but clears the password fields (`oauth.js:411-418`, SEC-30). That is a safe rescue path, but it removes the password.
- Not enabled by this: account takeover or password guessing. It is an availability attack only, and is a Phase 1 closure item rather than an exploit of secrets.

Severity (my rating, for the coordinator): **Medium-High, availability**. Owner policy is needed for the final numbers (section 5).

## 1. Evidence runs (exact commands, results)

All run from `<box-scratch>/messenger-scratch/repo/worker`.

```
node_modules/.bin/esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js --log-level=error
node test/ratelimit-shared.mjs          # existing Phase 1 suite, unchanged
node test/zz-messenger-proofs.mjs       # my scratch proofs (copy: evidence/rl-closure-proofs.mjs)
```

| Run | Result | Log |
|---|---|---|
| `test/ratelimit-shared.mjs` (existing, base code) | **85 PASS, 0 FAIL** | `evidence/ratelimit-shared-existing.log` |
| `rl-closure-proofs.mjs` (new scratch proofs P0-P7) | **16 PASS, 0 FAIL** | `evidence/rl-closure-proofs.log` |

I ran only these two scripts. I did not run `scripts/test-all.mjs`, any Node 22 run, or the browser group. Phase 1 testing already covered those, in `<reports>/phase1-team/testing/`.

In the proofs log a PASS means the behaviour I asserted was observed. Most P-checks assert a defect, so PASS means the defect is confirmed. P7d is a code-read marker, not a run, and is labelled that way in the log.

## 2. Policy as implemented (what exists, with proof)

| Policy | Code | Behaviour | Evidence |
|---|---|---|---|
| 10 failed logins / email / 15 min | `ratelimit.js:97` `LOGIN_LIMITS`; `guardLogin` `:146-156`; routed at `index.js:277` | Reserves a slot BEFORE the password check (`reserve` `:135-140`, atomic `use` in the DO). Only HTTP 200 refunds the slot (`:154`, `unuse`). It is really **10 attempts**, so the owner's own typos count. Count is per email whether or not the account exists (no enumeration). | existing B1-B9 (B2 11th = 429, B5 right password refused, B7 unknown email identical, B8 case/space normalised, B9 refund); P1, P1c |
| forgot 3 / email / hour | `ratelimit.js:98`, `guardForgot` `:159-167`; `index.js:278` | Same mechanism, counted for any email. | B10, B11, B12; P2 |
| Confirm/reset mail, per-IP layer | `index.js:276,278` `reg:`/`forgot:` 5/min per IP; `:279,280` reset/verify 8/min per IP | In-memory (see 4.3). | testing report section C (per-IP limits); D6 Retry-After on all five routes |
| Confirm/reset mail, per-email layer 1 | DO counter `rl:forgot:<hash>:<bucket>` (above) | Atomic, shared by all isolates. Forgot only. | B10 |
| Confirm/reset mail, per-email layer 2 | `accounts.js:124-138` `takeMailSlot`, `MAIL_PER_EMAIL_MAX=5` per `3600 s`, KV key `rl:mail:<hash>` | Used by register (`:177`), login on an unverified account (`:199`), forgot (`:345`). KV get-then-put is **not atomic**. The window starts at the first send (rolling), unlike the DO's clock-aligned bucket. When the cap is hit the public answer is unchanged (generic 200/401). Effective forgot cap is min(3 DO, 5 KV) = 3; layer 2 is the backstop for register and unverified-login mail. | code read; see 4.6 for what was not run |
| IPv6 /64 | `ratelimit.js:18-29` `clientKey`, `:30-44` `expandV6`, `:47-53` `normaliseKey` | All limiter keys of form `prefix:<ip>` are bucketed by /64; IPv4-mapped collapses to IPv4; unparsable input passes through unchanged. | A2-A6, B13 (60/min anon limit not escapable by rotating inside a /64), B14 (other /64 unaffected). **Gaps in sections 4.1 and 4.2.** |
| Shared counters on `GIFT_LOCK` | `index.js:92-110` `GiftLock` (`use` `:105`, `unuse` `:106`, `get`); `ratelimit.js:109-116` `sharedOp`; fallback `:117,138-139` | No new bindings. If the DO is unreachable it falls back to a per-isolate in-memory counter and logs a fixed tag. | B15 (fallback still limits) |
| Retry-After on 429s | `index.js:29-35` `tooMany`/`authFailLimited`; `ratelimit.js:131-133` | Present on all account routes now. **Earlier testing finding is closed on this base**: DEF-2 (bearer-failure bucket 429 for a genuine user) and the missing Retry-After. See D2, D5, D6. The resolve-before-bucket order is at `index.js:249-257`. | D2 (genuine session 200 while bucket exhausted), D6 (all routes carry Retry-After) |

## 3. Account denial-of-service risks (the attacker knows only an email)

| # | Risk | Where | Proof | Class |
|---|---|---|---|---|
| DOS-1 | Global per-email login lock, correct password refused, 0-15 min per 10 requests, renewable | `ratelimit.js:146-156` (`name` has no IP/device component, `:150`) | P1, P1b, P1c; B5 | code + policy |
| DOS-2 | Global per-email reset-email lock, up to 60 min per 3 requests, renewable | `ratelimit.js:159-167` | P2 | code + policy |
| DOS-3 | Attacker's forgot replaces the victim's live reset token: previous token deleted | `accounts.js:139-148` `issueToken` (`:143-144`) | P3 | code |
| DOS-4 | Successful reset does not clear the login counter, so the new password still gets 429 | `accounts.js:353-370` `reset` (no counter reset); counter name has no generation | P4a/P4b | code |
| DOS-5 | Shared IP: `login:<ip>` 8/min counts every attempt including successes and is checked before anything else. 9 users behind one NAT can lock themselves out, and one abuser can lock an office. | `index.js:277` | P1b (single IP stops at 8); testing report section C ("login 8 with lock-out incl. correct password") | policy |
| DOS-6 | Fixed clock-aligned windows allow a double burst at the boundary (up to 20 login attempts within seconds across two buckets). Not a bypass of the lock, but it weakens guessing resistance and makes lock timing predictable. | `ratelimit.js:120-123` `windowOf` | reasoned from code; not run (no time control in this harness) | code, low |
| DOS-7 | Unbounded Durable Object storage: every distinct email (real or not) touched by login/forgot creates a new DO name `rl:login:<hash>:<bucket>` whose `n` is stored and never deleted (no `alarm`/`deleteAll` in `GiftLock`). Attacker cost is bounded by the per-IP limits, but IPv6/botnet rotation makes it unbounded cost and storage. | `index.js:92-110`; `ratelimit.js:109-116`; `rg alarm\|deleteAll index.js` returns nothing | code read + grep only; growth not measured | code (no new binding, DO class change needs a DO redeploy) |
| DOS-8 | Mail-bomb the victim: up to 3 reset mails/hour (DO) via forgot. Bounded, content is generic. Not worse than the existing cap. | as above | P2 shows 3 x 200 | accepted risk |

## 4. Other findings

### 4.1 /account/new daily cap is per raw IPv6 address, not /64 (code fix)
`index.js:241` `ipHash = sha256('ip:' + ip)` uses the raw `CF-Connecting-IP`. `D.newAccount(env, ipHash, h)` (`index.js:265`, `docs.js:54-57`) uses `newacct:<ipHash>:<day>` with `NEW_ACCT_PER_IP_DAY = 5` (`docs.js:13`). Proof P5: 8 addresses inside `2001:db8:aa:bb::/64` produced **8 x 200** (should stop at 5). The same raw `ipHash` is passed to document creation and signing (`index.js:268-304`). The in-memory per-minute limits are /64-bucketed (B13), so only the daily/monthly DO caps are bypassed. Fix: `ipHash = sha256('ip:' + clientKey(ip))`, with clientKey imported from `ratelimit.js`. Note this also changes hashed IPs stored as evidence in signing records, so check whether audit trails need the raw address (policy).

### 4.2 `noteAuthFailure` (legacy /doc paths) is a second, weaker limiter (code fix)
`docs.js:22-31`, called from `docs.js:1311,1323` (`blockedAuth`) and `index.js:273-275`.
- Keyed by the raw IP (P7b: a second address in the same /64 starts a fresh count).
- `if (authFails.size > 5000) authFails.clear()` (`docs.js:29`) wipes every bucket, including blocked ones. This is exactly what `createLimiter.evict` (`ratelimit.js:60-66`) replaced elsewhere. P7c shows the blocked address counted from zero after the clear.
- The size check sits after the early `return false` for new keys (`docs.js:26`), so the map grows without bound until an existing key is hit again (code read, P7d; not measured).
Fix: delete it and use the shared `createLimiter` (the router already applies `af:`/`afh:`, `index.js:249-257`).

### 4.3 Per-isolate state (everything keyed on IP)
- `index.js:14` `const limiter = createLimiter()`: every per-IP bucket (`login:`, `forgot:`, `reg:`, `reset:`, `ver:`, `oauth:`, `d:`, `da:`, `af:`, ...). Each isolate/colo counts separately; 8/min per IP becomes 8 x isolates. P6: 16 wrong logins from one IP split over two isolates, **16 x 401, none refused**. That scratch used two separate Miniflare instances; real Cloudflare isolate placement was not measured.
- `docs.js:22` `authFails` (4.2).
- `ratelimit.js:117` `fallback` (only when the DO is unreachable; B15).
- Shared (DO, atomic): per-email login/forgot, `newacct`, `invdoc`/per-day invitation caps (`docs.js:579-581`), sign locks (`docs.js:649`).
- Shared but non-atomic (KV): `takeMailSlot` `accounts.js:126-138`.
Consequence: per-IP limits are burst absorbers only; the per-email DO counters are the real brute-force control. That is the correct hierarchy, but it is also why DOS-1/2 exist.

### 4.4 Misc checked, no defect
- Email normalisation: the guard (`ratelimit.js:124-130`) and the handler (`accounts.js:74`) both lowercase/trim; B8 shows a case/space variant shares the bucket. Malformed email: not counted (B12), the handler rejects it.
- 429 bodies leak nothing (B4); unknown email behaves identically (B7, B11).
- Eviction keeps blocked buckets (A7-A9); the flood test stays bounded (A8).
- Missing `CF-Connecting-IP` falls back to `'local'` (`index.js:224`): all such callers share one bucket. Only reachable when not going through Cloudflare, so this is a note, not a finding.
- DEF-1 (null body 500) is closed at routing level (`request-guard.js:55-61`; D7/D8).

### 4.5 Mail layers: failure semantics (read, not run)
`takeMailSlot` is consumed before `deliver` and the result is not checked (`accounts.js:177-180,199-202,345-348`). A provider failure burns one of the 5 slots and the user gets the same generic response. This is acceptable fail-closed behaviour, but with DOS-2 the practical cost is higher.

### 4.6 What I did not do / could not prove
- No multi-isolate or multi-colo run on real Cloudflare (forbidden). P6 is an approximation.
- No time-travel test for window rollover (Miniflare timers not controlled here); the 753 s figure is a real observation, the 0-900 s / 0-3600 s ranges are from `windowOf` arithmetic.
- KV race in `takeMailSlot` (parallel register/login on the same unverified email can exceed 5): reasoned from code, **not run**; it only matters for register and unverified login because forgot is first capped atomically at 3.
- Full OAuth callback rescue path not run (provider config pending in the local worker: `configuration-pending`, P4c). Existing oauth tests exist (`test/oauth.mjs`), which I did not re-run.
- DO storage growth (DOS-7) not measured.

## 5. Recommended safer progressive throttling (existing bindings only: KV `PAYMENTS`, DO `GIFT_LOCK` ops `use`/`unuse`/`get`, in-memory, `TOKEN_SECRET`)

Design goals: the attacker's cost goes up, the owner is never locked out by someone else, a reset link and Google sign-in always remain.
This design is **not implemented and not run**.

**Login, three layers**
1. **Per (email, client /64) counters**, graduated using several fixed-window DO names (the DO has no timestamps, so backoff is expressed as tiers):
   - `rl:l1:<emailtag>:<clientKey>:<minute>` max 3 per 1 min,
   - `rl:l2:<emailtag>:<clientKey>:<15min>` max 6 per 15 min,
   - `rl:l3:<emailtag>:<clientKey>:<day>` max 20 per 24 h.
   Each tier's 429 carries its own Retry-After (1 min -> up to 15 min -> up to a day). Only the attacker's address is slowed. This is exponential-ish backoff using today's ops. Success refunds as now.
2. **Per-email global ceiling that only applies to unknown callers.** Keep a high shared cap (e.g. 30 attempts / 15 min / email, which still stops distributed guessing). When it trips, refuse only callers with no trust marker. Trust marker = KV key `rl:ok:<emailtag>:<clientKey>`, TTL 30 days, written on a successful login (no raw email/IP stored; SHA-256 of normalised values as already done in `emailTag`). The owner on a known network keeps signing in; a travelling owner uses the paths below.
3. **Order of checks**: apply layer 1 to everyone, layer 2 only to unknown callers, reserve before the PBKDF2 check as today (keeps the parallel-guess guarantee), refund on 200.

**Reset path must be unblockable by a third party**
- `forgot`: per (email, client) 3/h plus a per-email global cap (e.g. 10/h) that does **not** shadow the first. Keep the KV 5/h mail cap as the final backstop (and consider making `takeMailSlot` a DO `use`, to remove the race).
- `issueToken` must stop invalidating a live token: reuse an unexpired reset token (re-send the same link) or keep up to 3 live tokens. This fixes DOS-3 without raising mail volume.
- A successful reset or OAuth rescue must clear the login throttle: put a per-account generation (`rl:gen:<emailtag>` in KV, or on the `acct` record) into the login counter name and bump it on reset. This fixes DOS-4 with no new binding.

**Rescue / step-up without new infrastructure**
- Google/Apple/Microsoft sign-in stays outside the email counters (as today, P4c). The login 429 body/UI should say "Use Google or email me a reset link" (generic text, no enumeration, since the counter applies to non-existent emails too).
- A real CAPTCHA (Turnstile) needs a new Cloudflare product, site key and secret, so **I do not propose it under the no-new-infrastructure rule**. If the owner wants a step-up inside the existing stack: a stateless HMAC proof-of-work challenge (signed with `TOKEN_SECRET`, difficulty rising with the tier) shown after tier 2. That is code only, but it is a UX decision.
- Optional: notify the account owner by email on tier 3 (bounded by the 5/h mail cap).

### Code fix vs owner policy (L1)

| Item | Type |
|---|---|
| Stop `issueToken` deleting a live reset token (DOS-3) | **Code fix** (`accounts.js:143-144`) |
| Clear/rotate login throttle on successful reset (DOS-4) | **Code fix** |
| Per (email, /64) keying + graduated tiers (DOS-1) | **Code fix**, parameters need policy |
| Raw-IP `ipHash` for newacct and doc caps (4.1) | **Code fix** (`index.js:241`); audit-hash side effect needs owner OK |
| Remove `noteAuthFailure` / `authFails.clear()` (4.2) | **Code fix** |
| DO storage cleanup via `alarm`/`deleteAll` (DOS-7) | **Code fix**; DO class change, no new binding, redeploy of the DO class |
| `takeMailSlot` made atomic | Code fix (low) |
| Numbers: 3/6/20 tiers, global 30/15 min, forgot 10/h | **Policy (L1)** |
| Whether a correct password may ever be refused (today B5: refused) | **Policy (L1)** |
| Trust marker (KV hashed email+/64, 30-day TTL) as stored personal data | **Policy (L1)** (privacy/retention) |
| Proof-of-work step-up, owner email on lock, Turnstile | **Policy (L1)**; Turnstile also needs new infra, so out of scope here |
| Shared-NAT per-IP 8/min including successes (DOS-5) | **Policy (L1)** |

## 6. Evidence files
- `evidence/rl-closure-proofs.mjs`: scratch proof script (not part of the repo, touches only local Miniflare; fake mail).
- `evidence/rl-closure-proofs.log`: its output, 16 PASS / 0 FAIL.
- `evidence/ratelimit-shared-existing.log`: existing suite output, 85 PASS / 0 FAIL.

## Integrator note (Phase 1 closure, 6 Dec 2026, WAT)

Added by the closure integrator (Grok Bot). The author's text is unchanged except that absolute box paths were replaced with placeholders. Closure commit `00264a1` (CI run 47702507158 failed on two test-stability issues; the follow-up commit `20d8839` passed CI: run 47713002992, conclusion success, all three jobs (`preview-guard`, `local-suites (22)`, `local-suites (24)`), see the final test report). Evidence: Tested locally only. There was no multi-isolate or real Cloudflare run.

| Recommendation | Outcome | Evidence |
|---|---|---|
| 4.1 `/account/new` daily cap per raw IPv6 | **Implemented.** The cap key is now `sha256('ip:' + clientKey(ip))` (`index.js:268`): IPv6 by /64, IPv4 unchanged, because `clientKey` returns the plain IPv4 address and the existing IPv4 buckets keep their names. The shared `ipHash`, which is stored as signing evidence, is **not** changed, so audit trails keep the raw-address hash. The `freeip:` monthly document cap still uses `ipHash`; it is listed as a follow-up in OWNER_DECISIONS. | `phase1-closure-regressions.mjs` NEW (3 checks; the /64 check fails at ee8607f, 7×200) |
| 4.2 `noteAuthFailure` raw IP and `clear()` | **Implemented.** It now uses the shared `createLimiter` (/64 bucketing, eviction that drops expired and unblocked buckets first) with the same numbers: refused from the 9th failure in 60 s (`docs.js:49`). It is **still per isolate**, like every in-memory per-IP bucket; the shared per-email DO counters remain the brute-force control. | closure-regressions NAF (3 checks; 2 fail at ee8607f) |
| DOS-3 do not replace a live reset token; DOS-4 clear the login throttle on reset | **Not implemented.** You classed them as code fixes, but the closure brief assigns both to owner policy L1. | OWNER_DECISIONS L1 |
| DOS-1, DOS-2, DOS-5 numbers and progressive design (section 5) | Deferred to owner (L1) | OWNER_DECISIONS L1 |
| DOS-7 DO storage cleanup; `takeMailSlot` atomic | Deferred (proposed; DO class change) | OWNER_DECISIONS configuration items |

Disputed: none on the facts. The only difference is the classification of DOS-3/DOS-4, which follows the closure brief. The final inspector review of `00264a1`, `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`, is delivered: PASS WITH CONDITIONS.
