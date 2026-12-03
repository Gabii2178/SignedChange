# SignedChange V2 — Phase G proposals (NOT implemented, for owner review)

Prepared 3 Dec 2026 (Africa/Lagos, UTC+1). Base: branch `Gabii2178-patch-1`, tip `a2fbf6dea9640a610fe6659ab237db23de308941`.
Status of every item below: **NOT STARTED (implementation)**. Nothing here changes behaviour, retention, data, privacy text or any live resource.
Nothing was deleted, shortened or migrated. No legal text was edited in the repository.

---------------------------------------------------------------------------------------------------

## P1. Privacy-policy wording (proposal only — `site/privacy.html` and its French copy are NOT edited)

### Statements in the current policy (last updated 2 November 2026) that no longer match V2

| # | Current text (English original) | Why it is now inaccurate |
|---|---|---|
| 1 | "Each document is linked to an anonymous account that is just a random private key saved in your browser; we do not ask for your name, email or password." | V2 has real accounts: email + password (verified by email), Google sign-in, sessions, password reset. The bearer-key account still exists as the legacy / no-sign-in mode. |
| 2 | "The site is hosted by Surge (surge.sh) …" | The V2 site is served by the Cloudflare Worker (static assets). Whether the production site stays on Surge is an owner deployment decision (see P4); the sentence must match whatever is live on the day. |
| 3 | "where the PDF is generated and stored so that both people can download the same signed copy" | In V2 the PDF is **rendered on request** from the stored record; PDFs are not stored (the immutable archive is a separate proposal, R12). |
| 4 | "When the other party signs, we record the time, their country … and a one-way hash of their IP address" | Still true. V2 also records an optional typed/drawn signature, optional photos, and a per-version history (who, what, when). |
| 5 | "Documents are kept for up to 2 years …" | Document body and versions: 2 years from the last write. Photos: 2 years from upload, which can be **shorter** than the document (see P2). Invitation records (recipient email, delivery status) are kept 2 years. Session and audit records have their own lives (audit log 365 days). |
| 6 | "Email: If you email us, we keep the conversation…" and Contact `termschange@gmail.com` | Transactional mail now comes from `support@signedchange.com` and the page does not say which address is the support address. |
| 7 | Not mentioned | Sign-in with Google (Google receives the sign-in request; we receive email address and name from Google); email addresses of invited signers; photos; verification/reset emails sent through Resend; Cloudflare as processor; exchange-rate lookup (Frankfurter) when a non-USD amount is shown. |

### Proposed replacement text (English original; to be reviewed by the owner / counsel before any use)

> **What we collect.** When you create a document, the details you type (names, contact details, job, change, amount), any photos you attach and the signatures are sent over HTTPS to our servers on Cloudflare. The agreement is stored there so that both people can open the same record; the PDF is generated from that record whenever it is requested.
>
> **Accounts.** You can use SignedChange with an email address and password (we send a message to confirm the address), with Google sign-in, or with a private key stored in your browser and no email address. We keep the email address you give us, a hashed password, your sign-in sessions and a short security log (for example "password changed"). If you use Google sign-in, Google tells us your email address; we do not receive your Google password.
>
> **People you invite.** If you invite someone to sign, we send one email containing a private link to that agreement. We keep the recipient's email address and whether the email was delivered. The link opens only that agreement.
>
> **When someone signs.** We record the time, the country their network is in and a one-way hash of their IP address as an audit trail.
>
> **How long we keep it.** Agreements, their version history and their photos are kept for up to 2 years from the last change to the agreement, unless you delete them sooner in My documents. [Depends on P2 being implemented — until then the sentence must not claim photos live as long as the agreement.]
>
> **Hosting and processors.** [Surge sentence — choose one: "The site is served from Cloudflare." / "The site is hosted by Surge …", whichever is live.] Email is sent through Resend. Payments are handled by PayPal under its own privacy policy; we do not see or store your card details.
>
> **Contact.** [Support address chosen by the owner.] 

French: the French text is a tied translation in `site/i18n/exact-fr.js` / `messages.js` (`legal.privacy`) and must be produced from the approved English, not edited in isolation. The French page states the English is authoritative.

Owner decisions: (a) approve wording; (b) choose support address; (c) confirm Surge vs Cloudflare hosting statement; (d) approve updating the "Last updated" date.

---------------------------------------------------------------------------------------------------

## P2. Photo retention (R11) — proposal, unchanged from the integration proposal and re-checked against the Phase G tree

Facts re-verified in `worker/src/docs.js` at the Phase G tree: `doc:<id>`, `ver:<id>:<n>`, `invite:*` and `adoc:*` are written with `expirationTtl: DOC_TTL` (2 years); `doc:<id>` is re-written (TTL reset) on each lifecycle write; photo blobs `att:<id>:h:<hash>` are written once at upload (`putPhotoBlob`, TTL 2 years from upload) and are not touched when the agreement is later sent, revised, signed or declined.

Defect (from code analysis, not observed in production): a photo uploaded at day 0 of an agreement signed at day 180 expires at day 730, while the signed record lives to day 910. The PDF would then render without the photo and the stored photo fingerprint could no longer be re-checked.

Proposed rule: *a photo that a live or signed agreement (any version) references must not expire before the agreement record.*

Minimal design (extend-only):
1. In the lifecycle coordinator, after any write that sets a fresh `DOC_TTL` on `doc:<id>`, for each hash listed in the doc's current and prior version photo list: `get att:<id>:h:<hash>` then `put` the same bytes with `expirationTtl: DOC_TTL`. At most 3 photos per version; one extra read + write per photo per lifecycle write. Put it inside the existing idempotent step (`runLifecycle`) so a retried write repeats the same extension.
2. Never lower a TTL, never delete a photo that any `ver:<id>:*` references.
3. Existing records: one-off script that only extends photo TTLs to match their document; preview first, counts only in logs, separate owner approval for production.
4. Tests to add: photo outlives a late signature; revision keeping earlier photos; no TTL ever shortened (assert `expirationTtl` through a KV wrapper because Miniflare cannot fast-forward time).
5. Until implemented, the privacy text must say photos are kept "up to 2 years from upload".

Not implemented in Phase G: the owner asked for a proposal only for retention, and retention changes touch every future write path; implementing it also needs the existing-record job decision. Status: **NOT STARTED**.

---------------------------------------------------------------------------------------------------

## P3. Bearer-key expiry and revocation (GAP-BK-EXP-1) — backward-compatible proposal

Today (`worker/src/docs.js`): `newAccount` returns `{id, key}`; the Worker stores `acct:<id> = {kh: sha256("acct-v1:"+key), created, pro}`; `auth()` accepts `Authorization: Bearer <id>.<key>` forever, with no expiry, no rotation, no revoke, no "last used". Losing the browser's localStorage loses the account; leaking the key gives permanent access. (Password/Google accounts already have sessions with expiry and revoke; only the legacy key lacks them.)

Constraints: existing keys in browsers must keep working; no destructive migration; no change to payment logic.

Proposal (all additive):
1. **Optional fields on `acct:<id>`:** `kexp` (ms epoch, absent = legacy "no expiry yet"), `kv` (key version int, absent = 1), `klast` (ms epoch, coarse, updated at most once per day to avoid KV write amplification).
2. **Soft-expiry policy, off by default:** env `BEARER_KEY_MAX_AGE_DAYS`. Unset → today's behaviour exactly. When set, `auth()` treats a key whose `(klast || created)` is older than the limit as expired and answers 401 with `{error:'key_expired'}`. Because legacy accounts have no `kexp`, the first rollout would be "report only": log counts of keys that *would* expire (no content) before enforcing.
3. **Rotation endpoint `POST /account/key/rotate`** (auth required, own account only): generates a new key, stores new `kh`, increments `kv`, keeps the **old hash for a 7-day grace window** (`kh_prev`, `kh_prev_exp`) so a second open tab/device keeps working, returns the new `{id,key}` once. Audited via the existing `aud:` log.
4. **Revocation:** `POST /account/key/revoke` clears `kh`/`kh_prev` immediately (account becomes unreachable by key; documents remain and are recoverable only if the account has a verified email/password or Google link — the endpoint refuses to revoke the *only* credential unless `confirmLoss:true`).
5. **UI:** a small "Private key" section in Account (EN+FR): show age ("created …, last used …"), "Replace key", "Download key backup". Upgrade nudge for keys older than N days, never forced.
6. **Compatibility tests:** pre-change fixture `acct` record (no new fields) still authenticates; rotation grace window; revoke; expiry disabled by default; rate limits unchanged; counts for owner approval.

Effort: about 1–2 days including EN/FR strings and tests. Risk: low if (2) stays off by default. Status: **NOT STARTED**. Owner decisions: expiry period (e.g. 365 days idle), whether to enforce at all, grace window length.

---------------------------------------------------------------------------------------------------

## P4. Remaining `surge.sh` references — disposition (nothing changed in these files)

| Location | What it is | Disposition |
|---|---|---|
| `site/CNAME` | The Surge deployment target file (`surge` reads it). Removing or changing it would redirect where a Surge publish goes. | **DEFERRED** — Surge and DNS are out of scope; owner decides whether production moves off Surge. |
| `site/app.js` `SITE` constant | Used as the PayPal return URL base. Payment logic must not change. | **DEFERRED** — owner approval needed because it is on the payment path. |
| `site/privacy.html` ("hosted by Surge") and its French copy | Legal text. | **DEFERRED** — wording proposed in P1. |
| `worker/src/email.js:7` | Default `SITE` fallback inside the payment-welcome-email file; callers pass `env.SITE_ORIGIN`. | **DEFERRED** — payment-adjacent file, dormant Brevo path. |
| `site/i18n/exact-fr.js` orphan string "This browser's private key is the account…" | Not rendered by any page. | **FIXED** in Phase G (removed). |

---------------------------------------------------------------------------------------------------

## P5. Items the owner may want queued after Phase G

* Real multi-instance rate limiting. `hits` in `worker/src/index.js` is a per-isolate in-memory Map, so the per-IP limits (including the new `pdf:<ip>` and `hc:<ip>` buckets) are per Worker instance, not global. The Durable Object lock already used for counters can back a global limiter if abuse appears. Status: NOT STARTED.
* Cloudflare Rate Limiting rules or WAF in front of `/doc/pdf` for production (dashboard setting, owner action).
