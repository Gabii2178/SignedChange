# V2 traceability register

Updated for milestone A of owner brief t283u. This is not a declaration that V2 is complete.

The owner named “SignedChange Master Product and Technology Plan” and “SignedChange V2 Implementation Plan for Grokbot.” Those titles are not files in this repository. The folder `SignedChange 2.0` contains one file and was not treated as those plans. Requirements below come from brief t283u and from the code.

| Requirement | Status | Evidence |
|---|---|---|
| Email/password registration | IMPLEMENTED, INTEGRATED, TESTED | `POST /account/register`, `worker/test/accounts.mjs` |
| Password hashing | IMPLEMENTED, TESTED | PBKDF2-SHA-256, 100000 iterations, `worker/src/accounts.js` |
| Email verification, hashed single-use token | IMPLEMENTED, INTEGRATED, TESTED | KV `ver:` stores the hash. HTTP does not return the token. |
| Login | IMPLEMENTED, INTEGRATED, TESTED | `POST /account/login` |
| Forgot password and reset | IMPLEMENTED, INTEGRATED, TESTED | Reset revokes sessions. |
| Real email delivery | NOT IMPLEMENTED on the preview, BLOCKED on provider secrets | No provider is configured. Responses say nothing was sent. `RESEND_API_KEY` or `BREVO_API_KEY`, plus `MAIL_FROM=support@signedchange.com`, would enable delivery. |
| Sessions, expiry, renewal, logout, revocation | IMPLEMENTED, INTEGRATED, TESTED | Session token `v2s.*`. Logout and revoke set `revoked`. |
| Device list | IMPLEMENTED, INTEGRATED, TESTED | `GET /account/sessions` |
| Generic auth errors | IMPLEMENTED, TESTED | Same error for unknown and wrong password. Repeat registration matches the first response. |
| Claim existing bearer account | IMPLEMENTED, INTEGRATED, TESTED | Old account id and document stay. Wrong key and a second verified email do not take the documents. The old key stops after a successful claim. |
| Invited signing without an account | IMPLEMENTED, INTEGRATED, TESTED | `accounts.mjs` and `access.mjs` |
| Google, Apple, Microsoft sign-in | IMPLEMENTED, TESTED, PARTIALLY IMPLEMENTED | Callback checks run against a local fixture in `worker/test/oauth.mjs`. Without client credentials the preview shows configuration pending and does not call the provider. Real provider login is NOT IMPLEMENTED until the owner supplies credentials. |
| Administrator dashboard | NOT IMPLEMENTED | `worker/src/ops/` is not imported by `worker/src/index.js`. Not read in this milestone. |
| Proposed pricing on the live page | NOT IMPLEMENTED | `site/pricing.html` still shows $9 and $49 lifetime. |
| PDF 503 on the preview | NOT IMPLEMENTED | The t277u failure is not fixed in this milestone. |
| Payment checkout | DEFERRED | Not inspected or changed. |
