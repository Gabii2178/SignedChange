# V2 Phase C — Notification event map and in-app notification centre design

Source of truth in code: `worker/src/email-events.js` (`NOTIFICATION_EVENTS`). Test T10 in `worker/test/email-phase-c.mjs` checks that every event names an existing template and every template is used by an event.

| Event | Fired by (route / function) | Email template | To | In-app | Wired to mail now? |
|---|---|---|---|---|---|
| account.registered | `POST /account/register` → `accounts.js register` | account.verify | account | no | No — accounts.js still uses its own inline sender (Gatekeeper request) |
| account.reset-requested | `POST /account/forgot` → `accounts.js` | account.reset | account | no | No — same |
| account.password-changed | reset completion → `accounts.js` | account.password-changed | account | yes | No |
| doc.invite-sent | `POST /doc/invite` → `docs.js inviteDoc` → `mail.js deliverInvitation` | invite.sign | recipient | yes | **Yes** |
| doc.invite-reminder | none yet (needs a Cron Trigger) | invite.reminder | recipient | no | No |
| doc.viewed | `GET /doc/get` → `getForSigning` | doc.viewed | owner | yes | No |
| doc.signed | `POST /doc/sign` → `signDoc` | doc.signed | owner | yes | No |
| doc.declined | `POST /doc/decline` → `declineDoc` | doc.declined | owner | yes | No |
| doc.counterproposal | `POST /doc/counter` → `counterDoc` | doc.counterproposal | owner | yes | No |
| doc.completed | `signDoc` / `acceptDoc` when final | doc.completed | both | yes | No |
| doc.cancelled | `POST /doc/cancel` → `cancelDoc` | doc.cancelled | recipient | yes | No |
| doc.expiring | none yet (needs a Cron Trigger, e.g. 48 h before `signExp`) | doc.expiring | owner | yes | No |

Wiring the doc.* events needs edits inside `docs.js` lifecycle handlers and the document Durable Object, which are outside SC Messenger's file ownership. Recommended pattern: after the lifecycle object commits, call one helper `notify(env, event, ctx)` that (1) writes the in-app row, (2) renders the template, (3) calls `sendMail` with `idempotencyKey = event + ':' + docId + ':' + versionHash`, and never blocks or rolls back the lifecycle change if mail fails.

## In-app notification centre — design (DEFERRED, not built)

Status: **DEFERRED** — design only. Building it needs new routes in `index.js`, writes from `docs.js` lifecycle handlers and UI in `site/app.html`, none of which are in this phase's file scope.

- **Storage:** KV key `ntf:{acctId}:{invertedTime}:{eventId}` → `{ event, docId, title, at, read:false }`, TTL 90 days. Inverted time keeps the newest first in `list({prefix})`. No agreement text, no tokens, no recipient email for owner-facing rows beyond what the owner already entered.
- **API:** `GET /notifications?cursor=` (session or bearer auth, max 50), `POST /notifications/read { ids[] | all:true }`, `GET /notifications/count` (unread badge, cached 30 s).
- **Idempotency:** `eventId = sha256(event + docId + versionHash)`; writing the same key twice is a no-op.
- **UI:** bell with unread count in the app header; panel listing event text + relative time + "Open" (goes to `/app.html`); EN/FR strings via the existing i18n keys.
- **Email preference (later):** per-account `mailPrefs` for owner-facing notifications; security mail (verify/reset/password-changed) and invitations cannot be turned off.
- **Tests to add when built:** cross-account isolation (404), unread count, mark-read, no token/agreement text in rows, lifecycle unaffected when the notification write fails.
