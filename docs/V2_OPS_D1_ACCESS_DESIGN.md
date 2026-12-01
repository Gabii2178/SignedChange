# SignedChange V2 — Operations Console: D1 + Cloudflare Access resource design (FOR APPROVAL)

Status: **NOT STARTED (resources)** — design only, 1 Dec 2026 (Africa/Lagos, UTC+1). No D1 database and no Access application
was created. The /ops code is IMPLEMENTED + INTEGRATED + TESTED locally (see V2_INTEGRATION_REPORT.md) and stays closed on any
deployment until every gate condition below holds.

## 1. What exists in the account today (read-only check, 1 Dec 2026 ~04:30 WAT)

- `GET /accounts/{id}/d1/database` → **0 databases**.
- Worker `signedchange-v2-preview` bindings: PAYMENTS → preview KV `a96987e4…`, GIFT_LOCK → DO namespace `b326cdc9…`
  (not production `4b85e9b1…`), no D1, no OPS_* vars. So /ops on the live preview answers like any unknown path.

- Access organisation: **could not be read** (the connected API session gets 403 on `/access/organizations`). Whether a Zero Trust
  team already exists must be confirmed by the owner in the dashboard.

- Workers plan: **could not be read** (403 on `/subscriptions`). `workers/account-settings` shows `default_usage_model: standard`.

## 2. Gate (code: `worker/src/ops/handler.js opsGate`, `auth.js`)
/ops is served only when ALL hold, otherwise it is an unknown route:
`OPS_CONSOLE="preview-enabled"`, `ENVIRONMENT="preview"`, request host in `OPS_ALLOWED_HOSTS` and not a production host,
`OPS_ACCESS_TEAM_DOMAIN` + `OPS_ACCESS_AUD` set, `OPS_DB` bound, `OPS_STAFF_FIXTURES` unset. Identity = Access JWT
(`Cf-Access-Jwt-Assertion`, RS256, aud + iss checked against `https://<team>/cdn-cgi/access/certs`); authorisation = active
`ops_staff` row read on every request. No passwords, no public registration. In preview, billing views return
"Payments are disabled in this preview" and read no billing records.

## 3. Exact resources proposed (preview only)
| Resource | Exact name / value | Binding |
|---|---|---|
| D1 database | `signedchange-v2-preview-ops` (location hint: `weur`, nearest to Africa/Lagos users) | `OPS_DB` |
| Schema | `OPS_SCHEMA` from `worker/src/ops/schema.js` (tables `ops_staff`, `ops_audit`; append-only triggers on `ops_audit`) | — |
| Access application | Self-hosted app "SignedChange V2 preview ops", domain `signedchange-v2-preview.signedchange.workers.dev`, path `/ops` (and `/ops/*`) | — |
| Access policy | Allow: owner's email only (explicit list), require MFA/one-time PIN; session 8 h | — |
| Worker vars (preview) | `OPS_CONSOLE="preview-enabled"`, `OPS_ALLOWED_HOSTS="signedchange-v2-preview.signedchange.workers.dev"`, `OPS_ACCESS_TEAM_DOMAIN="<team>.cloudflareaccess.com"`, `OPS_ACCESS_AUD="<AUD tag of the app above>"` | vars |
| Billing source | **unbound** (`OPS_BILLING_DB` not set) — preview shows "payments disabled" | — |
| First administrator | One row inserted by the owner out of band: `INSERT INTO ops_staff (id, email, role, active, sessions_valid_after, created_at, updated_at) VALUES ('staff-owner', '<owner Access email>', 'super_admin', 1, 0, datetime('now'), datetime('now'));` | — |

Proposed `preview/wrangler.preview.jsonc` additions (NOT applied; check-preview-env must be extended to allow exactly this D1 name):
```jsonc
"d1_databases": [{ "binding": "OPS_DB", "database_name": "signedchange-v2-preview-ops", "database_id": "<filled after creation>" }],
"vars": { "OPS_CONSOLE": "preview-enabled", "OPS_ALLOWED_HOSTS": "signedchange-v2-preview.signedchange.workers.dev",
          "OPS_ACCESS_TEAM_DOMAIN": "<team>.cloudflareaccess.com", "OPS_ACCESS_AUD": "<aud>" }
```

## 4. Feasibility — does Access work on workers.dev?
Yes, per Cloudflare's workers.dev documentation (fetched 1 Dec 2026): "You can use Cloudflare Access to require visitors to
authenticate before accessing Version URLs, Preview URLs, and Deployment URLs ... Access can protect one Worker's production
`workers.dev` URL, preview URLs, or both." (https://developers.cloudflare.com/workers/configuration/routing/workers-dev/).
Two cautions:

1. The dashboard one-click "Enable Cloudflare Access" for a Worker protects the **whole** workers.dev hostname, not only `/ops`.
   That would also put the customer preview behind Access (acceptable for a preview, and it would close the "unguarded public
   preview" risk). A path-scoped self-hosted application for `/ops` is preferred if the customer-facing preview must stay public.
   Which of the two the dashboard allows for a workers.dev host must be confirmed by the owner when creating it; if path scoping
   is not offered there, fall back to protecting the whole preview host, or to a preview custom hostname on a zone the owner controls.
2. Every request to `*.workers.dev` passes Browser Integrity Check; default library user agents can get error 1010. Browsers are fine.

## 5. Cost
| Item | Plan | Cost |
|---|---|---|
| D1 | Workers Free: 10 databases, 5 M rows read/day, 100 k rows written/day, 5 GB. Workers Paid: 25 B reads + 50 M writes/month included | **$0** at console scale (a few staff, audit rows per action) |
| Access | Zero Trust Free plan: up to 50 users, $0 (Pay-as-you-go $7/user/month above that) | **$0** for 1–5 staff |
| Workers | No change | $0 |
Sources: developers.cloudflare.com/d1/platform/pricing/ and cloudflare.com/plans/zero-trust-services/ (both read 1 Dec 2026).
Enabling Zero Trust may ask for a payment method even on the Free plan; no charge applies within the free limits.

## 6. Owner approvals needed (in order)

1. Create D1 `signedchange-v2-preview-ops` and apply `OPS_SCHEMA`. Commands for the owner (not run): `npx wrangler@4.169.1 d1 create signedchange-v2-preview-ops --location weur`, then apply the statements of `OPS_SCHEMA` with `npx wrangler@4.169.1 d1 execute signedchange-v2-preview-ops --remote --file <schema.sql generated from worker/src/ops/schema.js>`.
2. Create the Access application + policy (owner email only, MFA) and record team domain + AUD (not secrets, but keep out of chat).
3. Insert the first `super_admin` row (owner email).
4. Approve the preview deploy that adds the four OPS vars and the D1 binding (separate from this pass).
Rollback: remove `OPS_CONSOLE` (gate closes instantly on next deploy), or delete the Access app; the D1 can be kept for audit.
