# V2 traceability register

Updated after the authentication completion pass on `Gabii2178-patch-1`. This is not a declaration that V2 is complete. Local tests are not live-provider verification.

The owner named “SignedChange Master Product and Technology Plan” and “SignedChange V2 Implementation Plan for Grokbot.” Those titles are not files in this repository. Requirements below come from the owner briefs and from the code.

| Requirement | Status | Evidence |
|---|---|---|
| Email/password registration | IMPLEMENTED, INTEGRATED, TESTED | `POST /account/register`. `node test/accounts.mjs` 26/26. Repeat registration returns the same public body. |
| Password hashing | IMPLEMENTED, TESTED | PBKDF2-SHA-256, 100000 iterations, `worker/src/accounts.js`. |
| Email verification token | IMPLEMENTED, INTEGRATED, TESTED | KV `ver:` stores only the hash. HTTP does not return the token. Expired and replayed tokens are rejected. |
| Email verification link | IMPLEMENTED, INTEGRATED, TESTED locally | Mail text uses the existing page `app.html#verify=`. The page fills the existing confirmation field and shows Account. Live delivery is not verified. |
| Login | IMPLEMENTED, INTEGRATED, TESTED | `POST /account/login`. Unknown and wrong passwords share one error. |
| Forgot password and reset link | IMPLEMENTED, INTEGRATED, TESTED locally | `app.html#reset=`. Reset is single-use, expires, and revokes sessions. An unknown address gets the same public response and no token. |
| Real email delivery | BLOCKED — CONFIGURATION REQUIRED | Resend and Brevo are the existing adapters in `worker/src/accounts.js`. Neither was called. `MAIL_TRANSPORT=fake` records mail only for test hosts and is ignored when `ENVIRONMENT` or `SC_ENV` is `preview`, `production`, or `prod`. |
| Sessions, expiry, renewal, logout, revocation | IMPLEMENTED, INTEGRATED, TESTED | Session token `v2s.*`. A session inside seven days of expiry is extended. Logout and revoke set `revoked`. |
| Device list | IMPLEMENTED, INTEGRATED, TESTED | `GET /account/sessions`. The list does not include the session secret. |
| Generic auth errors | IMPLEMENTED, TESTED | Same error for unknown and wrong password. Register and forgot responses do not echo the address. |
| Claim existing bearer account | IMPLEMENTED, INTEGRATED, TESTED | `accounts.mjs`: the old account id and document stay. A second verified email cannot take them. The old key stops after a successful claim. |
| Invited signing without an account | IMPLEMENTED, INTEGRATED, TESTED | `accounts.mjs`, `access.mjs` 14/14, and `phase4.mjs` 14/14. |
| Cross-account document access | IMPLEMENTED, TESTED | `access.mjs` and the OAuth linking tests. A different account receives 404 and the document stays put. |
| Google, Apple, Microsoft authorization-code sign-in | IMPLEMENTED, INTEGRATED, TESTED locally. Live provider login is BLOCKED — CONFIGURATION REQUIRED and NOT VERIFIED | `worker/src/oauth.js` exchanges a code, checks RS256 against JWKS, and checks issuer, audience, expiry, nonce, subject, and redirect. `node test/oauth.mjs` 48/48 used a local token server only. |
| OAuth fixture isolation | IMPLEMENTED, TESTED | Fixture mode requires `OAUTH_FIXTURE=test-only`, an `http://127.0.0.1` base, and a test host. `ENVIRONMENT=preview` and `ENVIRONMENT=production` do not activate it. |
| Provider linking | IMPLEMENTED, TESTED locally | One provider subject maps to one account. A conflict returns 409 and does not move documents or Pro data. An unverified email does not take a password account. A verified email from a checked token can attach to that verified account. An authenticated session can add a provider without taking another account's email. |
| Apple client-secret JWT | IMPLEMENTED, TESTED locally | ES256 client secret is signed from `APPLE_PRIVATE_KEY` when that key is present. The test used a generated key, not an Apple key. |
| Microsoft tenant issuer | IMPLEMENTED, TESTED | The issuer must be `https://login.microsoftonline.com/{tid}/v2.0` for the configured tenant policy. `common` is not accepted as an issuer. An arbitrary tenant string is not a provider. |
| Administrator dashboard | NOT IMPLEMENTED | `worker/src/ops/` is not imported by `worker/src/index.js`. |
| Proposed pricing on the live page | NOT IMPLEMENTED | Not changed in this pass. |
| PDF 503 on the preview | NOT IMPLEMENTED | Not changed in this pass. |
| Payment checkout | DEFERRED | PayPal, pricing, checkout, and Gemini code were not changed. |

## Leftover register

- Live Google, Apple, and Microsoft sign-in until the owner supplies credentials and registers the callback URLs.
- Live verification and reset mail until Resend or Brevo accepts a send from a verified sender domain.
- Administrator dashboard.
- Pricing page still shows the current checkout prices.
- Preview PDF 503 from the earlier report.
- Payment checkout remains deferred.

## Integration pass (owner brief t318u, 1 Dec 2026, ~04:45 WAT) — one integrated working tree, uncommitted, not deployed

Rows above are kept as the earlier self-reported record. The rows below supersede them **for the integrated tree only**.
Counts come from one run of `node scripts/test-all.mjs` on `/workspace/sc-integration` (42/43 suites, 1335 pass / 1 fail).
Authoritative statuses: `docs/V2_DELIVERY_LEDGER.md` §8 and `docs/V2_GAP_REGISTER.md` §6. Nothing is ACCEPTED.

| Requirement | Status (integrated tree) | Evidence |
|---|---|---|
| Email/password, verification, reset, sessions, claim, token supersession | INTEGRATED, TESTED locally | accounts 35/35; email-r6 21/21 (EN/FR mail) |
| Real email delivery | IMPLEMENTED + INTEGRATED (shared adapter, Resend only, gated by `MAIL_SEND_ENABLED`); NOT VERIFIED | email 12, email-phase-c 32, email-r6 21 (fake transport). Brevo transport removed from accounts.js deliberately (single adapter) |
| Google sign-in | INTEGRATED, TESTED (fixture); live NOT VERIFIED | oauth 48/48; Google-only customer UI |
| Apple / Microsoft | DEFERRED; buttons removed from markup | phase-d-ui |
| Administrator / operations console | IMPLEMENTED, INTEGRATED, TESTED locally; gate closed on deployments | ops-access 122, ops-integration 16, billing-ops 21/22 |
| Support agreement metadata (no content) | IMPLEMENTED, TESTED locally | ops-access AG1–AG8 |
| Preview billing shows "payments disabled" | IMPLEMENTED, TESTED locally | ops-access PD1–PD2, ops-integration V4b–V4e |
| Hybrid rate limit + Retry-After + bounded client retry | IMPLEMENTED, TESTED locally | rate-limit 13/13; m4 157/157 (normal and shared-IP) |
| Legacy fingerprint label | IMPLEMENTED, TESTED locally | phase-e 51/51 |
| Rendered side-by-side compare | IMPLEMENTED, TESTED locally | compare-render 14/14; v2-acceptance 33/33 |
| PDF archive | NOT STARTED (proposal) | V2_PDF_ARCHIVE_AND_RETENTION_PROPOSAL.md |
| Photo retention | IN PROGRESS (proposal) | same |
| Preview isolation / PayPal containment | IMPLEMENTED, TESTED locally; NOT DEPLOYED | preview suites 37 + 23 + env check; dry-run |
| PDF 503 on the preview | IN PROGRESS — not reproduced in 7 owner-PDF requests (approved preview write test) | integration report §7 |
| Consolidated test command + CI | IMPLEMENTED locally; CI not observed | `npm test`, workflow `local-suites` |
| Payment checkout / pricing copy | DEFERRED / unchanged | payment files diff empty; pricing.html nav href only |
