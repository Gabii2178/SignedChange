# SignedChange V2 — preview credentials and deploy (t329u)

Fri 4 Dec 2026, Africa/Lagos (WAT, UTC+1). Target: Worker `signedchange-v2-preview` only (account `4bd3da3a…c325c2`, "Termschange@gmail.com's Account").
**Deployed commit `61c464b7175b589426524a7b3461bd52f89e5b28` (branch `Gabii2178-patch-1` tip). Current live version `f210b77c-207a-4fc8-aa24-7b4d2efc8bd9`.**

## Completed
- All three env vars were set (lengths: Google secret 35, Resend key 36, Cloudflare token 53). `wrangler whoami` matched the account that hosts the preview.
- The new Resend key is valid. Read-only `GET /domains` returned **401 `restricted_api_key`** ("restricted to only send emails"), which means a valid sending-only key. No email was sent.
- Isolation confirmed by a read-only comparison with production `signedchange-unlock`:

  | Binding | Preview | Production |
  |---|---|---|
  | KV `PAYMENTS` | `a96987e4…` | `5c355c98…` |
  | DO `GIFT_LOCK` | `b326cdc9…` (`signedchange-v2-preview_GiftLock`) | `4b85e9b1…` |

  The PayPal vars point to `http://127.0.0.1:9/`, `RECEIVER_EMAIL` is `preview@invalid.example`, `ENVIRONMENT` is `preview`, `SUB_PLAN_ID` is `PREVIEW-NOT-A-PLAN`.
- Predeploy on a clean checkout of 61c464b (Node 24.22.1) passed every step:
  - static check: exit 0
  - `node --test preview/test`: exit 0
  - build: **87 files, 0 forbidden references, contentSha256 `6dc9afa7aea08b0d0c829975f2c5d78e809c812be7338bebc5768840f4a9b992`, `sourceDirty:false`, `paymentsDisabled:true`**
  - `--predeploy`: exit 0
  - dry run: exit 0, preview bindings only
- Deployed with `npx wrangler deploy --config preview/wrangler.preview.jsonc --message "preview 61c464b phase-g t329u"`: exit 0, version `0daa373c-c12f-4801-82b8-3d9884e0e632` (deployment `377213a9…`, 03:55:42 WAT). The config has no `GOOGLE_CLIENT_ID` var, so the deploy removed the old plain-text var.
- Then `wrangler secret put … --name signedchange-v2-preview`, with each value sent on stdin. All exited 0. Each put creates a new version:
  - `GOOGLE_CLIENT_ID` (as a secret) → version `fb24f4a3…`
  - `GOOGLE_CLIENT_SECRET` (new) → version `187f9c6c…`
  - `RESEND_API_KEY` (new) → version **`f210b77c-207a-4fc8-aa24-7b4d2efc8bd9`** (deployment `332da308…`, 03:55:55 WAT, now live)
- `TOKEN_SECRET` unchanged.
- Settings after the changes:
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY` and `TOKEN_SECRET` are all `secret_text`.
  - There is no plain-text `GOOGLE_CLIENT_ID`.
  - **`MAIL_SEND_ENABLED` is absent, so real email is disabled** (the adapter needs `MAIL_SEND_ENABLED="true"`).
- Live checks:
  - `/`, `/index.html`, `/app.html`, `/sign.html`, `/verify.html` and `/pricing.html` load; the auth UI lives in `/app.html`. All returned 200.
  - **`/preview-build.json` reports `sourceCommit 61c464b…`, the same content hash, and `paymentsDisabled:true`.**
  - No PayPal SDK, script or request: 0 matches for `paypal.com|paypalobjects|sdk/js|client-id` on every page checked. The word "PayPal" appears only in marketing copy. There are 0 references to `signedchange-unlock`.
  - `preview/verify-live-preview.mjs --expect 61c464b…`: **10 pass, 0 fail** (includes `/ipn` → 404).
  - `preview-network` test on the clean checkout: **6/6**.
- Google OAuth start (no login completed): `GET /account/oauth/google/start` returned **302 to `accounts.google.com/o/oauth2/v2/auth`**, with:
  - `client_id` = `3158448253-h…cp0h` (matches the expected value)
  - `redirect_uri` = `https://signedchange-v2-preview.signedchange.workers.dev/account/oauth/google/callback`
  - `response_type=code`, `scope=openid email`
- PDF check, run with `wrangler tail` (json) capturing the requests:
  - Test agreement on preview data (anonymous account, no email, 2 photos).
  - **7/7 `/doc/pdf` requests returned 200** (152–796 ms), plus create 200 and status 200.
  - The tail captured 6 of the 7 PDF requests: 46 events, all outcome `ok`, **0 exceptions, 0 log lines**, all on version `f210b77c…`.
- Production untouched: `signedchange-unlock`'s latest deployment is still `7ac8b6a9…` (4 Nov 2026).
- Nothing else touched: no DNS, routes, `main`, commits or pushes. No payment, Gemini, D1, Access or R2 changes. Old keys were not revoked.

## Not done / blocked
- **PDF 503 not reproduced.** No root-cause log lines exist because no 503 occurred. The gap stays **OPEN**: the earlier 503s are not explained, only absent in this run.
- The signedchange.com domain status could not be read: the Resend key is sending-only.
- No real Google login and no real email, by design.
- The old Resend key and old Google secret were not revoked; the owner handles that.
- No rollback was needed. The rollback target is still `e2bfb344-6e9e-4f17-949a-a7fc474b3f28`: `npx wrangler rollback e2bfb344-6e9e-4f17-949a-a7fc474b3f28 --name signedchange-v2-preview` (rolling back would restore the old unguarded build).

## Evidence files (`/workspace/signedchange-reports/phase-g/deploy/`)
`whoami.txt`, `bindings-before.txt`, `bindings-after.txt`, `predeploy-61c464b.txt`, `deploy-61c464b.txt`, `secrets-put.txt`, `live-checks.txt`, `verify-live-61c464b.json`, `verify-live-console.txt`, `preview-network-test.txt`, `pdf503-live-test.mjs`, `pdf503-live-log.json`, `pdf503-live-console.txt`, `tail-summary.txt`, `secret-scan.txt`.
