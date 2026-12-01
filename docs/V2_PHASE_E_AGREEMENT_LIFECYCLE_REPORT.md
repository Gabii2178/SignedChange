# SignedChange V2 — Phase E: agreement lifecycle and document management

Prepared 1 December 2026, 03:45 WAT (Africa/Lagos, UTC+1) by SC Agreements for the coordinator (Grok Bot). Branch `Gabii2178-patch-1`, base commit `79e8a04` (confirmed in a fresh clone at `/workspace/sc-agreements`). Working-tree changes only: **nothing committed, pushed or deployed.** No preview or production request was made, and no live preview document was created. All evidence is local (Miniflare + headless Chrome). No status here is ACCEPTED; only the owner can accept.

Logs: `/workspace/signedchange-reports/phase-e/test-logs/`. Standards followed: `agent-engineering-verification-standard.md` and the Phase E section of `eight-agent-directive-t307u.md`. `v2-phase-instructions-t300u.md` was **not present** on the box during this work, so it was not read.

## 0. What is built and what is not

| Built in this phase (local working tree, TESTED locally) | Not built |
|---|---|
| GAP-A5-5 root cause proven; browser test harness repaired (155/155, twice) | Rendered side-by-side compare (GAP-CMP-1); field-level compare exists and is tested |
| New defect GAP-E-RACE-1 found and fixed: concurrent signing could leave a genuine signed record permanently failing its integrity check | Immutable stored PDF archive (GAP-PDF-ARCH-1) |
| New defect GAP-E-V1-2 fixed: in-person records created without `v:3` had no fingerprints and failed verify/PDF | Bearer view-key / account-key expiry and revocation (GAP-BK-EXP-1) |
| GAP-A5-6: KV-delay hypothesis tested and **refuted for the pending-document path**; 503 attribution logging added | GAP-A5-6 root cause (needs one owner-approved preview reproduction) |
| New suite `worker/test/phase-e.mjs` (46 checks + 1 recorded known defect) | Policy for legacy records without fingerprints (GAP-E-V1-3, owner decision) |
| State diagram (section 2) | Photo/body TTL alignment (GAP-CF-PHOTO, proposal only) |

## 1. Requirement status

| ID | Status | Summary |
|---|---|---|
| GAP-A5-5 duplicate-signed-document browser failure | TESTED (local) | Root cause: test-harness rate-limit bucket exhaustion, not a product data defect. Fixed in the test; product limiter design is a shared-file proposal (P-E-1). |
| GAP-A5-6 owner PDF 503 | IN PROGRESS; BLOCKED on owner approval for preview write testing | KV-visibility theory refuted for a pending doc (yields 404 or a PDF, never 503). Remaining candidates: Durable Object call failure, or Workers CPU/memory limit (platform 503, error 1102). Logging added to tell them apart. |
| GAP-E-RACE-1 concurrent-sign repair corrupts record (new) | TESTED (local) | Fixed in `docs.js`. 9/40 rounds corrupt before the fix; 0/20 after (C3). |
| GAP-E-V1-2 non-v3 in-person record without fingerprints (new) | TESTED (local) | Fixed in `createDoc`. |
| GAP-E-V1-3 legacy stored records without fingerprints (new) | NOT STARTED (owner decision P-E-3) | Recorded as XFAIL F3. |
| E-AUDIT journey (create, revise, invite, sign, cancel, decline, verify) | TESTED (local) | Section 3; suite groups A–F. |
| E-TESTS lifecycle/access/concurrency/integrity tests | TESTED (local) | Section 6. |
| GAP-CMP-1 rendered side-by-side compare | NOT STARTED | Field compare exists (`compareDoc`, test B6e). |
| GAP-PDF-ARCH-1 immutable PDF archive | NOT STARTED | Needs owner confirmation and storage choice (P-E-7). |
| GAP-BK-EXP-1 bearer-key expiry/revocation | NOT STARTED | Section 5. |
| GAP-CF-PHOTO photo TTL | Reviewed; NOT STARTED | Finding in section 4.4 (P-E-4). |

Nothing in this table is IMPLEMENTED-on-branch, INTEGRATED in a commit, DEPLOYED or ACCEPTED.

## 2. State diagram (V2 statuses and lifecycle authority)

The repository has no single canonical list of "9 V2 statuses". This diagram uses the nine states the code actually produces: `draft`, `pending`, `pending (awaiting sender approval)`, `confirming`, `signed`, `declined`, `cancelled`, `expired` (derived from `signExp`), `deleted` (tombstone). Authority: the Durable Object `GiftLock` named `sign:{docId}`, record `life`, decides every transition inside `storage.transaction` (`runLifecycle`, `worker/src/docs.js`). KV `doc:{id}` is the body and is written afterwards; `kvGen` acknowledges it. Reads (`peek`/`read`) never trust KV over a terminal `life`.

```mermaid
stateDiagram-v2
    [*] --> draft: POST /doc/draft (KV only, no life yet)
    [*] --> pending: POST /doc/create mode=remote (link, 14 days)
    [*] --> signed: POST /doc/create mode=inperson
    draft --> draft: revise-draft (DO txn, baseHash check)
    draft --> pending: send-draft (DO txn, charges a document)
    pending --> awaiting_sender: counter by signer (DO txn, new link, old link dead)
    awaiting_sender --> pending: accept by owner with signature (ownerApprovedHash = hash)
    pending --> pending: counter by owner (new version, owner-approved)
    pending --> signed: sign (DO txn: life=signed, viewKey, finalHash, evidence)
    pending --> declined: decline with reason (DO txn)
    pending --> cancelled: owner cancel (DO txn, signHash removed)
    pending --> expired: now > signExp (derived; link returns 410)
    signed --> confirming: life terminal but KV body still behind (read-only view)
    confirming --> signed: peek/mutation heals KV from life / terminalDoc snapshot
    draft --> deleted: owner delete (tombstone)
    pending --> deleted: owner delete
    signed --> deleted: owner delete (record and photos erased)
    declined --> deleted: owner delete
    cancelled --> deleted: owner delete
    expired --> deleted: owner delete
    note right of signed
      Terminal: sign 410, decline 410, cancel 409.
      Integrity: contentHash, otherSigHash, finalHash, photo hashes
      recomputed on verify, status, PDF and list (mismatch 409).
    end note
```

Mermaid source also saved as `/workspace/signedchange-reports/phase-e/state-diagram.mmd`.

## 3. Journey audit (code paths, local evidence)

| Step | Code | Local result |
|---|---|---|
| Create remote / in-person | `createDoc` | B1 pending with 14-day link; F2 in-person fingerprints (after fix) |
| Draft save, revise, send | `saveDraft`, `sendDraft`, `runLifecycle` revise-draft/send-draft | A2, lifecycle-draft 31/31 |
| Invite | `inviteDoc` → `deliverInvitation` | Fake transport only; real delivery not wired (GAP-A5-3/DISC-1, SC Messenger). Not changed. |
| Revise (counter) and approve | `counterDoc`, `acceptDoc` | B6–B6e: v2 link issued, v1 link dead, v2 unsignable until sender approves, history create/counter/accept |
| Sign | `signDoc` → `runLifecycle` sign | B4, C1–C4, sign-race 20/20 |
| Cancel / decline | `cancelDoc`, `declineDoc` | B2–B3c, C2 sign-vs-cancel 8/8 one outcome |
| Verify / status / PDF | `authoritativeDoc`, `verifyDoc`, `docStatus`, `pdfResponse` | B4d, D1–D4, E1–E4 |
| Delete | `runLifecycle` delete → `eraseDoc` | B5 verify 404, list omits |

## 4. Findings

### 4.1 GAP-A5-5 — root cause (proven)

Symptom: `m4-browser` check "copying a signed document…" failed with `{"toast":"no-signed",…}` (Phase A 153/154 and 152/154). Reproduced at `79e8a04`: **152/154** (`m4-browser-baseline.log`; the second failure is the box Chrome extension artifact).

Evidence chain:
1. API level: the same in-person signed document lists correctly via `/account/me` (create 200 signed, list contains it, status 200 signed, PDF 200).
2. Browser diagnostic (temporary copy of the test, deleted afterwards): at the failing step the page showed `listError: "Too many requests, wait a minute."`, zero cards, while an immediate re-fetch of `/account/me` returned the signed document.
3. Instrumented proxy count (`a5-5-ratelimit-diag.log`): `worker/src/index.js:204` applies `rateLimited('d:' + ip, 60)` to every `/doc/*` and `/account/*` request, with `ip = CF-Connecting-IP || 'local'`. The test sets `CF-Connecting-IP` only while `sessionStorage['sc-test-ip']` is set; line 1017 removed it **before** the copy page loaded. That page load's `/account/oauth/providers` was request **61** and `/account/me` request **62** in the shared `local` window (limit 60, 56.7 s into the window) → 429 → `app.js` correctly shows the error and renders no cards.
4. Contributing change (likely, not bisected): `3e15619` (21 Nov) added a per-load `/account/oauth/providers` call, so each `app.html` load now spends three requests from the same bucket.

Conclusion: the signed record was never altered or lost; the product behaved correctly (error, not an empty list). The defect is test isolation. Fix (test-only): keep the step on its own IP bucket through the page load; add a regression that a 429 list is reported, never empty; make the artifact directory configurable (`SC_ARTIFACT_DIR`, falls back to `/tmp/m4-artifacts`); ignore `chrome-extension://` URLs in the external-host check. Result **155/155 twice** (`m4-browser-after-fix.log`, `-run2.log`).

Product note (P-E-1, shared file `index.js`/`app.js`, not changed): a real office behind one NAT IP gets 60 `/doc|/account` requests per minute in total; about 20 app page loads exhaust it. Proposal: key read-only list traffic by account rather than IP (or give `GET /account/me` its own bucket), and have `app.js` retry once after a 429.

### 4.2 GAP-A5-6 — owner PDF 503 (root cause not yet proven)

What is on record: one owner PDF requested right after send on the preview returned 503 on 30 Nov; the body was not captured; the remote script `/tmp/pr1b-remote.mjs` no longer exists on the box. Nothing was reproduced on the preview in this phase (not authorised).

Tested locally (`phase-e.mjs` group A):
- A1/A3: KV body not visible (with and without a `life` record) → **404, not 503**.
- A4: stale pre-send draft body visible after send → **200 PDF**, not 503.
- A5: Durable Object unreachable (`SC_TEST_FAULT=do-down`) → **503** with the app JSON body "Document coordination is unavailable".
- A7: signed while KV still shows the pending body → 200 from the lifecycle snapshot, KV healed.

Code reasoning: for a non-terminal document `runLifecycle` `peek` returns `proceed` (docs.js ~line 862); the `visibility` 503 code is only emitted for mutations (~line 863). So **KV visibility lag cannot produce a 503 on `/doc/pdf` for a just-sent (pending) document.** The KV-delay theory is refuted for that path.

Remaining candidates that do yield 503 on that path:
1. `docCoord` exception or `runLifecycle` outer catch (`code: 'coord'`): Durable Object reset after a fresh deploy, overload, or a KV `get` throwing inside the object. Body would be the app JSON.
2. Workers CPU or memory limit (Cloudflare error 1102, HTTP 503, HTML body). The PDF path runs pdf-lib font embedding, QR, image embedding and several SHA-256 checks. Local wall time 35–52 ms per PDF with 2 photos (indicative only, not CPU time on the edge). If the preview account is on Workers Free (10 ms CPU), a cold-isolate PDF could exceed it. **The account plan is unverified.**

Added: `console.warn('sc-doc-coord-503' | 'sc-lifecycle-503', action, error name/message)` in the two catch blocks (no document data). Next step (needs owner approval for preview writes and a preview deploy): one throwaway document, capture status, body, `cf-ray`, and `wrangler tail` output for the first owner PDF after send. JSON body + log line → candidate 1. HTML 1102 page / `exceededCpu` outcome → candidate 2.

### 4.3 GAP-E-RACE-1 — concurrent signing could corrupt a genuine signed record (new, fixed locally)

Trigger: several sign requests with the same valid link at the same time (double submit after editing the typed name, or two devices). In the KV-repair branch, `writeTerminal` rebuilt the signed body from **the repairing request's** name and device evidence, while `finalHash`, `signedAt` and `viewKey` came from the committed `life`. Also, any concurrent sign request got HTTP 200 with the winner's view key.

Evidence (before fix, `c1b-same-image-race.log`): 40 rounds, 6 simultaneous signs, same image, different names → **9 rounds with several 200s and the stored record failing verification (409 "failed its integrity check")**. Different images produced 503s and extra 200s (`c1-concurrent-sign-diag.log`). New check C3 fails on unfixed `79e8a04` (4/20 bad rounds, `phase-e-on-unfixed-79e8a04.log`).

Fix (`worker/src/docs.js`): the sign decision stores signer evidence (`ev`) in `life`; repair uses the stored `pendingSig`, `life.signerName` and `life.ev`; only a request whose image hash and name match `life` is told it signed (`sameSignature`); others get the existing 410 `used`. An identical double-submit still gets the same view key (C4). Documents decided before this change have no `ev` and keep the old evidence fallback, but the name always comes from `life`.

### 4.4 Fingerprints, evidence, access control, photos, old records

- Fingerprints: `contentHash` (fields, CO number, agreement text, photo hashes, creator signature hash), `otherSigHash`, `finalHash` (adds owner approval signature), and per-photo SHA-256 are recomputed on every verify, status, PDF and list read. Tampering with amount, signer image, signing time or photo bytes → 409 (E1–E4).
- Access: PDF only for owner or view key; other account, no auth, wrong key and signing token all 404 (D1). Public verify exposes no change text, price, contact or images (D2). History, compare, status, delete, cancel by others → 404/401 (D3–D5).
- Content-addressed photos: `att:{id}:h:{sha256}` per document (E4a). Old `att:{id}:{index}` keys still verify and render, are copied to the content key, and the index key is kept (F1/F1b).
- GAP-E-V1-2 (fixed): `createDoc` fingerprinted in-person records only when the client sent `v:3`; any other client produced a signed record that verify and PDF immediately reported as an integrity failure (F2 failed before the fix).
- GAP-E-V1-3 (owner decision, P-E-3): records already stored by `origin/main` (production code) for non-v3 in-person documents have no `otherSigHash`/`finalHash` and will show "failed its integrity check" under V2 (XFAIL F3). Whether any exist in production is **unverified** (production data was not read). Options: label them "legacy record — signature fingerprint not available" instead of 409, or leave as is. Not changed, because it relaxes an integrity rule.
- GAP-CF-PHOTO (P-E-4): every key uses a 2-year `expirationTtl`. `putPhotoBlob` skips the write when bytes are unchanged, so a photo keeps the TTL from draft upload while the body TTL restarts at send/sign. An old draft sent later can lose photos before its body, and the genuine record then fails integrity (409). Retention policy is an owner decision.
- Decline evidence (low): a concurrent decline in the repair window can record the other request's device evidence (reason, time and name come from `life`). Not hashed, so no integrity failure. Proposal P-E-5: store decline evidence in `life` like signing.

## 5. Completeness items

- GAP-CMP-1: `/doc/compare` returns field changes between stored versions (owner only, B6e, D4). There is no rendered two-column view. NOT STARTED.
- GAP-PDF-ARCH-1: the PDF is rendered on every read; integrity checks stop a tampered body but do not freeze bytes against renderer changes. An archive needs a storage binding (for example R2) in shared config. Owner to confirm scope (P-E-7). NOT STARTED.
- GAP-BK-EXP-1: the signing token expires after 14 days and dies on cancel or revision (B2b, B6b). The view key (`#v=`) never expires and cannot be revoked. Account bearer keys never expire; sign-out only clears the browser. Proposal P-E-6: `viewExp`/`viewRevoked` on the record plus an owner "revoke view link" action, and stored key revocation (SC Gatekeeper). NOT STARTED.

## 6. Files changed (working tree only, uncommitted)

| File | Owner | Change |
|---|---|---|
| `worker/src/docs.js` | SC Agreements | `sameSignature`; `writeTerminal` signed branch uses `life` evidence; sign decision stores `ev`; repair success gated; `createDoc` fingerprints all in-person records; 503 attribution logs in `docCoord` and `runLifecycle` (+26/−7). Patch copy: `/workspace/signedchange-reports/phase-e/docs-js-fix.patch` (before the logging lines). |
| `worker/test/phase-e.mjs` | new | 46 checks + 1 XFAIL |
| `site/test/m4-browser.mjs` | test for agreement pages (flag: shared suite) | A5-5 isolation fix, 429 regression, artifact dir, extension filter |
| `docs/V2_PHASE_E_AGREEMENT_LIFECYCLE_REPORT.md` | new | this report |

Not touched: `index.js`, `app.js`, payment code, Gemini, wrangler config, production.

## 7. Tests (commands and actual results)

Build: `cd worker && npm ci && npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js`

| Command (from `worker/` unless noted) | Before (79e8a04) | After |
|---|---|---|
| `node test/phase-e.mjs` | 44/46, 1 XFAIL (C3, F2 fail) | **46/46, 1 XFAIL** (final build) |
| `node ../site/test/m4-browser.mjs` (repo root: `node site/test/m4-browser.mjs`) | 152/154 | **155/155** twice* |
| `node site/test/v2-acceptance.mjs` (repo root) | Phase A 31/31 | **31/31*** |
| lifecycle / lifecycle-draft / sign-race / reliability / confirming | 23/23, 31/31, 20/20, 33/33, 6/6 (Phase A) | same, re-run on final build |
| access / phase4 / phase5 / trust / three-fixes / m5-audit / accounts / oauth | 14, 14, 12, 55, 16, 13, 26, 48 (all pass, Phase A) | same (on the fix build before the log lines) |

\*The browser suites ran on the build with both fixes and before the two `console.warn` lines were added. Payment-contacting suites (`life`, `smartsub`, `gift`, `run`, `email`, `v2`, `v3`, `live`, `billing-*`) were not run (payment boundary), as in Phase A.

## 8. Proposals needing coordinator or owner action

- P-E-1 (`index.js`, `app.js`, shared): limiter keyed per account for list reads, plus one retry after 429.
- P-E-2 (owner approval): one preview write test for GAP-A5-6 with body, `cf-ray` and `wrangler tail` capture; confirm the Workers plan (Free vs Paid).
- P-E-3 (owner): policy for legacy records without fingerprints.
- P-E-4 (owner): photo/body TTL alignment and the 2-year retention itself.
- P-E-5: decline evidence stored in `life`.
- P-E-6 (SC Gatekeeper + owner): view-key and account-key expiry and revocation.
- P-E-7 (owner + shared config): immutable PDF archive storage.

## 9. Limitations

- All evidence is local Miniflare. Local KV is strongly consistent, so lag was simulated by deleting or overwriting keys. Edge CPU limits cannot be reproduced locally.
- GAP-A5-6 is not root-caused. The original 503 body and script are gone.
- The `3e15619` contribution to GAP-A5-5 is inferred, not bisected.
- No preview deployment, no commit, no screenshots taken for this phase (the m4 suite's own screenshots were written to `/opt/cursor/artifacts` as before).
