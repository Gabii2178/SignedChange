# SignedChange V2 authentication completion

## WHAT WAS ACTUALLY BUILT

- Authorization-code sign-in for Google, Apple, and Microsoft on the existing routes `/account/oauth/{google|apple|microsoft}/start` and `/account/oauth/{google|apple|microsoft}/callback`.
- Code exchange at the provider token endpoint, PKCE, and client authentication. Apple's client secret is an ES256 JWT signed with the configured private key.
- ID token checks after the signature: RS256 only, `kid` looked up in JWKS with one refetch, issuer, audience, expiry, not-before, nonce, and subject. Microsoft accepts only the issuer for the token's tenant and the configured tenant policy.
- Callback `state` is single-use, expires after 10 minutes, and is bound to the provider, origin, and redirect URI.
- Provider access tokens and ID tokens are not returned to the browser. A browser callback stores only the existing `sc_session` value and opens `/app.html#account`.
- Account linking that keeps the existing account id. A provider subject cannot be attached to a second account. Conflicts do not move documents. An unverified email does not take a password account.
- Email verification and password-reset links on the existing page `app.html#verify=` and `app.html#reset=`. Tokens stay single-use, expiring, and stored as hashes. Reset revokes sessions.
- Fixture OAuth and fake mail cannot run when `ENVIRONMENT` or `SC_ENV` is `preview`, `production`, or `prod`, and fixture OAuth cannot run on a public host.
- Tests and this report.

## WHAT WAS NOT DONE / BLOCKED

- Live Google, Apple, and Microsoft sign-in. BLOCKED — CONFIGURATION REQUIRED. The local tests used a token server on `127.0.0.1`. No live provider account was contacted for a successful login.
- Live verification and reset email. BLOCKED — CONFIGURATION REQUIRED. Resend and Brevo were not called. Fake mail was used only by the local tests.
- No deployment, no pull request, no merge to `main`, and no change on `main`.
- No pricing, payment, checkout, PayPal, or Gemini changes.
- Administrator dashboard, the pricing-page proposal, and the preview PDF 503 were left as they were.

## Phase 1 audit

Starting point: branch `Gabii2178-patch-1`, commit `3e15619aa999210ed03a07ab4f13b9e31efd15fa` (`Add Google, Apple, and Microsoft sign-in with fixture checks`). That commit matched `origin/Gabii2178-patch-1`.

Preserved behavior:

- `POST /account/register`, `/account/login`, `/account/verify`, `/account/forgot`, and `/account/reset`.
- PBKDF2 passwords, hashed single-use tokens, `v2s` sessions, logout, revocation, and session renewal inside seven days of expiry.
- Bearer-key claim, which keeps the old account id and its documents, and invited signing without an account.
- Public responses that do not return raw verification or reset tokens.
- OAuth routes already under `/account/oauth/...`. The account page already had Google, Apple, and Microsoft buttons and a confirmation field.

Missing at that commit:

- The callback accepted a fixture ID token from the browser and did not exchange an authorization code.
- No JWKS lookup, no Apple client-secret JWT, and no Microsoft tenant-issuer check on a real token.
- With credentials present, start could redirect, but the callback still stopped and did not call the provider.
- Verification and reset mail contained a code, not a link to `app.html`.
- Fixture mode was an environment flag with no preview or production block.

Security notes from the audit:

- A browser-supplied ID token must not be trusted.
- Repeating registration and an unknown reset address must not be distinguishable, and must not claim that mail was sent.
- Fake mail stored the raw token. That had to stay on test execution only.
- Verified-email linking already required `email_verified` and an already verified local account. Unverified email did not take the password account. That behavior stays.

Files changed from that audit: `worker/src/oauth.js`, `worker/src/oauth-claims.mjs`, `worker/src/accounts.js`, `worker/src/index.js`, `worker/test/oauth.mjs`, `worker/test/accounts.mjs`, `worker/wrangler.toml.example`, `site/app.js`, `site/wizard.js`, `site/i18n/fr.js`, `docs/v2-traceability-register.md`, and this report.

Routes and contracts that were not invented:

- API: `/account/oauth/providers`, `/account/oauth/{provider}/start`, `/account/oauth/{provider}/callback`, `/account/verify`, `/account/reset`.
- Pages: `app.html#account`, `app.html#verify=`, and `app.html#reset=`. `#account` was already the account view. The verify and reset hashes use the existing confirmation field on that view.
- Callback URL built by the code: `{allowed origin}/account/oauth/{provider}/callback`.

## SHAs

- Starting HEAD: `3e15619aa999210ed03a07ab4f13b9e31efd15fa`
- Final HEAD: the tip of `Gabii2178-patch-1` after this commit. Confirm it with `git ls-remote origin refs/heads/Gabii2178-patch-1`. The push output is the source of truth for that SHA.

## Tests

The worker bundle is local and gitignored. It was built with:

```text
npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js
```

| Command | Result |
|---|---|
| `node test/oauth.mjs` | 48/48 passed, 0 failed, 0 skipped, exit 0 |
| `node test/accounts.mjs` | 26/26 passed, 0 failed, 0 skipped, exit 0 |
| `node test/access.mjs` | 14/14 passed, 0 failed, 0 skipped, exit 0 |
| `node test/phase4.mjs` | 14/14 passed, 0 failed, 0 skipped, exit 0 |
| `node site/test/i18n-coverage.mjs` | passed, English 435 keys, French 435 keys, 0 missing |

`oauth.mjs` covers state replay and expiry, wrong provider, origin, and redirect URI, wrong issuer, audience, nonce, signature, algorithm, `kid`, and expiry, an invalid code and a token-endpoint error, JWKS failure and refetch, provider collision, email collision, authenticated linking, bearer-key ownership, Microsoft tenant policy, Apple's client-secret JWT, and fixture rejection in preview, production, and on a public host.

`accounts.mjs` covers the confirmation and reset links, expiry and replay, reset revoking sessions, login, logout, renewal, revocation, bearer-key claim, invited signing, and fake mail staying off for a public host and for `ENVIRONMENT=preview`.

Headless Chrome loaded `app.html#verify=` and `app.html#reset=`. Both rewrote the hash to `#account`, filled the existing code field, and showed the account view. The reset page showed the one-time hint. With no provider credentials, the Google button stayed configuration pending. The browser did not complete a live verification because no mail provider or OAuth provider is configured.

## Security notes

- The browser cannot submit an ID token. The worker uses only the ID token returned by the token endpoint.
- Provider token responses are discarded except for the ID token, which is not logged and not sent back.
- State is deleted before the code exchange. A mismatched provider, origin, redirect, or expiry does not call the token endpoint.
- Allowed origins are `SITE_ORIGIN` and `OAUTH_ALLOWED_ORIGINS`. The fixture may also use its own test host. A foreign origin cannot set the redirect URI.
- Microsoft's tenant value must be `common`, `organizations`, `consumers`, or a tenant GUID. Any other value leaves Microsoft unavailable.
- Linking a provider that already belongs to another account returns 409. Documents and the stored Pro reference stay on the original account.
- Verification and reset tokens are not in the HTTP response. The fake mailbox record exists only when fake mail is allowed for that test request.
- Register and forgot use the same public body for an existing and an unknown address. `emailed` stays false. The response does not say a provider accepted the message.

## Remaining blockers

Set these names in the preview. Do not set `OAUTH_FIXTURE`, `OAUTH_FIXTURE_BASE`, `OAUTH_FIXTURE_JWK`, or `MAIL_TRANSPORT`.

OAuth, all required before that provider can leave configuration pending:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `APPLE_CLIENT_ID`
- `APPLE_TEAM_ID`
- `APPLE_KEY_ID`
- `APPLE_PRIVATE_KEY`
- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `MICROSOFT_TENANT` when the policy is not `common`
- `OAUTH_ALLOWED_ORIGINS` when the preview origin is not `SITE_ORIGIN`

Register this callback at each provider, using the preview origin:

```text
https://<preview-origin>/account/oauth/google/callback
https://<preview-origin>/account/oauth/apple/callback
https://<preview-origin>/account/oauth/microsoft/callback
```

Mail, required before a verification or reset message can be accepted by a provider:

- `RESEND_API_KEY` or `BREVO_API_KEY`
- `MAIL_FROM` if the sender is not `support@signedchange.com`
- The sender domain verified at Resend or Brevo

Until those exist, the API keeps telling the user that delivery is not configured, and this report does not claim a message was sent.

## Preview requirements

No new worker route prefix. The preview wrapper already forwards `/account`, which includes `/account/oauth/providers`, `/account/oauth/google/start`, `/account/oauth/google/callback`, and the same start and callback paths for `apple` and `microsoft`.

The links in the mail are not worker routes. They are the existing static page:

```text
/app.html#verify=
/app.html#reset=
```

`/verify` remains the payment-status route. It is not the email confirmation route.

## Git

Work stayed on `Gabii2178-patch-1`. There was no deploy, no pull request, no merge, no force-push, and no commit on `main`. The push result is in the final note of this commit's follow-up: `git ls-remote origin refs/heads/Gabii2178-patch-1`.
