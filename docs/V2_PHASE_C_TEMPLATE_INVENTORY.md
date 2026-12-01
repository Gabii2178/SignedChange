# V2 Phase C — Email template inventory

Source: `worker/src/email-templates.js` (`TEMPLATE_IDS`, `renderTemplate(id, data, env)`). Every template renders `{ subject, html, text }`, uses the SignedChange layout (navy header, one call-to-action button, copy-able fallback link, footer naming support@signedchange.com), escapes all user values, and builds links only from `env.SITE_ORIGIN` through `mailOrigin(env)`.

The phase brief that would list an official 12-template inventory (`v2-phase-instructions-t300u.md`) was **not present on the box**, so this inventory was defined by SC Messenger from the lifecycle routes in `docs.js` and `accounts.js`. The coordinator should compare it with the brief once that file is saved.

| # | Template ID | Recipient | Link (origin = configured SITE_ORIGIN) | Subject | Status |
|---|---|---|---|---|---|
| 1 | `account.verify` | account holder | `{origin}/app.html#verify={token}` (24 h, single use) | Confirm your SignedChange email | IMPLEMENTED, TESTED (unit); not INTEGRATED (accounts.js is Gatekeeper's, see coordination request) |
| 2 | `account.reset` | account holder | `{origin}/app.html#reset={token}` (1 h, single use) | Reset your SignedChange password | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 3 | `account.password-changed` | account holder | `{origin}/app.html` | Your SignedChange password was changed | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 4 | `invite.sign` | invited signer (no account) | `{origin}/sign.html#d={docId}&t={token}` | Please sign: {title} | IMPLEMENTED, INTEGRATED (`/doc/invite`), TESTED |
| 5 | `invite.reminder` | invited signer | same signing link | Reminder: please sign {title} | IMPLEMENTED, TESTED (unit); no trigger |
| 6 | `doc.viewed` | document owner | `{origin}/app.html` | Opened: {title} | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 7 | `doc.signed` | document owner | `{origin}/app.html` | Signed: {title} | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 8 | `doc.declined` | document owner | `{origin}/app.html` | Declined: {title} | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 9 | `doc.counterproposal` | document owner | `{origin}/app.html` | Change proposed: {title} | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 10 | `doc.completed` | both parties | `{origin}/sign.html#d={docId}&v={viewKey}` | Completed: {title} | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 11 | `doc.cancelled` | invited signer | none (link is closed) | Cancelled: {title} | IMPLEMENTED, TESTED (unit); not INTEGRATED |
| 12 | `doc.expiring` | document owner | `{origin}/app.html` | Expiring soon: {title} | IMPLEMENTED, TESTED (unit); no trigger |

Not in this inventory: the payment-triggered "Welcome to SignedChange Pro" mail in `worker/src/email.js` (Brevo, dormant). It was left unchanged because it is called from payment paths (payment boundary). See the report, GAP-SURGE-1.

Content rules (checked by `worker/test/email-phase-c.mjs` T1–T9): no agreement body in any mail; invitation says no account is needed; owner-facing links go to `/app.html` (no deep link, because a `#doc=` route was not confirmed in the app); English only (no French yet).
