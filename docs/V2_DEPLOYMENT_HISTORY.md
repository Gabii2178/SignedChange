# SignedChange V2 — Deployment history

Prepared 1 December 2026, 03:01 WAT (Africa/Lagos, UTC+1). Owner request t304u, Phase A documentation. Prepared by SC Scout.

**Purpose:** record the verified preview deployment history and distinguish code versions from configuration-only changes. Times are Africa/Lagos (WAT, UTC+1) unless a source timestamp is quoted and then converted.

**Source of truth for the current state:** `docs/V2_PHASE_A_ENVIRONMENT_AUDIT.md`, which read the Cloudflare preview API on 1 December 2026 (report prepared 02:30 WAT). Supporting identifiers for superseded versions 10–13 also appear, with matching prefixes, in `/workspace/signedchange-reports/v2-cloudflare-audit.md` (live-read earlier the same morning, 01:22–01:38 WAT). Full UUIDs below are taken from those two records. Prefixes that Phase A truncated are expanded only when the supporting audit recorded the rest. No identifier in this file was invented.

**Nothing here is a production deployment record**, except a single identification-only note that Phase A did not read production settings, secrets or data.

**No deployment was performed for this documentation task.**

---

## 1. Current verified preview state

| Field | Value | Evidence |
|---|---|---|
| Worker | `signedchange-v2-preview` | Phase A section 6 |
| Cloudflare account (identification) | `4bd3da3afba8cc4cea86b00700c325c2` | Phase A section 6 |
| Worker created | 10 November 2026, 10:36 WAT | Phase A section 6 |
| Hostname | `https://signedchange-v2-preview.signedchange.workers.dev` | Phase A. Response headers: `x-signedchange-preview: throwaway`, `x-robots-tag: noindex, nofollow`. workers.dev on, preview URLs off. No custom domain or Worker route on this preview. |
| Active deployment | `bf7536b1-fdf1-4a4e-97f8-5b23d2394063` (100%) | Phase A sections 1 and 6; Cloudflare API, read live 1 December 2026 |
| Active version | `e2bfb344-6e9e-4f17-949a-a7fc474b3f28` (number **14**) | Phase A |
| Created | 1 December 2026, 01:42:09 WAT | Phase A |
| Annotation | “preview b125955 auth completion (t296)” | Phase A |
| Author recorded by Cloudflare | termschange@gmail.com | Phase A |
| Code commit served | `b1259558da0494ab717f5a220ff18bb31198de3f` on `Gabii2178-patch-1`, plus the box-only wrapper `preview-entry.js` | Byte-identical `worker.js` (1,072,676 bytes, SHA-256 `015bf4f2dbe5b0fbc9f6d19f3318fea9242224942a00f8fd2771df033109627d`) to the local b125955 build; independent rebuild matched after stripping build-path comments (normalised SHA-256 `22c48c7f…0859c`, 0 differing lines). 58 of 58 live JS, HTML and CSS assets matched `public/` by SHA-256. Distinctive route `GET /account/oauth/providers` is present and returns `{"google":"ready","apple":"configuration-pending","microsoft":"configuration-pending"}`. |
| Script etag | `a7643c0824f1513bde1b861d3e96ae0a57942f5b56785dbd331c89cfa451ee5a` | Phase A; matches the t296 record |
| Compatibility date | 2024-09-23 | Phase A |
| Assets | `run_worker_first`; Durable Object migration tag v1 | Phase A |
| Isolation (storage) | Preview KV `PAYMENTS` `a96987e4a2a74374bcd656275c16514b`; preview DO `GIFT_LOCK` `b326cdc93f244d0684761dcc2e05c909`. These are not the production IDs. | Phase A section 2, verified live |
| Isolation (mechanism) | API origin rewrite, noindex, analytics stub and CSP (`frame-src 'none'`, `form-action 'self'`) come from **box-only** files, not from the repository. | Phase A section 2 and risk R2. See `docs/V2_GAP_REGISTER.md` GAP-A5-2. |

Git commit `b1259558` itself was authored 30 November 2026, 23:00:21 UTC, which is **1 December 2026, 00:00:21 WAT**. It was deployed to the preview 1 hour 41 minutes later (01:42:09 WAT).

---

## 2. Verified preview versions (code vs configuration)

Only entries with verified evidence are listed as facts. Version numbers are Cloudflare Worker version numbers, not Git commits.

| Ver. | Kind | Version ID | Deployment ID | When (WAT) | Code | Configuration change | Evidence / notes |
|---|---|---|---|---|---|---|---|
| 10 | **Code deploy** | `61d0f27f-c502-4951-b089-c5ba114b0e2a` | `4c2b3874-775c-4768-aa8f-8ca098daa717` | 21 November 2026, 04:42:57 | Git `ede2b68447ed6bae77aca74c54f0f0fb803f5544` (Milestone A: email/password accounts, sessions, bearer-key claim). Script etag `16c745ae9ce981d279604797f5bc1c9cdc23b47d1065bed558b12a9870cc6719`. | No `ENVIRONMENT`, no Google, no Resend (as recorded by Phase A). | Phase A section 1. Full UUIDs and full etag: Cloudflare audit of 1 December, 01:22 WAT, which still saw this version as current before the morning config changes. Commit authored 21 November 2026, 04:40:59 WAT. |
| 11 | **Configuration change**, with an unverified script difference | `93e80f1e-c90c-4df4-a724-cd8128ddb7a0` | `5ffe9400-8346-489a-9648-f92a354bb703` | 1 December 2026, 01:37:48 | Recorded as an `ede2b68` re-upload, “config only”. Script etag changed to the prefix `8caafaa4…` (remainder not recorded in Phase A). | Added ordinary variables `ENVIRONMENT` and the Google client id binding. Message recorded in the earlier audit: “preview ede2b68 Milestone A (t283u); config only: ENVIRONMENT, GOOGLE_CLIENT_ID (t294u/t296u)”. | Phase A: because the etag differs from version 10, the audit **cannot prove** the script was byte-identical to the 21 November bundle. This file therefore does **not** claim a byte-identical code match. The intended kind is configuration. Superseded the same morning. |
| 12 | **Configuration only** (secret-triggered) | `15d31c7d-efb7-4dd0-b9db-e522ff003f85` | `907e16bf` (prefix recorded by Phase A; full deployment UUID was not recorded in the Phase A table) | 1 December 2026, 01:37:59 | Same script etag prefix as version 11 (`8caafaa4…`). | Added the Google client secret binding (value not recorded). | Phase A section 1. This version was **missing from earlier deployment reports** that named only 93e80f1e and f11f4308. Full version UUID: Cloudflare audit. The existing token-signing secret was not overwritten (Cloudflare audit). |
| 13 | **Configuration only** (secret-triggered) | `f11f4308-913f-444c-aeb2-334124411069` | `dded936a-f5cb-4774-bbdf-214d2e54b581` | 1 December 2026, 01:38:00 | Same script etag prefix as versions 11–12 (`8caafaa4…`). | Added the Resend key binding (value not recorded). | Phase A section 1; full IDs from the Cloudflare audit, which still saw this as the 100% deployment at 01:38 WAT, before version 14. |
| **14** | **Code deploy** (current) | `e2bfb344-6e9e-4f17-949a-a7fc474b3f28` | `bf7536b1-fdf1-4a4e-97f8-5b23d2394063` | **1 December 2026, 01:42:09** | Git `b1259558da0494ab717f5a220ff18bb31198de3f` (OAuth code exchange and email-link checks) plus box-only `preview-entry.js`. Etag `a7643c0824f1513bde1b861d3e96ae0a57942f5b56785dbd331c89cfa451ee5a`. | Previous preview variables and secrets were kept. | Phase A sections 1 and 6, live-verified after this deploy. This is the current product. |

**How to read “configuration-only”:** versions 11–13 were created to add environment, a Google client id, and two secrets. They are not the current code. Version 11 must not be described as a proven byte-identical re-upload of version 10, because the script etag changed and Phase A left that unproven.

**Reconciliation of earlier reports.** The 21 November / 30 November records that said the preview served `ede2b68` / deployment `4c2b3874…` / version `61d0f27f…` were **correct when written**. They are now out of date. A 1 December record made at 01:22 WAT still saw version 10, which was also correct at that minute. Config versions 11–13 were created at 01:37–01:38 WAT. Version 14 (`b1259558`) replaced them at 01:42:09 WAT. The Phase A report prepared at 02:30 WAT is the current verified record. Version 12 (`15d31c7d`) was omitted from some earlier same-morning notes; it is a secret-triggered configuration version, now superseded.

---

## 3. Git commits that are not preview deployments

These are repository facts from the clone at `Gabii2178-patch-1`. They are listed so a later reader does not confuse “on the branch” with “served by the preview”.

| Git commit | Authored (WAT) | What it is | On the preview? |
|---|---|---|---|
| `ede2b68447ed6bae77aca74c54f0f0fb803f5544` | 21 November 2026, 04:40:59 | Milestone A source | Was, as version 10 (and intended as versions 11–13). Superseded at 01:42 WAT on 1 December 2026. |
| `3e15619aa999210ed03a07ab4f13b9e31efd15fa` | 21 November 2026, 04:46:19 | Intermediate OAuth fixture work | **Not recorded as a preview deployment** in Phase A. Do not infer that it was deployed. |
| `b1259558da0494ab717f5a220ff18bb31198de3f` | 1 December 2026, 00:00:21 | Auth completion (code exchange, email links) | **Yes.** Current version 14, deployed 01:42:09 WAT. |
| `7027982c1196131f8dd21089264f326abe31e507` | 1 December 2026, 02:55:23 | Docs only: added `docs/V2_PHASE_A_ENVIRONMENT_AUDIT.md` (176 lines). No application code. | **No.** This is the current branch tip of the clone used for this documentation pass. It has not been deployed. |

Phase A, writing before `7027982`, recorded the branch head as `b1259558`, `main` as `3ba3e8602eef1107d3d17c3e1afa4b47a5b77b89` (unchanged), and the branch as 17 commits ahead of `main`, with a clean working tree. This clone’s tip is one docs commit later. This documentation pass has **not** re-queried `origin/main` or Cloudflare. Production and `main` are not claimed to have been re-verified after Phase A.

---

## 4. Preview configuration recorded by Phase A (names and non-secret values only)

Recorded so later work can see what version 14 was running with. **Secret values are not included.**

Ordinary variables recorded: `CURRENCY=USD`, `ENVIRONMENT=preview`, Google client id binding (set, 70 characters; value not shown), `PAYPAL_API` and `PAYPAL_VERIFY_URL` = `http://127.0.0.1:9/` (dead stubs), `PRICE=49.00`, `RECEIVER_EMAIL=preview@invalid.example`, `SITE_ORIGIN=https://signedchange-v2-preview.signedchange.workers.dev`, `SUB_PLAN_ID=PREVIEW-NOT-A-PLAN`, `SUB_PRICE=9.00`.

Secret **names** set (values not recorded): the Google client secret, the Resend key, and the existing token-signing secret. Phase A listed those three preview secret bindings as present.

Not set: the from-address binding (code falls back to `support@signedchange.com`), allowed-OAuth-origins override, OAuth fixture bindings, fake-mail transport, identity mock, Brevo key, Apple keys, Microsoft keys.

Frontend exception, not taken from these Worker stubs: `site/app.js` still hardcodes the production PayPal client ID and live subscription plan ID. Worker stubs and route 404s do not stop the browser from loading production PayPal. See GAP-A5-1.

---

## 5. Production identification only (not a verified production history)

Phase A recorded the following from the account-wide script list and explicitly did **not** read production settings, secrets, KV or Durable Objects.

| Field | Value | Limit |
|---|---|---|
| Production Worker | `signedchange-unlock` | Identification only |
| Production website | `https://signedchange.com` | No signedchange.com API was called |
| Production etag (prefix) | `d325e50f…8d220d03` | Full etag not copied further here than Phase A’s truncated form |
| Last modified | 4 November 2026, 05:30 WAT | Phase A: unchanged from earlier records. Not a claim that production was re-inspected in depth. |
| Production KV `PAYMENTS` | `5c355c98162342beba5b66c3f7c6b438` (“signedchange-unlock”) | Identification, to show it is not the preview KV |
| Production DO `GIFT_LOCK` | `4b85e9b1b0f84b54bc39cfad5f1e5e51` (signedchange-unlock_GiftLock) | Identification only |
| signedchange.com zone Worker routes | none (as recorded by Phase A) | Identification only |

Do not treat this section as evidence that production is healthy, unchanged in every binding, or ready for a V2 release.

---

## 6. What is unverified or not listed

- **Preview versions 1–9** exist in the sense that the current version is number 14, but Phase A did not itemise them. They are not listed here as verified entries.
- **Version 11 script identity** versus the 21 November `ede2b68` bundle is unverified (different etag).
- **Deployment UUID of version 12** is only a prefix in Phase A (`907e16bf`). This file does not invent the rest.
- **Script etag of versions 11–13** is only a prefix in Phase A (`8caafaa4…`). This file does not invent the rest.
- **Git commit `3e15619` and other branch commits between `ede2b68` and `b1259558`** are not recorded as preview deployments.
- **Commit `7027982`** is not deployed.
- **Any deployment after 1 December 2026, 02:30 WAT** was not seen by Phase A and is not claimed here. This documentation pass did not re-query Cloudflare.
- **Production history** beyond the identification table above is unverified in this file.
- **Resend domain verification, Google Cloud redirect registration, and real provider login** were not verified (see the gap register).
- **Box-only isolation files** are part of what is currently served, but they are not Git commits and must not be described as repository-owned deployments.

---

## 7. Standing boundaries that still apply

Work remains limited to `Gabii2178-patch-1` and `signedchange-v2-preview`. No merge to `main`, no production deploy, and no production resource change is authorised by this document. A future preview deploy still needs the owner’s explicit approval, naming the branch, commit, and target Worker, and must be followed by a check of the actual deployed version and the live preview site.

