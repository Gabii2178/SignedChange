# SignedChange V2 — Phase C: Email delivery and notifications (SC Messenger)

Date: 1 Dec 2026, about 03:40 WAT (UTC+1). Branch `Gabii2178-patch-1`, base head `79e8a04` (confirmed with `git log -1`). Working clone `/workspace/sc-messenger`. **Nothing was committed, pushed or deployed. No real email was sent and no live Resend call was made.** No status here is ACCEPTED; only the owner can give that.

## 0. Built vs not built

**Built (in the working tree, uncommitted):**
- One mail adapter for all SignedChange mail: `worker/src/email-adapter.js` (`sendMail`, `mailTransport`). Transports: `fake` (local test host only) and `resend`. Sender `SignedChange <support@signedchange.com>`, reply-to `support@signedchange.com`.
- A safety gate: real sending needs `RESEND_API_KEY` **and** `MAIL_SEND_ENABLED="true"`. A key alone sends nothing.
- 12 branded templates in HTML and plain text: `worker/src/email-templates.js`.
- Origin handling from config: `mailOrigin(env)` reads `SITE_ORIGIN` and refuses a missing, non-https or wrong-environment origin.
- Invitation delivery wired to the real adapter: `worker/src/mail.js deliverInvitation` and a 4-line change in `worker/src/docs.js inviteDoc`.
- Notification event map in code: `worker/src/email-events.js`.
- New test suite: `worker/test/email-phase-c.mjs`, 32/32 passing.
- Docs: this report, `docs/V2_PHASE_C_TEMPLATE_INVENTORY.md`, `docs/V2_PHASE_C_NOTIFICATION_EVENT_MAP.md`, and the Gatekeeper patch `docs/V2_PHASE_C_GATEKEEPER_REQUEST_accounts.diff`.

**Not built / not done:**
- Verify and reset mail still use the old inline sender in `accounts.js`. That file belongs to SC Gatekeeper. A ready patch is attached, and it passes 26/26 in a scratch copy (section 7).
- Lifecycle notifications (viewed, signed, declined, counter, completed, cancelled, expiring) have templates but no triggers. The triggers would live in `docs.js` lifecycle code, which is outside my scope.
- In-app notification centre: designed only (DEFERRED).
- Reminder and expiry mail need a Cron Trigger. Not built.
- French templates: not built.
- No preview deploy, no browser test on the preview, no real email and no Resend domain check.
- The Pro welcome mail in `email.js` was left unchanged because of the payment boundary.

## 1. Inputs and baseline

- Read: `/workspace/signedchange-standards/agent-engineering-verification-standard.md`; `docs/V2_GAP_REGISTER.md`; `docs/V2_PHASE_A_ENVIRONMENT_AUDIT.md`.
- **Missing on the box at 03:25 WAT:** `/workspace/signedchange-standards/eight-agent-directive-t307u.md` and `/workspace/signedchange-standards/v2-phase-instructions-t300u.md` (`ls` showed only the standard). I worked from the coordinator's task text, the standard and the gap register. Because the phase brief was missing, requirement IDs below are my own (C-1…C-12), mapped to the gap-register IDs.
- Baseline before any edit: `npm ci`, then `npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js`. The 13 non-payment worker suites all passed (311 checks), the same as Phase A.

## 2. Root cause: why invitations were fake-only

Evidence from `git log`:
- `ede2b68` ("Add email/password accounts…") added a sender **inside** `accounts.js` (`deliver()`): fake → Resend → Brevo, with `fetch` calls inline.
- `5b87e51` ("V2 Phases 1-5 … invitations (fake adapter)") added `mail.js deliverInvitation` as a placeholder. Its header said "A real provider is not configured here and is not called", and its code returned `not-configured` unless `MAIL_TRANSPORT==='fake'`.

So there were two separate mail paths and no shared module. The provider code was never pulled out of `accounts.js`, so when Resend was set up for accounts, the invitation path did not get it. Two more defects came from the split:
- (a) The invitation fake transport did not check the test host or `ENVIRONMENT`, while the account path did.
- (b) The invitation link was built as `env.SITE_ORIGIN + '/sign.html…'` with no check, so a missing origin would give `undefined/sign.html…`.

The fix is architectural: one adapter and one template and origin module that every mail path must use.

## 3. Architecture

```
caller (inviteDoc | accounts deliver [pending Gatekeeper] | future notify())
   └─ renderTemplate(id, data, env)      email-templates.js  → {subject, html, text} | {error}
        └─ mailOrigin(env)  SITE_ORIGIN validated (https; preview ≠ signedchange.com; production ≠ *.workers.dev/preview)
   └─ sendMail(env, msg, {req, fetch})   email-adapter.js
        ├─ recipientOk (one address, ≤254, no CR/LF/commas/brackets)   → invalid-recipient
        ├─ mailTransport: fake (MAIL_TRANSPORT=fake + host w/localhost/127.0.0.1 + ENVIRONMENT not preview/production)
        │                 resend (RESEND_API_KEY + MAIL_SEND_ENABLED="true") | none (not-configured / sending-disabled)
        ├─ idempotency: ledger KV mailsent:{key} after success (7 d) + Resend Idempotency-Key header
        └─ Resend POST https://api.resend.com/emails, redirect manual, 8 s timeout, provider body discarded
             status → ok | rejected(400/422) | provider-auth(401/403) | rate-limited(429, retryable) | provider-error(5xx, retryable) | network/timeout (retryable)
```

Security points:
- The key is read only from `env.RESEND_API_KEY`. It is never logged, returned or stored (tests U6 and I3).
- The subject has line breaks removed (U9).
- Invitation mail records keep metadata only. The raw signing token goes only into the outgoing link (I3).
- Signing links put the token in the URL fragment (`#d=…&t=…`), so it is not sent to servers in the request line.

## 4. Requirements and status

| ID | Requirement | Gap IDs | Status | Evidence |
|---|---|---|---|---|
| C-1 | Review account adapter and invitation code | E-1, E-2 | IMPLEMENTED (review done) | Section 2; `accounts.js` lines 58-96; old `mail.js` |
| C-2 | Root cause of fake-only invitations | GAP-DISC-1 | IMPLEMENTED (finding) | Section 2; commits `ede2b68`, `5b87e51` |
| C-3 | Single, secure Resend adapter with fake transport; key only from env | GAP-A5-4 | TESTED (local) | `email-adapter.js`; U1–U12, I1, I9, I10 |
| C-4 | Invitation uses the real adapter | GAP-DISC-1, E-2 | INTEGRATED, TESTED (local Miniflare; outbound intercepted) | `mail.js`, `docs.js inviteDoc`; I1–I4, I7–I9; phase4 14/14 |
| C-5 | Verify and reset use the same adapter | E-1 | BLOCKED (Gatekeeper owns `accounts.js`) | Patch in section 7, validated in a scratch copy |
| C-6 | 12 branded HTML and text templates | — | TESTED (unit) | `email-templates.js`; T1, T2, T6, T7 |
| C-7 | Sender `SignedChange <support@signedchange.com>`, reply-to support@ | — | TESTED | U4, I1 (`from`, `reply_to` in the intercepted request) |
| C-8 | Invited recipient signs without an account; single-use, expiring token | — | TESTED (local) | I5: get 200, sign 200, second sign 410, reopen `used`, wrong token 404; I6: expired 410. Uses the existing `loadSignable` (docs.js) |
| C-9 | Links from the configured environment origin, never hardcoded | GAP-SURGE-1 (partial) | TESTED | T3, T4, T5, I2 |
| C-10 | Tests for provider errors, invalid recipients, duplicates, tokens, delivery failures | — | TESTED | U5, U7, U8, U10, U11, I3, I4, I7, I8 |
| C-11 | Notification event map | — | IMPLEMENTED (only invite.sign wired) | `email-events.js`; T10; event-map doc |
| C-12 | In-app notification centre | — | DEFERRED (design only) | `V2_PHASE_C_NOTIFICATION_EVENT_MAP.md` |
| GAP-SURGE-1 | `email.js` surge.sh and termschange@ defaults | GAP-SURGE-1 | NOT STARTED (left alone: payment-triggered path) | `email.js` lines 4-5, 60-75 unchanged |
| GAP-MISS-LIVE | Real email and Resend domain check | GAP-A5-4 | BLOCKED (owner approval and dashboard confirmation needed) | — |

Nothing is DEPLOYED. No commit SHA exists for these changes (uncommitted by rule).

## 5. Files changed (working tree, vs 79e8a04)

- `worker/src/email-adapter.js` (new, 111 lines)
- `worker/src/email-templates.js` (new, 85 lines)
- `worker/src/email-events.js` (new, 17 lines)
- `worker/src/mail.js` (rewritten, 33 lines). `emailOk` and `invitationMessage` are kept for existing imports and tests; `deliverInvitation(env, message, req)` now renders and sends through the adapter.
- `worker/src/docs.js`, `inviteDoc` only (+3/−4 lines):
  - It passes `req`, the token, the token hash and the expiry date to `deliverInvitation`.
  - It returns `error` on failure.
  - It drops the unused `invitationMessage` import.
- `worker/test/email-phase-c.mjs` (new, 32 checks)
- `docs/V2_PHASE_C_EMAIL_AND_NOTIFICATIONS_REPORT.md`, `docs/V2_PHASE_C_TEMPLATE_INVENTORY.md`, `docs/V2_PHASE_C_NOTIFICATION_EVENT_MAP.md`, `docs/V2_PHASE_C_GATEKEEPER_REQUEST_accounts.diff` (new)

Not touched: `accounts.js`, `oauth*.js`, `index.js`, `email.js`, billing and PayPal code, Gemini code, site files, `wrangler` config, secrets, and the support@ → termschange@gmail.com forwarding.

Side effect to note: `accounts.js` imports `emailOk` from `mail.js`. It now uses `recipientOk`, which adds a length limit of 254 characters and a CR/LF check. The regex is unchanged. accounts.mjs still passes 26/26.

## 6. Tests (run from `/workspace/sc-messenger/worker`)

Build: `npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js --log-level=warning`

| Command | Result |
|---|---|
| `node test/email-phase-c.mjs` (new) | **32/32 pass** (U1–U12, T1–T10, I1–I10) |
| `node test/access.mjs` | 14/14 |
| `node test/accounts.mjs` | 26/26 |
| `node test/oauth.mjs` | 48/48 |
| `node test/phase4.mjs` | 14/14 (existing invitation tests, unchanged) |
| `node test/phase5.mjs` | 12/12 |
| `node test/lifecycle.mjs` | 23/23 |
| `node test/lifecycle-draft.mjs` | 31/31 |
| `node test/reliability.mjs` | 33/33 |
| `node test/sign-race.mjs` | 20/20 |
| `node test/three-fixes.mjs` | 16/16 |
| `node test/confirming.mjs` | 6/6 |
| `node test/m5-audit.mjs` | 13/13 |
| `node test/trust.mjs` | 55/55 |
| `node ../site/test/v2-acceptance.mjs` | 31/31 |
| `node ../site/test/trust-browser.mjs` | 12/12 |
| `node ../site/test/rc-hardening.mjs` | 17/17 |
| `node ../site/test/i18n-coverage.mjs`, `fr-coverage.mjs`, `fr-render.mjs` | PASS |
| `node ../site/test/m4-browser.mjs` | **152/154, FAIL**: "copying a signed document…" and "no non-payment external host" (a box Chrome extension). **The same 2 failures happen at base 79e8a04 with my changes stashed** (re-run 03:33 WAT), so they are not caused by Phase C. This matches Phase A run 2. |

Totals: worker suites 343/343 (311 existing + 32 new). Site suites: 60/60 browser checks in three suites, plus 3 coverage PASS, plus m4 152/154 (failures already present).

Skipped by boundary: `live.mjs` (contacts production), and the payment suites `run`, `v2`, `v3`, `email`, `life`, `gift`, `smartsub` and `billing-*`. There is no `npm test` script and no CI.

How the "no live call" rule was enforced: the unit tests inject `fetch`. Miniflare tests use `outboundService`, which captures requests to `api.resend.com` and returns a mock response. Any other host is recorded as a stray (I10: 0 strays). The test key is the dummy string `re_test_NOT_A_REAL_KEY_123456`.

## 7. Coordination request for SC Gatekeeper (accounts.js)

Request: in `worker/src/accounts.js`, replace `mailMode()` and `deliver()` so that verify and reset use the shared adapter and templates. The exact patch is in `docs/V2_PHASE_C_GATEKEEPER_REQUEST_accounts.diff` (copy at `/workspace/sc-messenger-reports/GATEKEEPER_accounts_mail_adapter.diff`). Summary:
```js
import { sendMail, mailTransport } from './email-adapter.js';
import { renderTemplate } from './email-templates.js';
function mailMode(env, req) { return mailTransport(env, req); }
async function deliver(env, req, { to, token, kind, acct }) {
  const id = kind === 'verify' ? 'account.verify' : 'account.reset';
  const r = renderTemplate(id, { token }, env);
  if (!r.ok) return { ok: false, transport: 'none', error: r.error };
  return sendMail(env, { to, subject: r.subject, html: r.html, text: r.text, kind: id,
    idempotencyKey: id + ':' + await sha256hex(id + ':' + token),
    fakeKey: 'mailauth:' + await sha256hex('mailauth:' + token),
    fakeRecord: { kind, acct, token, text: r.text } }, { req });
}
```
I applied it to a scratch copy (`/tmp/gk-check`, not the clone). With it, `accounts.mjs` passed 26/26, `oauth.mjs` 48/48 and `access.mjs` 14/14.

What the patch changes in behaviour:
1. The Brevo fallback is removed from account mail.
2. On the preview, verify and reset mail stop calling Resend until `MAIL_SEND_ENABLED=true` is set. That closes Phase A risk R3, where real mail could go out from the preview.
3. Account mail becomes branded HTML plus text.

After the patch, `appLink` and `mailText` are dead code, and Gatekeeper may delete them. Gatekeeper may also want `/account/reset` completion to send `account.password-changed`.

## 8. Owner actions (each needs explicit approval; none was done)

1. Confirm in the Resend dashboard that `signedchange.com` shows Verified (SPF and DKIM). I could not check this.
2. Approve a commit and a preview deploy of these changes to `signedchange-v2-preview`.
3. After that, approve setting `MAIL_SEND_ENABLED=true` on the preview only, then one test invitation to an owner-controlled test inbox.
4. Rotate the Resend key that was pasted in chat (GAP-A5-3), with a separate approval.

## 9. Limitations, risks, blockers

- `emailed: true` means Resend **accepted** the message (2xx). It does not mean the message was delivered. Bounce and delivery events need Resend webhooks, which are not built.
- The site UI (`site/app.js` line ~261) shows "Email is not set up on this server" for any non-accepted result. After this change, a provider rejection (`error: 'rejected'`) or `sending-disabled` would get that same message. A site follow-up should map the new `error` codes (not in my file scope).
- The idempotency ledger is KV-based and not atomic. Two invitations sent at the same moment could both reach Resend. The `Idempotency-Key` header is meant to let Resend drop the second one, but that is not verified live.
- Owner-facing templates link to `/app.html`, not to a specific document. A deep-link route was not confirmed.
- Templates are English only. There is no French yet, although the app is EN/FR.
- No browser or user-journey evidence on the preview, and no deployment ID. Nothing was deployed.
- Blockers: the Gatekeeper patch for C-5; owner approvals for the domain check, deploy and real test mail; the missing directive and phase-brief files.
