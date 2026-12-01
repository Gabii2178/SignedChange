# SignedChange V2 — Immutable PDF archive and photo retention (PROPOSAL)

Status: **NOT STARTED (implementation)** — proposal only, prepared at integration on 1 Dec 2026 (Africa/Lagos, UTC+1).
Covers R11 (photo and document retention) and the PDF-archive half of R12. Nothing here has been created, deployed or migrated.
No Cloudflare resource was created. No retention period was changed. No photo, PDF or evidence was deleted.

## 1. Facts from the current code (integrated tree)

| Item | Where | Behaviour today |
|---|---|---|
| Document body `doc:<id>` | `worker/src/docs.js` (`DOC_TTL = 2 * 365 * 86400`) | KV TTL of 2 years, **reset on every write** (create, send, revision, sign, decline). |
| Version snapshots `ver:<id>:<n>` | `docs.js` | 2-year TTL from the time that version is written. |
| Photo blobs `att:<id>:h:<sha256>` | `docs.js` `putPhotoBlob` | 2-year TTL from **upload**. Re-written only when the bytes differ, so the TTL is **not** refreshed when the agreement is later signed. |
| Legacy photo keys `att:<id>:<index>` | `docs.js` read fallback | Whatever TTL they were written with (V1). Read-only fallback. |
| PDF | `docs.js` `pdfResponse` / `renderPdf` | **Not stored.** Rendered on every request from the KV body + photos + signatures. |

### Retention defect (R11)
A draft or sent agreement whose photos were uploaded on day 0 and that is signed on day 180 gets a fresh 2-year TTL on the
document body at signing, but its photos still expire on day 730. Between day 730 and day 910 the signed agreement exists
while its photos do not: the PDF would then render without them and the photo fingerprints in the record could not be re-checked.
The same applies to revisions that keep earlier photos. (Analysis from code; not observed in production.)

## 2. Retention proposal (non-destructive)

Rule: **a photo attached to an active or signed agreement must not expire before the agreement record does.**

1. On every write that sets a fresh `DOC_TTL` on `doc:<id>` (send, revision, accept, sign, decline, cancel), re-put each referenced
   `att:<id>:h:<hash>` with the same bytes and the same `DOC_TTL` (only extends; never shortens; never deletes).
   Cost: one KV read + one KV write per photo (max 3) per lifecycle write.
2. Never shorten any TTL. Never delete a photo that any version (`ver:<id>:*`) of the agreement references.
3. Existing records: a one-off, read-then-rewrite job that only **extends** photo TTLs to match their document. It must run in
   preview first, log counts only (no content), and need separate owner approval for production. No migration is proposed for
   legacy `att:<id>:<index>` keys beyond the same TTL extension.
4. Tests to add with the implementation: photo outlives a late signature; revision keeping earlier photos; no TTL is ever shortened
   (Miniflare cannot fast-forward KV TTL, so assert the `expirationTtl` passed to `put` through a KV wrapper).

Not implemented in this pass because R11 requires the policy and its effect on existing records to be documented first (this file)
and owner approval for any job that touches production records.

## 3. Immutable PDF archive (R12) — architecture options

Goal: keep the exact PDF bytes produced at signing (or decline), so that later code or font changes cannot alter the evidence.

| Option | Resources | Immutability | Rough cost (Cloudflare list prices, checked 1 Dec 2026) | Notes |
|---|---|---|---|---|
| A. R2 bucket `signedchange-v2-preview-pdf-archive` (preview) / `signedchange-pdf-archive` (production), object key `pdf/<docId>/<finalHash>.pdf`, R2 **bucket lock** retention rule | R2 bucket + Worker binding `PDF_ARCHIVE` | Bucket lock rule prevents delete/overwrite for the retention period | R2: 10 GB-month storage, 1 M Class A, 10 M Class B free per month; then about $0.015/GB-month. PDF size depends on photos (8.4 KB measured with two 64×64 test photos on the preview; real photos can bring a PDF to ~0.1–1 MB). 100,000 PDFs at 100 KB ≈ 10 GB ≈ the free tier; at 1 MB ≈ 100 GB ≈ $1.35/month storage. Writes $4.50/million after 1 M/month free | Recommended. Needs owner approval to enable R2 on the account (R2 subscription has no base charge but needs a payment method). |
| B. KV key `pdf:<id>:<finalHash>` in `PAYMENTS` | none new | Not immutable (any code can overwrite); 25 MiB value limit | KV storage/writes on the current plan | Simple but does not meet "immutable". |
| C. D1 table of PDF hashes only + re-render | D1 | Hash is immutable, bytes are not stored | Small | Proves tampering but cannot reproduce the original bytes. |

Recommended design (Option A), not built:

- At the moment a document becomes terminal (signed/declined), render once, compute SHA-256, write to R2 with `If-None-Match: *`
  semantics (never overwrite), store `{pdfKey, pdfSha256, archivedAt}` on the doc record.

- `/doc/pdf` serves the archived bytes when present; falls back to render for older records (and labels legacy ones as today).
- `/doc/verify` reports `pdfSha256`.
- Retention: bucket lock for at least the document retention (2 years today); never shorter than `DOC_TTL`.
- Existing PDFs are not stored today, so there is nothing to migrate or delete; existing records keep rendering on demand.

Owner decisions: (1) approve Option A or another; (2) approve enabling R2 and the exact bucket names; (3) retention length.

## 4. Acceptance impact

- R11: IN PROGRESS (policy documented here; code change not made; defect described in section 1 remains).
- R12 archive: NOT STARTED (architecture only). R12 side-by-side comparison: IMPLEMENTED + TESTED locally (see integration report).
