# SignedChange V2 — Phase 1 final Inspector report (closure)

**Covers commit `00264a12ba2434e271684d2a9a3b33ffcf03b2bf`** on `Gabii2178-patch-1` (parent `ee8607f`). **The follow-up delta (final candidate SHA) is PENDING** and is not reviewed here.

Prepared Sunday 6 December 2026, about 22:40 WAT (Africa/Lagos, UTC+1). Role: Minibot 6 / SC Inspector, report only. No code edits, commits, pushes, deploys, Cloudflare/PayPal/Gemini changes, emails or live accounts. **Nothing is ACCEPTED. No production readiness is claimed.**

Evidence labels: **LOCAL** = I ran it in my own worktree `<box-scratch>/inspector` (detached at 00264a1, clean apart from a `worker/node_modules` symlink). **SOURCE** = code read. **CI (read-only)** = GitHub Actions run/job logs read through the read-only GitHub connector. Nothing here is **LIVE**: no preview or production check was made. Logs: `<box-path>`.

This report does not repeat Stage 1 or Stage 2 (`docs/V2_PHASE1_INSPECTOR_REPORT.md`). It reviews only the closure delta `ee8607f..00264a1` and the S2-F1 fix (which landed in `ee8607f`).

---

## Verdict: PASS WITH CONDITIONS

The seven closure fixes are real, small, wired into the request path, and covered by a new suite that fails on `ee8607f` (integrator: 15/29; I did not rerun that negative run). None of them changes account IDs, `doc.acct`, signing links, Lifetime/Pro records or V1 bearer keys. All suites pass locally on both Node versions. The two CI failures on 00264a1 are test-harness timing flakes, not product defects (assessment below). But a red CI run cannot be counted as "Tested in CI".

**Conditions (before Phase 1 can be called closed):**

1. **CI must be green** on the final candidate SHA. Either harden the SEC-05 timing check and `fr-render` waits, or show they pass on a rerun. Run 47702507158 is a failure and must not be cited as CI evidence.
2. **Owner decisions B1 and O1 are still open.** With B1 option (a), as implemented, a cold Google sign-in clears the password and there is no way to set a first password. Under SEC-30 this is a recovery gap, but it is not a security hole.
3. **Production split-origin OAuth now requires config:** `OAUTH_ALLOWED_ORIGINS` must list the Worker origin (L3). Without it, Google start fails closed (401). It was already broken at the callback before, so this is not a regression. It still needs the C2 pre-deploy check or the config to be in place before any production deploy.
4. **F2 / S2-F3 (SEC-07 and split-origin hand-off in a real browser on a guarded preview) are still not verified LIVE.**
5. **Stale doc lines must be corrected** (list in §6). They are not dangerous, but they contradict each other.

No Critical or High finding.

---

## 1. Tests I ran (LOCAL, commit 00264a1)

`scripts/test-all.mjs`. I ran the fast groups (`worker,payment-local,ops,preview,site`) under `unshare -rn` (loopback only). I ran the browser group (`--no-build`) with network, using local headless Chrome against local Miniflare. Node 24 = `/usr/local/bin/node` v24.22.1. Node 22 = `<node22>/bin/node` v22.23.5.

| Group | Node 24.22.1 | Node 22.23.5 |
|---|---|---|
| Fast | **45/45 suites, 1230 pass, 0 fail** | **45/45 suites, 1230 pass, 0 fail** |
| Browser | **9/9 suites, 437 pass, 0 fail** | First full run: **7/9, 407 pass, 0 assertion failures**. `trust-browser` and `phase-d-ui` exited 1 at start-up with `EADDRINUSE` on 127.0.0.1:8766 / :8796, a port collision with another process on this shared box, not a test failure. They were rerun alone in an isolated network namespace: **2/2, 34 pass**. Combined: **9/9, 437 pass, 0 fail**. |

These match the integrator's closure table: 54 suites and 1667 checks per Node.

New suite `phase1-closure-regressions`: 29/29 on both Nodes. `phase1-security` 41/41. `oauth-handoff-browser` 8/8 (both Nodes).

**SEC-05 timing reruns** (`worker/test/phase1-security.mjs`, 5 runs per Node, `sec05-reruns.txt`): 10/10 PASS. Averages: known 16–19 ms vs unknown 17–23 ms on both Nodes. Unknown is never faster.

**fr-render reruns** (Node 24, 3 runs, `fr-render-reruns.txt`): 3/3 PASS. It also passed in both full fast runs.

The tests apply to the actual commit: the worktree is at `00264a1`, `worker/dist/worker.js` is rebuilt from `worker/src` by the fast run, and dependency manifests are unchanged since `ee8607f`.

---

## 2. CI run 47702507158 (CI, read-only)

`preview-guard` workflow, head `00264a1`, conclusion **failure**. 2 of 3 jobs failed. Tails are saved as `ci-47702507158-failed-tails.txt`.

- **`local-suites (22)`:** `phase1-security` 40/41. `FAIL SEC-05 unknown-email login does comparable hashing work (known 147 ms, unknown 28 ms)`. Everything else passed (44/45, 1229 pass, 1 fail).
- **`local-suites (24)`:** `fr-render` 0/1. `FAIL light index.html en fr …`, meaning `document.lang` was still `en` while `localStorage.sc_lang` was already `fr`. Everything else passed (44/45, 1229 pass, 1 fail).

**SEC-05 assessment: test flakiness, not an enumeration leak (SOURCE + LOCAL).**
- In `accounts.js` `passwordOk`, an unknown email and a wrong password each do exactly one PBKDF2-SHA-256 at `ITER` (100,000). Unknown uses the `DUMMY` salt.
- Both answers are the same generic 401 body (the test asserts this, and it passed on CI).
- The per-email DO reservation (`guardLogin`) runs for both.
- The failed sample has the *known* path slower. Four samples summed into one wall-clock figure (4 known: 588 ms total) means one cold-start/GC outlier on the shared runner trips the `unknown >= 0.5 × known` rule.
- Locally the two paths are within a few ms in 10/10 runs.

The test is too weak to prove or disprove a timing leak (n=4, mean, no warm-up, wall-clock including Miniflare dispatch). **Recommendation:** add a warm-up, interleave more samples, and compare medians. Keep it a LOCAL signal, not a gate. Severity: **Low (test quality)**.

**fr-render assessment: test flakiness (SOURCE + LOCAL).**
- `site/` is byte-identical between `ee8607f` and `00264a1` (`git diff --stat` empty), and the `ee8607f` CI run (47600768734) passed `fr-render`.
- The harness uses fixed sleeps (300 ms after navigate, 80 ms after `scSetLang('fr')`). If the i18n script is not ready yet, or the switch takes more than 80 ms on a loaded runner, `lang` stays `en`.

**Recommendation:** poll for `document.documentElement.lang==='fr'` with a timeout. Severity: **Low (test quality)**. This is not a product regression.

---

## 3. Re-review of the S2-F1 fix (SOURCE + LOCAL browser)

- `site/app.js:403`: Google start creates an 18-byte random value `n` and stores `{t, n}` as `sc_oauth_pending` in `sessionStorage`. It then navigates to `…/start?return=…&n=…`. If it cannot create the marker, sign-in does not start.
- `oauth.js:209–222`: `n` is validated (`[\w-]{16,64}`) and stored only in the server-side state row (`hn`). It is not sent to Google.
- `oauth.js:148–152` + `DONE_JS` `:156`: `n` is echoed only as the fragment `#session=…&n=…` on the split-origin path. On the same-origin path, `done.js` now removes `sc_oauth_pending`.
- `site/app.js:412–419`: `consumeOauthSession` reads **and removes** the marker on every page load. It accepts only `#session=v2s…&n=<same n>` and only within 10 minutes.

**Result: S2-F1 is closed (Tested locally in real headless Chrome).** `oauth-handoff-browser` covers: cold tab, missing `n`, wrong `n`, spent marker, a later load clearing the marker, a single accepted hand-off, and replay after success.

A login-CSRF attacker cannot learn the victim tab's `n`. An attacker's own flow carries the attacker's `n`, so the victim's tab refuses it. Residual: this has not been verified on a deployed split-origin layout (LIVE gap, condition 4).

---

## 4. The seven closure fixes (SOURCE + LOCAL), with customer-impact check

| Fix | Where | Verified | Lock-out / ID / ownership / signing / Lifetime / V1 risk |
|---|---|---|---|
| Audit of cold auto-link and signed-in link | `oauth.js:400,419–421`; `accounts.js` `audit(…, detail)` | Rows carry only provider, `cold`, `passwordCleared`, `sessionsRevoked`. Test AUD checks that no email, subject or token is stored. | None. Write-only audit row, 365-day TTL, existing `aud:` prefix. |
| `ownsData` also checks `used:<id>`, fails closed | `accounts.js` `ownsData`; `docs.js` `docsUsed` | An expired `adoc:` row no longer hides published documents. If the DO is unreadable, the claim is refused. | It can only *refuse a claim* (409, nothing moved). The session and legacy key keep working (OWN test). There is no write to `doc.acct` or signing links. Pro accounts are unchanged (`acct.pro` is checked first). |
| `/account/new` cap keyed on IPv6 /64 | `index.js:265–268` | `clientKey`: IPv4 is unchanged (same hash as before), and IPv6 is grouped by /64. | Only affects *creating* new bearer accounts (5/day per /64). Existing accounts are untouched. `ipHash` used as signing evidence is unchanged. |
| `noteAuthFailure` uses the shared limiter | `docs.js:148–158` | Same threshold (refused from the 9th failure in 60 s), /64 grouping, and overflow no longer clears every bucket. | Failures only. A valid credential is not counted. Same per-isolate scope as before. |
| SEC-14 `spendOnce` via GIFT_LOCK | `docs.js` `spendOnce`; `accounts.js` `verify`/`reset` | Atomic `use` with limit 1 on `spent:<kind:hash>`. KV row deleted. If the DO cannot be reached, the request is refused. | Tokens issued before deploy still work once. If the DO is down, verify/reset fail temporarily (the user retries; nothing changes). No new binding. One small DO object per spent token. |
| L3 single origin predicate `isOAuthOriginAllowed` | `oauth.js:106–108`, used at start and callback | Start no longer accepts arbitrary `*.workers.dev` or `WORKER_ORIGIN`. Tests L3 cover the fail-closed case and the listed-origin case. | **Config dependency** (condition 3). No origin is newly allowed. |
| DEF-7 `eraseDoc` paging | `docs.js:803–813` | Follows the KV `list` cursor (up to 1000 pages) and deletes only the matching `:<id>` key. | Only affects documents the owner deletes. Other documents' index rows are not touched. |

Boundaries (SOURCE): no wrangler/binding change. No `paypal*`, `billing*`, email-adapter, pricing, Lifetime or `site/` change in `ee8607f..00264a1`. Code paths changed: `worker/src/{accounts,docs,index,oauth}.js` plus tests and `test-all.mjs`.

---

## 5. Reassessment of earlier conditions

| Item | Stage 2 | Now (00264a1) |
|---|---|---|
| S2-F1 hand-off guard | Low, open | **Closed** (Tested locally, real Chrome, local). LIVE not verified. |
| S2-F2 / O1 Google-only recovery | Low, open | **Open by design: owner decision O1 pending.** `forgot` still needs `acct.ph` (`accounts.js` `forgot`). No change. |
| SEC-30 / B1 | Implemented | **Behaviour unchanged** (cold link clears the password and revokes sessions). Now audited (`oauth-autolink` with `passwordCleared`/`sessionsRevoked`). Still a sound takeover defence. The recovery and UX cost is the owner's call (B1). Scout's recommended (b)+O1 is not implemented. |
| F2 / S2-F3 SEC-07 real browser | Low, open | **Open** (needs an owner-approved preview deploy). |
| F4 / S2-F4 `ownsData` | Low, open | **Largely resolved.** Published documents are now caught via `used:` even after `adoc:` expiry, and it fails closed. Residual: never-sent drafts whose `adoc:` row expired are not counted, and the claim race (D7) remains. Severity Info/Low. |
| `*.workers.dev` residual | Info | **Closed by L3**, with a config dependency (condition 3). |
| Stage 2 overall | PASS WITH CONDITIONS | Conditions 1 and the workers.dev info are resolved. 2–4 remain as above. A new CI condition is added. |

---

## 6. Stale or contradictory claims in the docs (SOURCE)

1. `docs/V2_PHASE1_INSPECTOR_REPORT.md`, "Integrator response" table (≈ lines 318–330): S2-F4 is "Kept open … needs D7" and `isCallbackOriginAllowed` is "No change". Both are superseded by 00264a1 (`ownsData` + `used:`, L3). The function no longer exists.
2. `docs/V2_GAP_REGISTER.md:491` says GAP-SEC29-WORKERS-DEV is "OPEN, accepted for now", while `:520` records it as Implemented / Tested locally. `:414` still says "SC Inspector independent review: PENDING" (Stage 1 and Stage 2 are done; the final review is this report).
3. `docs/V2_PHASE1_IMPLEMENTATION_REPORT.md:83` still says Inspector "**Stage 2 PENDING**". Stage 2 was delivered (PASS WITH CONDITIONS).
4. `docs/V2_PHASE1_FINAL_TEST_REPORT.md` closure note: "GitHub Actions on the closure commit: **pending**". It must now record run 47702507158 = **failure** (SEC-05 on Node 22, fr-render on Node 24). §5 CI "success" is for `ee8607f` only and must not be read as covering 00264a1.
5. `docs/V2_PHASE1_SECURITY_REVIEW.md` mixes the f4f1231 snapshot (TESTED / NOT STARTED) with the closure annotation (Tested locally / Open). This is disclosed in `V2_PHASE1_SECURITY_CLOSURE_REVIEW.md` item 7. Acceptable, but the snapshot sections should be clearly marked historical.

No document claims ACCEPTED, Deployed, Verified in the live preview, or production-ready for Phase 1. I found no false claim of CI success for 00264a1.

---

## 7. Findings (this review)

- **FI-1 — Low (test quality).** `worker/test/phase1-security.mjs:99–105`. The SEC-05 timing check is flaky (n=4, mean, no warm-up). **Repro:** CI run 47702507158 job `local-suites (22)`. Locally it passes 10/10.
- **FI-2 — Low (test quality).** `site/test/fr-render.mjs:61–64`. Fixed sleeps race the language switch. **Repro:** CI run 47702507158 job `local-suites (24)`. Locally it passes 3/3 + 2 full runs.
- **FI-3 — Low (deploy config).** `worker/src/oauth.js:106–108`. Split-origin production needs the Worker origin in `OAUTH_ALLOWED_ORIGINS`, otherwise `start` returns 401. **Repro:** `phase1-closure-regressions` L3 "without OAUTH_ALLOWED_ORIGINS … fails closed".
- **FI-4 — Low (owner decision).** B1 + O1. A cold Google link leaves a Google-only account with no first-password or reset path. **Repro:** `oauth.mjs` SEC-30 checks + `accounts.js` `forgot` requires `acct.ph`.
- **FI-5 — Info.** F4 residual: an unsent draft whose `adoc:` expired is not counted by `ownsData`. The D7 claim race remains.
- **FI-6 — Info (docs).** Stale or contradictory lines in §6.

---

## 8. Not done

- No LIVE check (preview or production), no real Google, no hosted KV/DO.
- No negative rerun of `phase1-closure-regressions` against `ee8607f` (integrator's 15/29 is not independently confirmed).
- CI artifacts were not downloaded. Job logs were read.
- The follow-up delta and final candidate SHA are **pending** and need a short re-check (diff, CI result, the two test hardenings).

Status of this review: **Inspected (SOURCE), Tested locally (both Nodes, fast + browser), CI read-only (failed run). Not Tested in CI (green). Not Deployed. Not Verified in the live preview. Not Accepted by the owner.**

---

# Final candidate 20d8839 delta review

Added Monday 7 December 2026, about 00:03 WAT (Africa/Lagos, UTC+1). Same role and rules. Covers `20d8839f191068f59fd9e11e9ead5b4a2c9b7aee`, a fast-forward of `00264a1` (16 files, +324 / −61). Worktree `<box-scratch>/inspector` moved to this SHA. Evidence: **LOCAL** (this worktree) and **CI (read-only)**. Still not LIVE. Nothing is ACCEPTED. No production readiness is claimed.

## Verdict for 20d8839: PASS WITH CONDITIONS

The earlier conditions that were about CI and the two test flakes are now closed. The remaining conditions are unchanged: owner decisions B1 and O1, the L3 `OAUTH_ALLOWED_ORIGINS` production-config requirement (FI-3), F2 / S2-F3 not verified in a real browser on a guarded preview, and the Info/Low F4 residual (unsent drafts, D7 claim race). No Critical or High finding. No product-code change in this delta.

## Delta scope (SOURCE)

`git diff --stat 00264a1..20d8839` is only docs and two test files: `worker/test/phase1-security.mjs`, `site/test/fr-render.mjs`, and 14 markdown files (including a new `docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md`). **No change** in `worker/src/`, non-test `site/` files, wrangler configs, or package manifests.

## Tests were not weakened (SOURCE + LOCAL)

- **SEC-05.** The equal-body check is unchanged. A new primary check bundles `worker/src/accounts.js` and spies on `crypto.subtle.deriveBits` for PBKDF2: unknown-email and known-wrong-password must make the same non-zero number of calls, and both must be 401. That is a real equal-work assertion (locally: 1 vs 1 on every rerun). The wall-clock check is still `unknown >= 0.5 × known`; the threshold was not loosened. It is now a median of 7 interleaved samples after a warm-up, which is stricter methodology. The spy is unit-level on `login()`; the timing check still goes through the Worker.
- **fr-render.** Fixed sleeps are replaced by polling: 15 s for `document.readyState === 'complete' && typeof scSetLang === 'function'`, then 5 s for `lang === 'fr'` and the French needle (and the width loop polls for the French `h1`). The pass condition is unchanged: `lang` and `sc_lang` must be `fr`, the body must contain the French needle, and the heading must match `/Quand un accord/`. On timeout the last observed state is still failed.

**LOCAL reruns on 20d8839:**

| Run | Node 24.22.1 | Node 22.23.5 |
|---|---|---|
| Fast groups | **45/45 suites, 1231 pass, 0 fail** (`phase1-security` 42; `fr-render` 1) | **45/45 suites, 1231 pass, 0 fail** |
| SEC-05 suite, 3 extra runs | 3/3 PASS; spy 1 vs 1; medians 17–18 ms vs 20 ms | 3/3 PASS; spy 1 vs 1; medians 17–18 ms vs 20–21 ms |
| fr-render, 3 extra runs | 3/3 PASS | 3/3 PASS |

1231 + the unchanged 437 browser checks = 1668, matching the integrator's follow-up table. I did not rerun the full browser group on 20d8839 (no browser test changed). Logs: `<box-path>*`.

## Committed Inspector report vs this file (SOURCE)

`docs/V2_PHASE1_FINAL_INSPECTOR_REPORT.md` at 20d8839 is the 00264a1 report with only box paths redacted (`<box-scratch>/inspector` → `<box-scratch>/inspector`, Node 22 path → `<node22>/bin/node`, log dir → `<box-path>`). **Verdict, conditions, findings and numbers are unchanged.** It does not yet contain this 20d8839 section.

## Stale-doc corrections (SOURCE)

The claimed fixes are accurate and do not change the verdict:

- Integrator-response rows for S2-F4 and `isCallbackOriginAllowed` are marked **superseded at 00264a1**, with a header note that those names and line numbers refer to ee8607f and earlier.
- Gap register ~414 now records Stage 1, Stage 2 and the 00264a1 final review (PASS WITH CONDITIONS). ~491 records GAP-SEC29-WORKERS-DEV as Implemented / Tested locally, with the config residual. New §9.4 lists FI-1..FI-6 and records run 47702507158 as FAILED.
- Implementation report no longer says Stage 2 PENDING.
- Final test report records 47702507158 FAILED and describes the two flakes correctly.

**Leftover (not a new contradiction, but still awkward):** gap register ~505 still names MIG-03 / F4 and GAP-SEC29-WORKERS-DEV in an "Open until fixed" sentence, with a parenthetical that the closure status is in §9.1. §9.4 and the final test report still say CI on the follow-up commit is **pending**, which was true when 20d8839 was written. Those lines should now be updated to record run 47713002992 as success. That is a doc follow-up, not a defect in the code.

## CI run 47713002992 (CI, read-only)

https://github.com/Gabii2178/SignedChange/actions/runs/47713002992

- `head_sha` **20d8839f191068f59fd9e11e9ead5b4a2c9b7aee** (exact).
- Workflow `preview-guard`, run_number 13, event `push`, attempt 1.
- **status: completed; conclusion: success** (started 23:55:12 WAT / 22:55:12 UTC on 6 Dec 2026; finished 00:02:07 WAT / 23:02:07 UTC on 7 Dec 2026).
- All three jobs succeeded: `preview-guard`; `local-suites (22)` (fast step 7 and browser step 8); `local-suites (24)` (same).

The previous CI condition is therefore closed for this SHA: 20d8839 is **Tested in CI**. Still not Deployed, not Verified in the live preview, and not Accepted by the owner.

Status of this delta review: **Inspected (SOURCE), Tested locally (fast groups, both Nodes, plus SEC-05 and fr-render reruns), Tested in CI (run 47713002992, success). Not Deployed. Not Verified in the live preview. Not Accepted by the owner.**
