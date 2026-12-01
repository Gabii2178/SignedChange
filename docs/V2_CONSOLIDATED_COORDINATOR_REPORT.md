# SignedChange V2 — Coordinator consolidated report

Prepared 1 December 2026, about 04:05 WAT (Africa/Lagos, UTC+1), by SC Coordinator, under the eight-agent directive (t307u) and the agent engineering and verification standard (t297u).

**Nothing in this report is ACCEPTED.** Only the owner can accept. No specialist working-tree change was committed, pushed or deployed in this pass. Production, payment logic, Gemini, secrets and customer data were not touched. No real email was sent and no live OAuth login was performed. Secret values are not printed here.

This report is read-only reconciliation of the seven specialist reports plus a check of each clone and of GitHub. Statuses use only: NOT STARTED, IN PROGRESS, IMPLEMENTED, INTEGRATED, TESTED, DEPLOYED, ACCEPTED, BLOCKED, DEFERRED. TESTED in this document means local tests, unless a live preview check is named. DEPLOYED means the current preview Worker actually serves the change.

---

## What was built

All of the following is **local and uncommitted**, except the five PayPal guard files already on GitHub at `2a911e1` (see GitHub state). Nothing below is on the live preview, and nothing is ACCEPTED.

- **Already on the branch (earlier authorisations, not this pass):** Phase A ledger, gap register, deployment history and PayPal guard report at `79e8a04` (owner message t305u, before t307u). Five preview guard files at `2a911e1` (t307u eight-file push): `preview/build-preview.mjs`, `preview/guard-rules.mjs`, `preview/test/preview-guard.test.mjs`, `preview/README.md`, `worker/src/preview-entry.js`. Guard tests 15/15 locally. Live preview still unguarded.
- **SC Scout (Phase A env, clone `/workspace/sc-scout` at `2a911e1`):** uncommitted preview Wrangler config, environment checker, 22 env tests, live-preview verifier, CI workflow (never run on GitHub), deploy runbook, and dated ledger/gap appends (8 paths). Local preview tests 37/37 (15 guard + 22 env). Live HTTP checks 3 pass / 6 fail.
- **SC Gatekeeper (Phase B, `/workspace/sc-gatekeeper` at `79e8a04`):** `issueToken` now retires the previous verification or reset token; 9 new accounts tests (35/35); Apple and Microsoft buttons removed from `site/app.html`. Worker non-payment suites 320/320 locally. `app.js` change is a proposal only.
- **SC Messenger (Phase C, `/workspace/sc-messenger` at `79e8a04`):** shared mail adapter, 12 English templates, event map, `mail.js` rewrite, `docs.js inviteDoc` wired to the adapter, `MAIL_SEND_ENABLED` gate. New suite 32/32. Worker total 343/343 on that tree. Verify/reset mail in `accounts.js` is a proposed patch only, not applied.
- **SC Designer (Phase D, `/workspace/sc-designer` at `79e8a04`):** one 7-link menu on 38 pages; Create opens `#create`; header stays on one row below 1200px; clipped CTA fixed; French keys for search/FX/theme; Apple, Microsoft, identity check and “Email the link” hidden with CSS. New UI suite 22/22. Verified tree: 42 modified files (+94/−62) plus 5 new files (420 lines) = +514/−62 across 47 paths. 47 before and 47 after screenshots.
- **SC Agreements (Phase E, `/workspace/sc-agreements` at `79e8a04`):** root cause of the duplicate-signed-document browser failure identified as the per-IP rate-limit bucket in the test harness, not missing data; harness repaired (155/155 twice on that tree). Concurrent-sign repair bug (GAP-E-RACE-1) and missing in-person fingerprints (GAP-E-V1-2) fixed in `docs.js`. 503 attribution logs added. New suite 46/46 plus 1 recorded known defect.
- **SC Admin (Phase F, `/workspace/sc-admin` at `79e8a04`):** deny-by-default ops console with Access JWT, role matrix, append-only audit, redaction, confirmation for admin actions, XSS and token-in-URL fixes. Tests: 108/108 access, 12/12 integration (temporary `index.js` patch only), 14/14 browser. Routing into `index.js` and `/ops` on `preview-entry.js` are proposals only.
- **SC Inspector (Phase G baseline, read-only):** reproduced 311/311 on the 13 ledger worker suites; independently confirmed live preview PayPal risk R1 still fails; bisected the duplicate-document failure to commit `3e15619`; flagged stale ledger text, missing CI, surge.sh leftovers and the features.html “no password” contradiction.

## What was not done / blocked

- **The live preview is not ready and was not deployed.** It still serves production PayPal identifiers and the PayPal SDK. `/preview-build.json` is still 404. Coordinator re-checked this with a read-only GET at 03:50 WAT (Africa/Lagos).
- No specialist work was committed, pushed, merged to main, or integrated into one tree. Six of seven specialist clones are still based on `79e8a04`, not on tip `2a911e1`.
- Shared-file proposals were not applied: `index.js` ops routing, `preview-entry.js` `/ops`, Messenger’s `accounts.js` mail patch, Gatekeeper/Designer `app.js` patches, Agreements P-E-1 rate-limit change, Admin billing-ops test diff, Designer P-1 (`#akey`).
- Real email, Resend domain verification, and real Google login were not attempted (need owner approval).
- Credential rotation was not performed. Box `secret/` folders were not deleted.
- `GOOGLE_CLIENT_ID` was not moved to a secret (needed before a config-driven preview deploy).
- `MAIL_SEND_ENABLED` was not set. Lifecycle notification triggers, French templates, Cron reminders and the in-app notification centre were not built.
- Ops console is not wired into the running Worker. No `OPS_DB` D1, no Access app, no first super_admin, no F-11 metadata view, no F-12 preview data-source decision.
- PDF 503 root cause is not proven. Blocked on one owner-approved preview write test and confirmation of the Workers plan.
- Policy for old in-person records without fingerprints, photo/document retention alignment, rendered side-by-side compare, immutable PDF archive, and bearer-key expiry/revocation were not started.
- Pricing copy still shows $9 / $49 Lifetime on live pages. Buy, Restore Pro and Gift stay visible (payment boundary).
- CI has never run on GitHub. There is still no useful consolidated `npm test` (the Worker script exits 1). Stale suites `v2.mjs` and `v3.mjs` still fail at HEAD; `gift.mjs` has no assertions.
- Apple and Microsoft remain deferred (credentials). Designer hid the buttons with CSS; Gatekeeper removed them from `app.html`; `app.js` still mentions them.
- The file `v2-phase-instructions-t300u.md` never appeared on the box. Several agents noted this. Work followed the eight-agent directive, the verification standard, and the coordinator brief.

---

## 1. Coordinator execution report and current GitHub state

### 1.1 GitHub state (verified)

Verified with `git ls-remote origin` from `/workspace/sc-scout` on 1 December 2026, and with a read-only GET of the live preview at **03:50 WAT (Africa/Lagos)**.

| Item | Verified value |
|---|---|
| Authorised branch | `Gabii2178-patch-1` |
| Remote branch tip | `2a911e126607460af89d71f4bb90c3d9f30e45da` (short `2a911e1`) |
| Commit message | `feat(preview): repo-owned preview PayPal guard and isolation build (local-tested, not deployed)` |
| Commit time | 03:28:46 WAT (Africa/Lagos), 1 December 2026 (commit date 02:28:46 UTC) |
| Parent | `79e8a047c905076cdd7b4c7186114df3597a165a` |
| `79e8a04` parent | `7027982c1196131f8dd21089264f326abe31e507` (Phase A audit doc) |
| Earlier code on the branch | `b1259558da0494ab717f5a220ff18bb31198de3f` (auth completion; this is still what the preview serves) |
| `main` | `3ba3e8602eef1107d3d17c3e1afa4b47a5b77b89` — not merged into, not used |
| Preview Worker | `signedchange-v2-preview` |
| Preview URL | `https://signedchange-v2-preview.signedchange.workers.dev` |
| Active preview deployment (last Cloudflare GET by SC Scout, 1 Dec) | `bf7536b1-fdf1-4a4e-97f8-5b23d2394063` / version `e2bfb344-6e9e-4f17-949a-a7fc474b3f28` (number 14), 01:42:09 WAT, message “preview b125955 auth completion (t296)” |
| Coordinator live check, 03:50 WAT | `GET /preview-build.json` → **404**, header `x-signedchange-preview: throwaway`, CSP `form-action 'self'; frame-src 'none'` (old box wrapper, not the guard). **The guard is not deployed.** |
| Production | `signedchange-unlock` / `https://signedchange.com` — identification only; settings, secrets and data were not read |

Files in `2a911e1` versus `79e8a04` (exactly the five authorised guard paths, +424 lines): `preview/README.md`, `preview/build-preview.mjs`, `preview/guard-rules.mjs`, `preview/test/preview-guard.test.mjs`, `worker/src/preview-entry.js`.

Files in `79e8a04` versus `7027982`: `docs/V2_DELIVERY_LEDGER.md`, `docs/V2_GAP_REGISTER.md`, `docs/V2_DEPLOYMENT_HISTORY.md`, and `docs/V2_PREVIEW_PAYPAL_GUARD_REPORT.md`.

**On the ninth path:** Inspector asked whether `docs/V2_PREVIEW_PAYPAL_GUARD_REPORT.md` in `79e8a04` violated the directive’s “exactly eight files”. It does not. That commit was pushed under owner message t305u, **before** t307u. t307u then authorised the three Phase A docs (already in `79e8a04`) plus the five guard files (then pushed as `2a911e1`). No duplicate of those eight files was created in this programme.

The committed ledger still says the branch tip is `7027982` and that “no commit, push or deploy was authorised”. That text is **stale**. It was true when the ledger was drafted; it is not true of the branch now.

### 1.2 What each agent did

| Agent | Base SHA | Working tree | Commit / push / deploy | Result in brief |
|---|---|---|---|---|
| SC Coordinator | n/a | This report only | None of the specialist trees | Distributed the seven workstreams, kept file ownership separate, collected reports, verified clones and GitHub, did **not** apply diffs or mark anything ACCEPTED |
| SC Scout | `2a911e1` (fast-forwarded during the pass) | 8 uncommitted paths | None | Preview config, checker, tests, runbook, CI draft; live preview still unguarded (3/9 live checks pass) |
| SC Gatekeeper | `79e8a04` | 3 modified + 1 new report | None | Single-token issue, Apple/MS buttons removed, 35 account tests, 320/320 worker; security notes recorded |
| SC Messenger | `79e8a04` | 2 modified + 8 new | None | Shared adapter + invitation wiring, 32/32 and 343/343; accounts.js patch not applied |
| SC Designer | `79e8a04` | 42 modified + 5 new | None | Navigation, header, French, CSS hides; 22/22 new UI tests; m4 still 152/154 on that tree |
| SC Agreements | `79e8a04` | 2 modified + 2 new | None | Rate-limit root cause for D-6, race and fingerprint fixes, 46/46 + 1 known; m4 155/155 on that tree |
| SC Admin | `79e8a04` | 4 modified + new ops modules, tests, diffs, report | None | Console implemented locally, **not** routed; 108/108, 12/12, 14/14 |
| SC Inspector | reviewed `79e8a04`, fetched `2a911e1` | Clean (read-only) | None | Baseline review only; R1 FAIL on live preview; 311/311 confirmed; ready for a later post-integration review |

No agent independently deployed or pushed competing changes. Scout’s origin matches `2a911e1`. The other specialist remotes were not all fetched after that push; their local HEADs remain `79e8a04`.

---

## 2. Updated delivery ledger

Primary status is the single bucket. Qualifiers must not be ignored. **Nothing is ACCEPTED or DONE.** “DEPLOYED” refers only to what the current preview (`b1259558` + the old box wrapper) already served before this programme. Local specialist deltas are not DEPLOYED.

### 2.1 Status summary (updated 1 Dec, ~04:05 WAT)

| Primary status | IDs (this consolidation) |
|---|---|
| DEPLOYED on the current preview, with listed limitations | A-1–A-6 (baseline), O-1 (live Google login NOT VERIFIED), O-4, document D-1–D-5, I-1, T-1 |
| DEPLOYED on preview but BLOCKED / DEFERRED on credentials | O-2, O-3 (backend present; customer buttons removed or hidden only in uncommitted trees) |
| IMPLEMENTED in repo (`2a911e1`), TESTED locally, **not DEPLOYED** | PAY-PREV-1 (guard files only) |
| IMPLEMENTED + TESTED locally, **uncommitted**, not INTEGRATED into the branch tip as a single tree | ISO-1, CI-1 (Scout); Gatekeeper `issueToken` delta; C-3, C-4, C-6–C-10; Phase D PD-2, PD-3, PD-4a, PD-5a, PD-5b, PD-6, PD-7, PD-8, PD-9, PD-10; GAP-E-RACE-1, GAP-E-V1-2; AD-1 / F-4–F-9 (console module) |
| IMPLEMENTED, live behaviour NOT VERIFIED | E-1 |
| IMPLEMENTED, NOT INTEGRATED into the running Worker / authorised branch | E-2 (invitation path is integrated only in the Messenger working tree), AD-1 (routing not applied), BILL-1 |
| IN PROGRESS | D-6 / GAP-A5-5 (harness fix local; still fails at HEAD), D-7 / GAP-A5-6 (blocked on a preview write), REG-1 |
| BLOCKED | C-5 (accounts.js ownership), PD-4b, PD-5c, PD-12, F-3 wiring, F-8 billing-ops file ownership, F-12, GAP-MISS-LIVE, GAP-ENV-1 |
| DEFERRED | PAY-1, C-12, PD-11 / PR-1 (proposal P-2), F-11, GAP-OAUTH-DEFER (credentials) |
| NOT STARTED | CMP-1, PDF-ARCH-1, BK-EXP-1, GAP-E-V1-3, F-10 (preview deploy of the console), lifecycle mail triggers, French templates |

**ID collision (flagged, not silently merged):** Phase A / Agreements use `D-1`–`D-7` for documents. Designer independently numbered UI work `D-1`–`D-12`. In this ledger, document IDs stay `D-1`–`D-7`. Designer IDs are written `PD-1`–`PD-12`.

### 2.2 Requirement rows

| ID | Requirement | Status now | Notes |
|---|---|---|---|
| A-1–A-6 | Registration, verify, login, forgot/reset, sessions, bearer claim | DEPLOYED on preview (baseline). Gatekeeper token-index change is IMPLEMENTED + TESTED locally (accounts 35/35), not DEPLOYED | Real mail still NOT VERIFIED |
| O-1 | Google OAuth | DEPLOYED (fixture TESTED 48/48). Live login NOT VERIFIED | GAP-MISS-LIVE |
| O-2, O-3 | Apple, Microsoft | DEPLOYED backend; BLOCKED/DEFERRED on credentials. UI removed or CSS-hidden only in uncommitted trees | `app.js` still maps them |
| O-4 | Fixture isolation | DEPLOYED, TESTED | Unchanged this pass |
| D-1–D-5 | Create/sign/access/compare/photos/verify | DEPLOYED (local suites still pass where re-run) | Field compare exists; rendered side-by-side does not |
| D-6 | Duplicate signed document | IN PROGRESS | See gap GAP-A5-5. Agreements: TESTED locally after harness fix (155/155). Inspector at HEAD: FAIL 152/154, bisected to `3e15619` |
| D-7 | Owner PDF 503 | IN PROGRESS; BLOCKED on owner preview write | KV-delay theory refuted for a pending doc (local). Root cause not proven |
| I-1 | EN/FR | DEPLOYED, TESTED. Designer added 7 keys and reports 441/441 locally | Inspector on the live preview still saw an English search placeholder (Designer change not deployed). See also the 435 vs 441 note in §6 |
| T-1 | FX + optional identity | DEPLOYED (local). Identity provider still absent | Designer hid the identity control (CSS only) |
| E-1 | Verify/reset mail | IMPLEMENTED; NOT VERIFIED | Messenger adapter patch for this path is BLOCKED on Gatekeeper file ownership |
| E-2 | Invitation mail | IMPLEMENTED + TESTED in Messenger tree (C-4). Not INTEGRATED into the branch. Not DEPLOYED | Still fake-only at HEAD |
| AD-1 | Ops console | IMPLEMENTED locally (F-1–F-9). NOT INTEGRATED (no `index.js` / `preview-entry.js` change). F-10 NOT STARTED | |
| PR-1 | New pricing on live pages | NOT STARTED / DEFERRED as Designer P-2 | Live preview still $9 / $49 Lifetime (Inspector) |
| PAY-1 | Payment/billing product work | DEFERRED | Standing payment boundary held |
| REG-1 | Traceability register | IN PROGRESS | This report is the new independent record; the committed ledger is stale |
| ISO-1 | Repo-owned preview isolation | IMPLEMENTED + TESTED locally in Scout’s tree (uncommitted). Not INTEGRATED. Not DEPLOYED | Live preview still used the box-only wrapper |
| PAY-PREV-1 | Preview must not load production PayPal | Guard INTEGRATED in repo `2a911e1` and TESTED locally (15/15, 0 forbidden refs). Live preview **not guarded** — not DEPLOYED | R1 still FAIL |
| CMP-1 | Rendered side-by-side compare | NOT STARTED | Field compare exists |
| PDF-ARCH-1 | Immutable PDF archive | NOT STARTED | |
| BK-EXP-1 | Bearer-key expiry/revocation | NOT STARTED | Owner confirmation still needed |
| BILL-1 | Billing package on the running Worker | IMPLEMENTED (isolated), NOT INTEGRATED | Also blocks F-12 |
| CI-1 | CI + consolidated test command | Workflow IMPLEMENTED locally (uncommitted), never run on GitHub. No useful `npm test` | GAP-R8 remains open |
| C-5 | Verify/reset use the shared adapter | BLOCKED | Same-file coordination with Gatekeeper |
| C-11, C-12 | Event map / in-app centre | IMPLEMENTED (map only) / DEFERRED | Only `invite.sign` is wired |
| PD-5c, PD-11, PD-12 | Payment controls, pricing copy, Google “pending” text | BLOCKED / DEFERRED | P-2 is an owner copy decision; P-4 needs `app.js` |
| F-11, F-12 | Agreement metadata; preview billing data source | DEFERRED / BLOCKED | Owner decisions |
| GAP-E-RACE-1, GAP-E-V1-2 | Concurrent-sign corruption; in-person fingerprints | TESTED locally in Agreements tree, not INTEGRATED, not DEPLOYED | |
| GAP-E-V1-3 | Legacy records without fingerprints | NOT STARTED | Owner policy |

---

## 3. Updated gap register

No mandatory gap is marked resolved or downgraded. Local progress is recorded as progress, not as closure, until it is integrated, deployed and (where needed) verified on the preview.

### 3.1 The 13 mandatory gaps (directive §7)

| # | Mandatory issue | Register ID | Status now (not downgraded) |
|---|---|---|---|
| 1 | Production PayPal SDK and live plan on the current preview | GAP-A5-1 / PAY-PREV-1 / R1 | **Open. Still FAIL on the live preview** (Inspector browser + curl; Scout 3/9 live checks; coordinator GET at 03:50 WAT). Guard exists in repo `2a911e1` and passes locally. Not deployed |
| 2 | Preview isolation depended on files outside the repository | GAP-A5-2 / ISO-1 | **Open.** Scout added a repo-owned config, checker and runbook in an uncommitted tree. Live preview is still the box-built `b1259558` wrapper. Box `secret/` folders remain (GAP-R5) |
| 3 | Google and Resend credentials pasted in chat; rotation required | GAP-A5-3 | **Open.** Owner decision. No rotation in this programme. Values not read or printed |
| 4 | Real email delivery and sender-domain verification unverified | GAP-A5-4 / GAP-MISS-LIVE (mail) | **Open / BLOCKED** on owner approval and a dashboard check. Messenger added a `MAIL_SEND_ENABLED` gate (local, uncommitted). Domain status still unknown |
| 5 | Duplicate signed-document browser failure | GAP-A5-5 / D-6 | **Open.** Agreements: root cause in the local harness is the 60/min per-IP limiter (the signed document was present; the page showed “Too many requests”). Harness fix TESTED locally (155/155). Inspector, without that harness fix, still FAILs 152/154 at HEAD and bisected the failure to `3e15619` (`loadOauth()`). The product limiter design is only a proposal (P-E-1). Not deployed |
| 6 | Owner PDF 503, root cause unknown | GAP-A5-6 / D-7 | **Open.** IN PROGRESS locally: KV-delay theory refuted for a pending document (404 or a PDF, not 503). Remaining candidates: lifecycle Durable Object failure, or a platform CPU/memory 503. Logging added locally. BLOCKED on an owner-approved preview write test and Workers-plan confirmation. Original 503 body was not captured in this programme |
| 7 | Invitation email disconnected from real delivery | GAP-DISC-1 / E-2 | **Open.** Messenger wired `inviteDoc` to a real adapter in an uncommitted tree, behind `MAIL_SEND_ENABLED`. At branch HEAD the invitation path is still fake-only. Account verify/reset still use the old sender (C-5 blocked). Not deployed; no real send |
| 8 | Operations Console not integrated into the running Worker | GAP-DISC-2 / AD-1 | **Open.** Module IMPLEMENTED locally. `index.js` and `preview-entry.js` were not edited. Live `/ops/` is still 404. F-10 not started |
| 9 | Preview deploy config and reproducible tooling incomplete | GAP-A5-2 / ISO-1 (tooling) | **Open.** Guard build files are in `2a911e1`. Scout’s `wrangler.preview.jsonc`, checker, runbook and CI workflow are uncommitted. Inspector correctly says a deploy of the current tip can still bypass the runtime guard if `main` or `run_worker_first` is wrong |
| 10 | Real Google login not verified | GAP-MISS-LIVE (Google) / O-1 | **Open / NOT VERIFIED.** Correctly not attempted. UI on the preview still shows a “configuration pending” line even when Google is ready (Designer/Gatekeeper P-4, not applied) |
| 11 | Apple and Microsoft OAuth deferred | GAP-OAUTH-DEFER / O-2, O-3 | **Open; still DEFERRED** on credentials. Local UI only: buttons removed (Gatekeeper) or CSS-hidden (Designer). Backend kept. Not deployed |
| 12 | Side-by-side compare, immutable PDF archive, bearer-link expiry | GAP-CMP-1, GAP-PDF-ARCH-1, GAP-BK-EXP-1 | **Open; all three still NOT STARTED** (field compare already exists). Owner decisions P-E-6, P-E-7 |
| 13 | CI and a reliable consolidated test command missing | GAP-R8 / CI-1 | **Open.** Scout drafted `.github/workflows/preview-guard.yml` (uncommitted, never run). `worker/package.json` still has `"test": "echo … && exit 1"`. Browser tests still hard-code ports and `/opt/cursor/artifacts` |

### 3.2 Other existing gaps (retained)

| ID | Status now |
|---|---|
| GAP-DISC-3 | Open. Identity provider still absent. Designer hid the control with CSS (local) |
| GAP-DISC-4 | Open; out of scope. Billing package still not imported |
| GAP-PR-1 | Open; NOT STARTED on live pages. Designer P-2 is a proposal only |
| GAP-SURGE-1 | Open. Live `sitemap.xml` still lists 28 surge.sh URLs (Inspector). `email.js` and verify-QR defaults unchanged (payment / shared paths) |
| GAP-UI-HDR-1 | Locally TESTED as fixed in the Designer tree (PD-10). Still Open on the live preview (change not deployed) |
| GAP-R5 | Open. Box `secret/` folders remain. Deletion needs owner confirmation |
| GAP-CF-LIFE | Open (low). Later runs including Phase A were 23/23; flake not proven gone forever |
| GAP-CF-LIMIT | Open. Reconfirmed by Gatekeeper and Inspector: per-isolate `Map`, resets at 5,000 keys. Implicated in D-6 / P-E-1 |
| GAP-CF-PHOTO | Open. Agreements reviewed and proposed alignment (P-E-4); not started |

### 3.3 New gaps raised in this programme

| ID | Source | Severity | Status |
|---|---|---|---|
| GAP-ENV-1 | Scout | Medium | Open. A config-driven deploy would drop the preview’s plain-text `GOOGLE_CLIENT_ID` unless it is stored as a secret first. Owner decision. Value not read |
| GAP-ENV-2 | Scout | Low | Open (recommendation). Runtime `preview-entry.js` still serves if PayPal URLs are non-PayPal but not loopback, if PayPal credentials are set, or if `SITE_ORIGIN` is production. Static checker blocks these in the uncommitted config. Guard files were not modified |
| GAP-ENV-3 | Scout | Low | Fixed in Scout’s uncommitted config (`find_additional_modules: false`) and covered by a checker rule. Not in the branch until that config is committed |
| GAP-E-RACE-1 | Agreements | High (data integrity), local fix | TESTED locally, not integrated, not deployed. Before the fix, 9/40 concurrent-sign rounds could store a record that failed verify |
| GAP-E-V1-2 | Agreements | Medium, local fix | TESTED locally. In-person records without `v:3` lacked fingerprints |
| GAP-E-V1-3 | Agreements | Medium | NOT STARTED. Policy for already-stored records without fingerprints — owner decision. Recorded as a known defect in `phase-e.mjs` |
| GAP-GK-ENUM | Gatekeeper | Low | Open. Unverified login with a correct password returns a distinct 403 `email-unverified`. Left unchanged |
| GAP-GK-MAILCAP | Gatekeeper | Medium once mail is live | Open. No per-address cap on forgot/resend; only a per-IP limit |
| GAP-GK-PW | Gatekeeper | Low | Open. Password policy is length-only (10–200). Recorded, not changed |
| GAP-TEST-STALE | Inspector | Medium | Open. `worker/test/v2.mjs` and `v3.mjs` fail at HEAD (stale `/doc/create` contract; v3 also needs `/tmp/att.jpg`) |
| GAP-TEST-GIFT | Inspector | Low | Open. `gift.mjs` exits 0 with no assertions |
| GAP-COPY-NOPW | Inspector | Low | Open. `/features.html` says “There is no password”, but `#account` offers email/password accounts (live preview) |
| GAP-ACCEPT-1 | Inspector | Low | Open. `POST /doc/accept` is handled and tested but has no frontend caller. Intent unconfirmed |
| GAP-OPS-RL | Admin | Low | Open. No Worker-level rate limit on `/ops` (relies on Access in front) |

---

## 4. Traceability matrix

Evidence is local unless marked live. “Commit SHA” for uncommitted work is none.

| Requirement | Principal files | Tests | Status |
|---|---|---|---|
| PAY-PREV-1 / GAP-A5-1 | `preview/build-preview.mjs`, `guard-rules.mjs`, `worker/src/preview-entry.js` (`2a911e1`) | `preview-guard.test.mjs` 15/15; guarded build 0 forbidden refs (LOCAL). Live `/preview-build.json` 404; browser loaded PayPal SDK twice | INTEGRATED in repo; TESTED locally; **not DEPLOYED** |
| ISO-1 / GAP-A5-2 | Scout `preview/wrangler.preview.jsonc`, `check-preview-env.mjs`, runbook (uncommitted) | `preview/test/*.test.mjs` 37/37; Wrangler 4.169.1 dry-run (LOCAL) | IMPLEMENTED, TESTED locally; not INTEGRATED; not DEPLOYED |
| CI-1 / GAP-R8 | `.github/workflows/preview-guard.yml` (uncommitted) | Never run on GitHub | IMPLEMENTED locally only |
| A-1–A-6, token supersession | `worker/src/accounts.js` `issueToken` (uncommitted); tests in `accounts.mjs` | Gatekeeper 35/35; others still ran 26/26 on the old file | Baseline DEPLOYED; delta TESTED locally |
| O-1 | `worker/src/oauth.js` (unchanged this pass) | `oauth.mjs` 48/48 (fixture) | DEPLOYED; live login NOT VERIFIED |
| C-3, C-4, GAP-DISC-1 | `email-adapter.js`, `email-templates.js`, `mail.js`, `docs.js` `inviteDoc` | `email-phase-c.mjs` 32/32; phase4 14/14 | TESTED in Messenger tree; not on the branch |
| C-5 | Proposed `accounts.js` deliver() patch | 26/26 in a scratch copy only | BLOCKED |
| PD-2, PD-3, PD-10, GAP-UI-HDR-1 | `site/sc.css`, 38 HTML pages | `phase-d-ui.mjs` 22/22; i18n 441/441 (Designer tree) | TESTED locally; not DEPLOYED |
| PD-5a/b, PD-6 | `site/sc.css` (hide); Gatekeeper also deleted Apple/MS buttons in `app.html` | phase-d-ui; Gatekeeper screenshots | TESTED locally; two different approaches (see conflicts) |
| D-6 / GAP-A5-5 | `site/test/m4-browser.mjs` (Agreements harness); product limiter in `index.js` unchanged | Agreements 155/155; Designer and Inspector 152/154 | IN PROGRESS; not closed |
| D-7 / GAP-A5-6 | `docs.js` log lines (uncommitted) | `phase-e.mjs` (local KV simulation) | IN PROGRESS; BLOCKED |
| GAP-E-RACE-1, GAP-E-V1-2 | `worker/src/docs.js` | `phase-e.mjs` 46/46 + 1 known; sign-race 20/20 | TESTED locally |
| AD-1 / F-4–F-9 | `worker/src/ops/*`, `worker/ops-ui/*` | 108/108, 12/12 (temp `index.js`), 14/14 browser | IMPLEMENTED; NOT INTEGRATED |
| F-3, F-10 | Proposed `index.js` and `preview-entry.js` diffs | Integration tests used a temp copy only | BLOCKED / NOT STARTED |
| E-1, GAP-A5-4, GAP-MISS-LIVE | Existing `accounts.js` deliver(); proposed adapter | Fake mail only | NOT VERIFIED; no live send |
| CMP-1, PDF-ARCH-1, BK-EXP-1 | None new | Assessment only | NOT STARTED |

Browser evidence: Phase A and Designer local screenshots; Inspector 10 live-preview screenshots (read-only); Admin 13 local ops screenshots. No Phase B/C/E live-preview journey. No specialist change appears on the preview.

---

## 5. Architecture and integration report

### 5.1 File ownership and actual overlaps

Verified with `git diff` in each clone. All specialist code clones except Scout were based on `79e8a04`; the branch tip is now `2a911e1`. Any integration must rebase onto `2a911e1` first.

| Path | Who touched it | Conflict type |
|---|---|---|
| `worker/src/accounts.js` | Gatekeeper changed `issueToken` (token index). Messenger proposed replacing `mailMode`/`deliver()` with the shared adapter, based on the same `79e8a04` file | **Same file, different hunks — mergeable, but one integration pass is required.** Messenger’s 26/26 was not run on Gatekeeper’s 35-test file. Applying both without a combined re-test is not evidence |
| `site/app.html` | Gatekeeper deleted `#oauthApple` and `#oauthMicrosoft`. Designer changed the primary nav and the search placeholder | **Same file, different hunks — textually mergeable.** Product approach conflict: Designer hid Apple/MS with CSS and left the markup; Gatekeeper removed the buttons. Recommendation: keep the button removal, keep Designer’s nav and placeholder, and drop the now-redundant hide rule for those two buttons (or leave it as defence in depth) |
| `site/test/m4-browser.mjs` | Designer: three assertion updates (breakpoint 768→1200, French “sombre”). Agreements: test IP isolation, list-error capture, `/tmp` artifact fallback, ignore `chrome-extension://` | **Same file, different hunks — textually mergeable (no overlapping line numbers).** Both changes are needed. Neither tree contains the other |
| `worker/src/docs.js` | Messenger: `inviteDoc` only. Agreements: `createDoc` fingerprints, sign-repair race, 503 logs | **Same file, different functions — mergeable** with a three-way merge |
| `worker/src/preview-entry.js` | Scout / coordinator: committed in `2a911e1` (API prefixes `/account /doc /redeem /verify /check /fx`). Admin proposes adding `/ops` | **Forward-port required.** Admin’s note is against `2a911e1`; the Admin clone itself is still on `79e8a04`, which does not contain this file |
| `worker/src/index.js` | Admin proposed `routeOps` after OPTIONS. Agreements proposed P-E-1 (per-account limiter + retry). Neither applied | **Shared file, two proposals.** Route ops is required to integrate the console. P-E-1 should not be silently applied; it changes product rate-limit behaviour and needs a conscious decision |
| `site/app.js` | Untouched. Proposals: Gatekeeper `app.js.diff` (Google-only wiring + pending text); Designer P-3 (`tpl.custom`) and P-4 (pending text — overlaps Gatekeeper); Agreements P-E-1 (retry after 429) | **Proposal-only overlap on `loadOauth` / pending text.** One combined `app.js` patch should be written at integration time |
| `worker/test/billing-ops.mjs` | Admin proposed a migration diff; file not edited in the Admin tree | Ownership block. Unmodified suite fails against the new auth (Admin: 0 pass, 6 FAIL, then TypeError). Inspector, on the **unmodified** HEAD auth, got 21/22 (Chrome screenshot timeout). Those results are not comparable |
| `docs/V2_DELIVERY_LEDGER.md`, `docs/V2_GAP_REGISTER.md` | Scout appended dated sections in the working tree | Do not push those appends as the system of record; this consolidated report supersedes them. A later ledger update should be a single coordinated edit |
| Most Designer HTML/CSS/i18n, Messenger `email-*.js`, Admin `ops/*`, Scout `preview/wrangler.preview.jsonc` and checker | Single owner | No overlap found |

Payment, PayPal, Gemini, production Worker settings, and `worker/src/email.js` (Pro welcome / surge defaults) were left untouched, as required.

### 5.2 Proposed integration order

Do **not** let each bot push its own clone. Do **not** merge to `main`. After owner approval of the exact paths and of a later commit SHA:

1. Branch from current `Gabii2178-patch-1` tip `2a911e1` (guard files already present).
2. Take Scout’s uncommitted preview config, checker, tests, runbook and CI workflow (and only a coordinator-written ledger/gap update, not two competing appends).
3. Add Admin `worker/src/ops/*` and `worker/ops-ui/*` (no routing yet).
4. Merge Designer CSS, shared HTML, i18n, controls, trust, and new Phase D tests.
5. Three-way merge `site/app.html` (Designer nav + placeholder, Gatekeeper button removal).
6. Three-way merge `worker/src/accounts.js` (Gatekeeper `issueToken` first, then Messenger `deliver()` adapter, adjusted to the post-Gatekeeper file).
7. Three-way merge `worker/src/docs.js` (Agreements integrity fixes first, then Messenger `inviteDoc`).
8. Three-way merge `site/test/m4-browser.mjs` (both Designer and Agreements hunks).
9. Shared files last, and only the approved ones: `index.js` `routeOps`; `preview-entry.js` add `/ops`; optional combined `app.js` (P-3, P-4 / Gatekeeper); optional billing-ops test diff. **Do not apply P-E-1 unless the owner agrees to change limiter behaviour.**
10. Rebuild `worker/dist/worker.js` and the guarded preview bundle. Re-run the full matrix in §6 on **one** integrated tree, including accounts (expect 35, plus any new mail assertions), email-phase-c 32, phase-e, phase-d-ui, m4-browser (expect the Agreements harness + Designer assertions), ops suites, and the 13 ledger suites.
11. Stop. Present branch, SHA, build output, config verification, tests, production-untouched confirmation and rollback. **Do not deploy** until the owner approves that exact SHA and Worker.

### 5.3 Architectural notes (supported)

- Invitation mail was fake-only because accounts and invitations used two senders; only accounts were later pointed at Resend (Messenger, with commit evidence `ede2b68` / `5b87e51`).
- The ops console cannot show live billing data even after routing: it reads a D1 ledger that is not on the running Worker’s request path; the live Worker records payments in KV; preview payments are meant to be disabled (Admin F-12).
- The current preview isolation still depends on box-only deploy tooling until Scout’s config is committed and used.

---

## 6. Test report (count reconciliation)

**There is no single official total.** 311, 320 and 343 are all locally true on different trees and different suite lists. “331” appears in no repository file; Inspector traced it to a Phase A chat summary summing error. I did not re-run the suites in this pass; counts below are taken from the named agent reports and, where noted, from Inspector’s independent reproduction.

### 6.1 Why 311, 320 and 343 differ

The **13 ledger worker suites** (the Phase A comparable set) are:

`access` 14 + `accounts` 26 + `oauth` 48 + `phase4` 14 + `phase5` 12 + `lifecycle` 23 + `lifecycle-draft` 31 + `reliability` 33 + `sign-race` 20 + `three-fixes` 16 + `confirming` 6 + `m5-audit` 13 + `trust` 55 = **311**.

Inspector reproduced **311/311**, 0 fail, 0 skip, on `79e8a04` (and stated the result carries to `2a911e1` because `site/` and `index.js` are unchanged there).

| Claimed total | Who | What was counted |
|---|---|---|
| **311/311** | Phase A, Inspector, Messenger baseline, Agreements (ledger set) | The 13 suites above, with **accounts 26/26** |
| **320/320** | Gatekeeper | The same 13 suites, but **accounts 35/35** (26 + 9 new tests in the Gatekeeper tree). 311 − 26 + 35 = 320 |
| **343/343** | Messenger | The 13 suites at accounts 26/26 (**311**) **plus** new `email-phase-c.mjs` **32/32**. 311 + 32 = 343 |

These totals must not be added together. After integration, the comparable worker total should be stated as: 13 ledger suites with the **35-test** accounts file, plus any new suites actually present (email-phase-c, phase-e, ops-access), each named separately.

### 6.2 Other count differences (not errors in the same run)

| Item | Figures | Reconciliation |
|---|---|---|
| `accounts.mjs` | 26 vs 35 | 26 is the committed file. 35 is Gatekeeper’s uncommitted file. Messenger also reported accounts 26/26 after the `mail.js` `emailOk` side effect, on the 26-test file |
| `m4-browser.mjs` | 152/154 (Phase A, Designer, Messenger, Inspector) vs 155/155 (Agreements, twice) | Same two baseline failures: “copying a signed document…” and “no non-payment external host” (box Chrome extension). Agreements changed the harness (per-step IP, 429 ≠ empty list, ignore `chrome-extension://`) and then passed 155/155. Designer still has 152/154 because that tree does not include the harness fix. Inspector confirmed the product-facing failure at HEAD and bisected it to `3e15619`. Both reports can be true |
| i18n keys | Gatekeeper 435/435; Designer 441/441, “7 new keys” | Different trees. Designer added 7 key names in `fr.js`. 435 + 7 = 442, not 441. I did not re-run the coverage tool; the +6 vs +7 difference is **unverified** |
| `billing-ops.mjs` | Inspector 21/22 (Chrome timeout) on HEAD; Admin 0 pass, 6 FAIL, then TypeError on the **rewritten** auth, and 22/22 with the proposed test diff | Different code. Not a contradiction |
| Designer file count | “47 files, +514/−62” | Verified: 42 modified (+94/−62) + 5 new files (420 lines) = 47 paths, +514/−62 |
| Agreements suite caveat | Some browser suites and the last eight worker suites ran on the fixed build **before** two `console.warn` log lines were added | Recorded. The first five worker suites and `phase-e.mjs` were re-run on the final build |

### 6.3 Other local results (as reported; not re-run here)

- Scout: `node --test preview/test/*.test.mjs` 37/37; predeploy checker correctly failed on a dirty tree.
- Designer: `phase-d-ui.mjs` 22/22 (11/21 on pristine `79e8a04`); `rc-hardening` 17/17; `trust-browser` 12/12; `v2-acceptance` 31/31; i18n / fr-coverage / fr-render PASS.
- Admin: `ops-access` 108/108; `ops-integration` 12/12; browser 14/14. Mutation: removing the permission check made 20 tests fail; removing the session check made 2 fail; both restored.
- Inspector extras (HEAD, not in the 311): pass — `run` 18, `email` 12, `life` 21, `smartsub` 21, `billing-d1` 30, `billing-phase2` 48, `billing-phase5` 24; **FAIL** — `v2`, `v3` (stale); `gift` exits 0 with no assertions; `live.mjs` not run (contacts production).
- Payment-contacting suites were skipped by the implementing agents, as in Phase A, except Inspector’s extras which ran in a network namespace with loopback only.

Skipped or missing by design: no CI, no single `npm test`, no post-integration run on one tree (there is not yet one tree).

---

## 7. Preview readiness report

**The preview is not ready to deploy, and it is not ready to accept as a guarded preview.**

Risk R1 is still live: the current preview serves production PayPal client and plan identifiers and loads `www.paypal.com/sdk/js` twice (Inspector browser, 03:40 WAT). `/preview-build.json` is 404 (Scout, Inspector, and coordinator at 03:50 WAT). The response header is still the old box wrapper (`x-signedchange-preview: throwaway`), not the guard.

I am **not** asking for deploy approval in this report.

### 7.1 What a later deploy-approval request must contain

The directive requires all eight of these before the owner is asked to approve a preview deploy. They are not complete today.

| # | Required item | Current state |
|---|---|---|
| 1 | Exact branch | Would be `Gabii2178-patch-1`. Not in doubt |
| 2 | Exact commit SHA | **Not available.** Specialist work is uncommitted and unintegrated. `2a911e1` has the guard only, and still lacks the uncommitted Wrangler preview config |
| 3 | Exact Worker | `signedchange-v2-preview` only. Production `signedchange-unlock` must not be a target |
| 4 | Exact build command and its output | Not produced for an integrated SHA. Scout locally ran `node preview/build-preview.mjs` (87 files, 0 forbidden refs, marker `2a911e1…`) and `npx wrangler@4.169.1 deploy --config preview/wrangler.preview.jsonc --dry-run` |
| 5 | Preview configuration and binding verification | The repo-owned config exists only in Scout’s working tree. `GOOGLE_CLIENT_ID` as a secret (GAP-ENV-1) is not done. Predeploy check will fail on a dirty or unpushed tree, by design |
| 6 | Tests | No run exists on a single integrated tree. Live preview tests of the guard have not been possible |
| 7 | Confirmation that production and payments are untouched | Held in this programme (no production writes, no payment-logic edits, no live payment transactions). Must be re-confirmed for the exact deploy SHA |
| 8 | Rollback procedure | Not packaged for a specific SHA. In outline: keep the current deployment `bf7536b1` / version `e2bfb344` as the rollback target; do not delete it; if a new preview version is later authorised, roll traffic back to `e2bfb344` (or the then-current known-good preview version) without touching production |

### 7.2 Work that should exist on the SHA before anyone asks

- Scout’s preview Wrangler config, checker and runbook, committed and passing `--predeploy`.
- GAP-ENV-1 decided (store `GOOGLE_CLIENT_ID` as a secret first).
- The runtime guard actually deployed (`main = src/preview-entry.js`, `run_worker_first`, guarded assets). A deploy of `2a911e1` **without** that config can bypass the runtime layer.
- After any authorised deploy: live `GET /preview-build.json` 200, strict CSP, no production PayPal identifiers or SDK in served assets, same-origin API still intact, production Worker untouched.

Deploying specialist features (mail, ops, UI, agreement fixes) is a further, separate decision and needs the integration order in §5.2 and a full re-test first.

---

## 8. Owner decision list

Each item needs an explicit decision. Nothing below has been done.

1. **How should the specialist work land on the branch?** Recommended: do not let each bot push its clone. Authorise the coordinator to build one integration on `Gabii2178-patch-1` from `2a911e1`, in the order in §5.2, then come back with exact paths and a SHA. Unblocks a single testable tree.
2. **May the coordinator apply the mergeable same-file hunks** (`accounts.js`, `app.html`, `docs.js`, `m4-browser.mjs`) in that integration, and the Admin `index.js` + `preview-entry.js` `/ops` routing? Unblocks INTEGRATED status for mail, console and UI.
3. **May the combined `app.js` proposals be applied** (Gatekeeper Google-only wiring, Designer P-3 / P-4 pending text)? Leave Agreements P-E-1 (limiter + retry) until you decide item 16. Unblocks a consistent account UI.
4. **Preview deploy.** Not requested now. When asked, it must name branch, SHA, Worker `signedchange-v2-preview`, build output, config verification, tests, production-untouched confirmation, and rollback to `e2bfb344` (or a later known-good preview version). Unblocks closing R1 on the live preview.
5. **GAP-ENV-1: store the preview `GOOGLE_CLIENT_ID` as a Cloudflare secret before any config-driven deploy?** (The value would otherwise be dropped when dashboard vars are replaced.) Unblocks a safe use of Scout’s Wrangler config.
6. **Confirm in Resend that `signedchange.com` is Verified (SPF and DKIM).** Unblocks any real mail test.
7. **After a guarded preview deploy, may `MAIL_SEND_ENABLED=true` be set on the preview only**, then one test invitation (and, if C-5 is integrated, one verify/reset mail) to an inbox you control? Unblocks GAP-A5-4 evidence.
8. **Approve one real Google login test** on the guarded preview (and confirm the redirect URI). Unblocks GAP-MISS-LIVE for O-1.
9. **Rotate the Google client secret and Resend key that were pasted in chat (t294u)** before or as part of those live tests (GAP-A5-3). No values are recorded here.
10. **May the box `secret/` deploy folders be deleted** after you confirm they are no longer needed (GAP-R5)?
11. **Add `wrangler` to `worker/package.json`?** Scout asked; it is outside Scout’s file ownership.
12. **Create an `OPS_DB` D1 database and a Cloudflare Access application for `/ops*` on the preview host**, and say who the first `super_admin` should be (added out of band). It is unverified whether Access can be attached to the `workers.dev` host. Unblocks a real ops-console preview.
13. **F-11: should support be able to see agreement metadata** (never document content) in the console?
14. **F-12: what may the console read on the preview?** The D1 billing ledger is not on the running Worker; payments are in KV; preview payments are disabled. Unblocks a truthful ops data source.
15. **P-E-2: approve one preview write test for the PDF 503** (capture body, `cf-ray`, `wrangler tail`) and confirm the Workers plan (Free vs Paid). Unblocks GAP-A5-6 root-cause work.
16. **P-E-1: change document-list rate limiting** from per-IP to per-account, and retry once after a 429? This is a product behaviour change in `index.js` / `app.js`.
17. **P-E-3: policy for already-stored in-person records that have no fingerprints** (GAP-E-V1-3).
18. **P-E-4: align photo and document retention?** Photos today expire two years from upload, so a late-sent draft can lose photos first.
19. **P-2: change public pricing copy** to Free $0, Pro $5/month, Pro $49/year, and drop Lifetime wording — only when plans and checkout actually match. Unblocks PR-1 / GAP-PR-1.
20. **P-E-6 / BK-EXP-1: confirm that view links and account keys should expire or be revocable**, and P-E-7 storage choice for an immutable PDF archive.
21. **Confirm the intent of `POST /doc/accept`**, which has a Worker handler and tests but no frontend caller (GAP-ACCEPT-1).

---

## 9. Unsupported claims, inconsistencies and process notes

- **Stale committed ledger** (tip `7027982`; “nothing committed”). Inspector was right. This report is the current record.
- **“331” tests** — not in the repo; a prior chat summing error. The ledger set is 311.
- **Designer vs Gatekeeper on Apple/Microsoft UI** — both reported TESTED locally; they used different methods (CSS hide vs markup removal). Not a test-count dispute; it is an integration choice (decision 2–3).
- **D-6 root cause:** Agreements presents the rate-limit harness explanation as proven locally (the document was present; request 62 in a 60/min window). Inspector presents a bisect to `3e15619` and calls the rate-limit idea unproven. Those are compatible: the extra OAuth call can be what pushed the shared IP bucket over 60. The product defect is not “the signed document disappeared”. It is not closed on HEAD or on the preview.
- **i18n 435 vs 441 / “7 new keys”** — unverified off-by-one; see §6.2.
- **Inspector FR gaps** (search placeholder, page title) were observed on the **live preview and baseline**, before Designer’s local French work. They should not be read as a failure of the uncommitted Designer tree.
- **`v2-phase-instructions-t300u.md` never appeared.** Several agents recorded this. No status was invented from that missing file.
- **Scout “ENV-1/2/3 fixed” in the coordinator brief** is slightly ahead of the evidence: ENV-3 is fixed in the uncommitted config; ENV-1 is an owner decision and is not done; ENV-2 is a recommended runtime tightening, not applied.
- **No agent marked a requirement ACCEPTED.** Several correctly used TESTED for local work only. Gatekeeper’s use of INTEGRATED for in-tree accounts behaviour is about modules in that working copy, not about the authorised branch; this report does not treat those deltas as INTEGRATED into `Gabii2178-patch-1`.
- I did not re-query Cloudflare for deployment IDs. The IDs above are from Scout’s earlier GET plus a coordinator live HTTP check. Inspector also did not re-query Cloudflare.

---

*End of coordinator consolidated report. Sources: the seven agent reports and evidence directories listed in the task, `git` / `git ls-remote` on the clones, and one read-only GET of the live preview. No secret values were read or printed.*
