# SignedChange V2, Phase F: Restricted Operations Console report

Agent: SC Admin (Phase F). Prepared 1 December 2026 (Africa/Lagos, WAT). Branch `Gabii2178-patch-1`, working copy `/workspace/sc-admin`, base commit `79e8a04` (verified at clone time).
Nothing in this report has been committed, pushed or deployed. No requirement is ACCEPTED; only the owner can accept.

## 1. Built vs not built

| Built (local working copy, not committed) | Not built / not done |
|---|---|
| Deny-by-default server-side authorisation for every `/ops/*` route (`worker/src/ops/handler.js` `ROUTES`, `handleOps`) | `worker/src/index.js` was **not** edited (outside my file ownership). The routing change is a proposed diff only: `docs/V2_PHASE_F_PROPOSED_INDEX_ROUTING.diff` |
| Four roles with a least-privilege permission matrix (`worker/src/ops/roles.js`) | `worker/src/preview-entry.js` (in origin `2a911e1`, owned by Scout) still forwards only `/account /doc /redeem /verify /check /fx` to `index.js`, so `/ops` would hit static assets. A one-line change is proposed in section 9, not made |
| Staff identity from a verified Cloudflare Access JWT (RS256, audience, issuer, expiry), resolved on every request against a separate `ops_staff` table (`worker/src/ops/auth.js`) | No Cloudflare Access application, no `OPS_DB` D1 database, no wrangler preview config, no staff rows. These need owner approval (section 10) |
| Preview-only gate: closed unless `OPS_CONSOLE=preview-enabled`, `ENVIRONMENT=preview`, an allow-listed non-production host, Access config and `OPS_DB` are all present, and no fixture setting exists (`opsGate`). When closed, `/ops/*` behaves exactly like an unknown path | No preview deployment. Nothing verified on `signedchange-v2-preview`. No live browser evidence |
| Test fixtures can never run on a deployment (`fixturesAllowed`: refused if `ENVIRONMENT` or `OPS_CONSOLE` is set; gate closes if `OPS_STAFF_FIXTURES` is set) | No staff login UI of our own and no password/MFA store (by design: Access provides SSO + MFA) |
| Append-only audit trail `ops_audit` (UPDATE/DELETE blocked by triggers), audit-before-data (fail closed), denials audited (`audit.js`, `schema.js`) | No access to private agreement/document content of any kind; no agreement metadata view (DEFERRED) |
| Confirmed admin actions: change role, revoke staff, end own sessions; typed confirmation + reason of at least 10 characters; no self-action; no in-band super_admin creation or removal (`staff.js`) | No billing-mutating admin actions (refunds, grants, revocations of entitlements): out of scope and behind the payment boundary |
| Immediate revocation: staff row re-read on each request; role change, revoke and sign-out set `sessions_valid_after`, so older Access sessions are refused | `worker/test/billing-ops.mjs` (legacy test, outside my ownership) fails against the new auth. A migrated version is proposed as `docs/V2_PHASE_F_PROPOSED_BILLING_OPS_TEST.diff` and passes 22/22 in a temp copy |
| Redaction of secrets, tokens, JWTs, signing links and payload/hash fields on every response and in audit reasons (`redact.js`) | Rate limiting on `/ops/*` inside the Worker (relies on Access in front; index.js `rateLimited` is not reachable from the module) |
| UI fixes: no credential in the URL (`?staff=` removed), all rendered values HTML-escaped (stored-XSS fix), role-aware navigation, account lookup asks for a reason, sign-out, noindex/no-referrer (`worker/ops-ui/*`). UI served by the Worker from a generated module (`ui-assets.js`, built by `ops-ui/build-assets.mjs`; a test fails if stale) | The console's data source (the D1 billing ledger in `worker/src/billing/*`) is itself **not on the running Worker's request path**; the live Worker records payments in KV `PAYMENTS`. Integrated as-is, the console would show an empty or unbound ledger (section 3) |
| Tests: 108/108 unit/access, 12/12 whole-Worker integration (temporary patched copy), 14/14 local browser checks, migrated billing-ops 22/22 | |

## 2. Status by requirement

Statuses use the standard's nine values. "Local" means local Miniflare/Node only.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| AD-1 | Administrator / operations dashboard | IMPLEMENTED (local tests pass; not INTEGRATED in the repo; not DEPLOYED) | `worker/src/ops/*`, `worker/ops-ui/*`; whole-Worker test applies the proposed index.js diff in a temp copy only |
| F-1 | Audit `worker/src/ops/*` and `worker/ops-ui/*` | IMPLEMENTED | Section 3 and 4 below |
| F-2 | Root cause of non-integration | IMPLEMENTED | Section 3 (file:line citations) |
| F-3 | Preview-only integration design | IMPLEMENTED (design + diff); integration BLOCKED on coordinator approval of index.js and preview-entry.js changes and on owner resource approvals | Sections 8–10 |
| F-4 | Strict server-side authorisation | IMPLEMENTED; local tests pass | `handler.js` `ROUTES`/`handleOps`, `auth.js`; tests R*, U*, M*, C*, J*, G* |
| F-5 | Roles and permissions | IMPLEMENTED; local tests pass | `roles.js`; test R0 pins the matrix |
| F-6 | Audit logging, redaction, revocation, confirmed actions | IMPLEMENTED; local tests pass | `audit.js`, `redact.js`, `staff.js`, `schema.js`; tests L*, S*, C*, V*, I* |
| F-7 | Customers cannot reach admin endpoints/data | IMPLEMENTED; local tests pass | U1–U6, J7, V2 (integration: real customer key from `/account/new` gets the generic 404), P1 |
| F-8 | Access-control tests | IMPLEMENTED (new tests pass); legacy `billing-ops.mjs` update BLOCKED on file ownership (diff provided) | Section 7 |
| F-9 | Preview-only integration plan | IMPLEMENTED (document) | Section 9 |
| F-10 | Preview deployment and live verification | NOT STARTED (requires owner approval) | — |
| F-11 | Agreement metadata/status view for support | DEFERRED | No permission exists for document content; a metadata-only view needs an owner decision |
| F-12 | Billing ledger as the console's data source on preview | BLOCKED | `worker/src/billing/*` not on the request path; preview payments disabled; needs a decision (section 10) |

## 3. Why the console was not wired into the running Worker (79e8a04)

1. **No import and no route.** `worker/src/index.js:2-7` imports only `docs`, `accounts`, `oauth`, `fx`, `identity`, `paypal-rest`; nothing imports `./ops/handler.js`. The router (`export default` at `index.js:189`) has no `/ops` branch, so `GET /ops/*` falls to `index.js:275` (`{error:'not found'}` 404) and other methods to `index.js:257` (405). This matches Phase A's live observation that preview `/ops/` returns 404.
2. **No data binding.** `handleOps(req, env, db)` expects a D1 database. `worker/wrangler.toml.example:1-41` declares only KV `PAYMENTS` and the `GIFT_LOCK` Durable Object; there is no `[[d1_databases]]`. The Phase A binding table for the preview also lists no D1.
3. **The data source is itself disconnected.** The console queries the D1 billing ledger defined by `worker/migrations/0001_billing.sql`, `0002_subscriptions.sql` and `worker/src/billing/*`. Nothing in `worker/src` outside `src/billing/` imports `src/billing/*` (checked with `rg "billing/" worker/src`). The running Worker records payments in KV (`txn:`, `sub:` keys in `index.js`). So even when routed, the console has no live ledger to read.
4. **No way to serve the UI.** `worker/ops-ui/*` is plain static files; the Worker has no assets binding or text-module rule for them, and the static site is separate. (Now solved inside the module: `ui-assets.js`.)
5. **Auth was test-only.** The original `worker/src/ops/auth.js:5-22` accepted only hard-coded fixture tokens (`fixture-viewer`, `fixture-investigator`, `fixture-operator`) when `OPS_STAFF_FIXTURES === 'test-only'`, with no staff store, no sessions, no revocation. It was correctly never routed, because routing it would have meant either no access or fixture access.
6. **Preview entry (origin 2a911e1, after my base).** `worker/src/preview-entry.js` forwards only `API = ['/account', '/doc', '/redeem', '/verify', '/check', '/fx']` to `index.js`; everything else goes to static assets. `/ops` must be added there too.

## 4. Audit of the existing code (before changes)

Admin route inventory at 79e8a04 (`handler.js:30-56`, all GET, any fixture role):

| Route | Data read (D1 billing) |
|---|---|
| `/ops/overview` | counts/sums over payments, subscriptions, entitlements, refunds, dispute_cases, reconciliation_notices, receipts |
| `/ops/health` | `SELECT 1`, schema_migrations, outbox count, notices count, processing receipts |
| `/ops/account?id=` | one account's payments, subscriptions, entitlements, entitlement_history, notices |
| `/ops/payments` | payments (+ refunds, disputes for the page) |
| `/ops/subscriptions` | subscriptions, lifetime entitlements, subscription_periods, subscription_activity |
| `/ops/refunds` | refunds, refund_reversals, chargebacks, dispute_cases, dispute_events |
| `/ops/receipts` | receipts (state, stage, attempt, lease; not payload_hash) |
| `/ops/reconciliation` | reconciliation_notices |
| `/ops/audit` | entitlement audit_log |

UI pages (`ops-ui/index.html`): Overview, Payments, Subscriptions, Refunds, Receipts, Reconciliation, Audit, Health. No document/agreement data anywhere.

Findings:

| # | Finding | Severity | Fixed? |
|---|---|---|---|
| A1 | No real staff identity; fixture tokens only (`auth.js:5-22`) | High (blocks integration) | Yes: Access JWT + `ops_staff` |
| A2 | Roles existed but were never checked: every role saw every route (`handler.js:38-52`) | High | Yes: per-route permission |
| A3 | Staff token passed in the page URL `?staff=` (`ops.js:1`): leaks via history, logs, referrer | High | Yes: removed; Access cookie/header |
| A4 | Stored XSS: database values inserted into `innerHTML` unescaped (`ops.js:26`, `:38-79`). A hostile `account_id` or reason would run script in a staff session | High | Yes: `esc()`; browser test B3 |
| A5 | No audit of staff activity (who looked at which account) | High | Yes: `ops_audit`, audit-before-data |
| A6 | Unauthenticated answer 401 "Staff sign-in required." reveals the console exists | Medium | Yes: generic 404 identical to unknown routes |
| A7 | No security headers (noindex, framing, CSP) on console responses | Medium | Yes |
| A8 | `/ops/account` lookup needs no reason | Medium | Yes: reason required and audited |
| A9 | Good: read-only, parameterised SQL, page limits, payload hash not selected, safe 503 on DB errors | — | Kept |

## 5. Role and permission matrix

Deny by default: a role has only the permissions listed. Unknown roles have none. Pinned by test R0.

| Permission | support_viewer | support_agent | ops_admin | super_admin |
|---|:-:|:-:|:-:|:-:|
| `self.session` (see own role, sign out) | ✓ | ✓ | ✓ | ✓ |
| `ops.overview.read` (aggregates only) | ✓ | ✓ | ✓ | ✓ |
| `ops.health.read` | ✓ | ✓ | ✓ | ✓ |
| `billing.list.read` (payments, subscriptions, refunds/disputes) | — | ✓ | ✓ | ✓ |
| `billing.account.lookup` (reason required, audited) | — | ✓ | ✓ | ✓ |
| `billing.pipeline.read` (webhook receipts, reconciliation) | — | — | ✓ | ✓ |
| `billing.audit.read` (entitlement audit_log) | — | — | ✓ | ✓ |
| `ops.audit.read` (console audit trail) | — | — | ✓ | ✓ |
| `staff.read` | — | — | — | ✓ |
| `staff.manage` (role change, revoke; confirmation + reason) | — | — | — | ✓ |
| Private agreement/document content | — | — | — | — |

Rules: assignable in-band roles are support_viewer, support_agent, ops_admin only. super_admin is created and removed out of band (D1 statement approved by the owner), so no console session can escalate. Nobody can change or revoke themselves. There is no permission or route for agreement content (test M4).

## 6. Admin route inventory (after changes)

| Method | Path | Permission | Audit action | Notes |
|---|---|---|---|---|
| GET | `/ops/`, `/ops/index.html`, `/ops/ops.css`, `/ops/ops.js` | authenticated staff | — | UI shell; 404 without staff identity |
| GET | `/ops/me` | self.session | self.read | role + permission list |
| GET | `/ops/overview` | ops.overview.read | overview.read | |
| GET | `/ops/health` | ops.health.read | health.read | |
| GET | `/ops/payments` | billing.list.read | payments.list | paged, max 50 |
| GET | `/ops/subscriptions` | billing.list.read | subscriptions.list | paged |
| GET | `/ops/refunds` | billing.list.read | refunds.list | paged |
| GET | `/ops/account?id=&reason=` | billing.account.lookup | account.lookup | reason ≥ 10 chars, stored redacted |
| GET | `/ops/receipts` | billing.pipeline.read | receipts.list | paged |
| GET | `/ops/reconciliation` | billing.pipeline.read | reconciliation.list | paged |
| GET | `/ops/audit` | billing.audit.read | entitlement_audit.list | paged |
| GET | `/ops/ops-audit` | ops.audit.read | ops_audit.list | newest first |
| GET | `/ops/staff` | staff.read | staff.list | id, email, role, active, updatedAt only |
| POST | `/ops/staff/role` | staff.manage | staff.role.change | `{staffId, confirm: staffId, role, reason}`; invalidates the target's sessions |
| POST | `/ops/staff/revoke` | staff.manage | staff.revoke | `{staffId, confirm: staffId, reason}`; `active=0`, sessions invalidated |
| POST | `/ops/session/end` | self.session | session.end | invalidates own sessions, UI then goes to `/cdn-cgi/access/logout` |

Response codes: no or invalid staff identity (including customers, revoked staff, stale sessions) → 404 `{"error":"not found"}`, identical to the Worker's unknown route. Staff without the permission → 403 `Forbidden.` (audited as denied). Wrong method → 405. POST without same-origin `Origin`, JSON content type and `X-Ops-Request: 1` → 403 (CSRF). Billing/audit failure → 503 without internals.

## 7. Audit-event specification

Table `ops_audit` (`worker/src/ops/schema.js`), in D1 `OPS_DB`, separate from billing data and customer KV.

| Column | Content |
|---|---|
| `id` | autoincrement |
| `at` | ISO-8601 UTC time of the request |
| `actor_id`, `actor_role` | staff id and role at the time of the request |
| `action` | from section 6 (e.g. `account.lookup`, `staff.revoke`) |
| `target_type`, `target_id` | `account`/`staff`/`route` and the id (role changes record `id:old->new`) |
| `reason` | staff-supplied reason, control characters stripped, redacted, max 500 |
| `outcome` | `allowed`, `denied` (no permission), `rejected` (failed validation/confirmation) |
| `request_id` | random UUID per request |

Guarantees (each tested): UPDATE and DELETE are refused by triggers (I1). Data routes write the audit row before reading data and return 503 if it cannot be written (I3). Admin changes and their audit rows are written in one D1 batch. Headers, cookies, JWTs, tokens, signing links and response bodies are never written (I2, L4). Unauthenticated requests are not written (to avoid log flooding; Access logs them).

Redaction on every response (`redact.js`): fields whose names match password/token/secret/api key/private key/signing link/payload/hash/authorization/cookie/jwt/otp/session id are dropped; values matching customer session tokens (`v2s.*`), `Bearer …`, JWTs, signing/tokenised links (`/doc/sign|get|pdf`, `?t=`, `?token=`, `?k=`, `?sig=`) and provider secret prefixes are replaced with `[redacted]` (S1–S3).

Revocation: the staff row is read on every request, so `active=0` or a role change applies to the next request (V1, V4–V6, integration V6). Role change, revoke and sign-out set `sessions_valid_after`, so any Access session issued before that is refused until the person signs in again (V5, V7). Access-side session revocation should also be done in Cloudflare for completeness.

Limitation: D1 reads are from the primary by default, so revocation is immediate; if D1 read replication is ever enabled for `OPS_DB`, staff lookups must use a primary-consistent session.

## 8. Integration design (preview only)

```
Cloudflare Access app (preview host, path /ops*)   <- SSO + MFA, staff allow-list
  -> preview-entry.js  (add '/ops' to API list)
    -> index.js         (proposed: if /ops* then routeOps(); null => normal routing)
      -> routeOps()     opsGate(): OPS_CONSOLE=preview-enabled, ENVIRONMENT=preview,
                        host in OPS_ALLOWED_HOSTS and not signedchange.com / signedchange-unlock.*,
                        OPS_ACCESS_TEAM_DOMAIN + OPS_ACCESS_AUD set, OPS_DB bound,
                        OPS_STAFF_FIXTURES unset  -> otherwise null
        -> handleOps()  verify Access JWT -> ops_staff row (active, role, sessions_valid_after)
                        -> per-route permission -> audit -> read-only query -> redact
```

Production safety: the production Worker has none of the `OPS_*` vars, no `ENVIRONMENT=preview` and no `OPS_DB`, so `routeOps` returns null and `/ops/*` produces byte-identical answers to any unknown path (integration test P1 compares status, body and headers for GET, POST, OPTIONS and fixture headers). Nothing is listed in robots/sitemaps; responses carry `X-Robots-Tag: noindex`.

Proposed `worker/src/index.js` diff (also in `docs/V2_PHASE_F_PROPOSED_INDEX_ROUTING.diff`; `git apply --check` passes on 79e8a04):

```diff
@@ -5,6 +5,7 @@ import * as Oauth from './oauth.js';
 import * as FX from './fx.js';
 import * as IDV from './identity.js';
 import * as PP from './paypal-rest.js';
+import { routeOps } from './ops/handler.js';
 const enc = new TextEncoder();
@@ -192,6 +193,13 @@ export default {
     const ip = req.headers.get('CF-Connecting-IP') || 'local';
     const h = cors(env, req);
     if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
+    // Operations Console: preview-only. routeOps returns null unless its gate is open
+    // (OPS_CONSOLE + ENVIRONMENT=preview + allow-listed host + Access config + OPS_DB),
+    // so on production /ops/* falls through to the normal unknown-route answers below.
+    if (url.pathname === '/ops' || url.pathname.startsWith('/ops/')) {
+      const ops = await routeOps(req, env);
+      if (ops) return ops;
+    }
     if (url.pathname === '/ipn' && req.method === 'POST') return handleIpn(req, env);
```

Placed after the OPTIONS line on purpose, so preflights to `/ops/*` look like any other path.

Proposed `worker/src/preview-entry.js` change (origin 2a911e1, Scout's file, not made):

```diff
-const API = ['/account', '/doc', '/redeem', '/verify', '/check', '/fx'];
+const API = ['/account', '/doc', '/redeem', '/verify', '/check', '/fx', '/ops'];
```

Proposed preview wrangler additions (names only, no values committed):

```toml
# preview only (signedchange-v2-preview); ENVIRONMENT = "preview" is already set
OPS_CONSOLE = "preview-enabled"
OPS_ALLOWED_HOSTS = "signedchange-v2-preview.signedchange.workers.dev"
OPS_ACCESS_TEAM_DOMAIN = "<team>.cloudflareaccess.com"
OPS_ACCESS_AUD = "<Access application AUD tag>"
[[d1_databases]]
binding = "OPS_DB"
database_name = "signedchange-v2-preview-ops"
# OPS_BILLING_DB: leave unbound until F-12 is decided (data views then answer 503)
```

## 9. Preview-only integration plan (each step needs the stated approval)

1. Coordinator reviews this report and the module code; Inspector independently reviews `worker/src/ops/*`.
2. Coordinator approves and applies the index.js diff and the preview-entry.js line; applies the migrated `billing-ops.mjs` diff. Run: `node src/ops/tests/ops-access.test.mjs`, `node src/ops/tests/ops-integration.test.mjs`, `node test/billing-ops.mjs`, the preview guard test, and the existing suites.
3. Owner approves Cloudflare resources: create D1 `signedchange-v2-preview-ops`; apply `OPS_SCHEMA` from `worker/src/ops/schema.js`; create a Cloudflare Access application covering the preview host path `/ops*` with an explicit staff allow-list and MFA. (Whether Access can be attached to the workers.dev hostname for this account must be confirmed in the dashboard; if not, a preview custom hostname is needed.)
4. Owner provisions the first super_admin out of band: one `INSERT INTO ops_staff` with the owner's Access email. No fixture or seeded accounts.
5. Owner approves the exact commit and target (`signedchange-v2-preview` only) for deploy.
6. After deploy verify on the preview URL: without Access → Access login/404; with a non-staff Access identity → 404; each role's visible pages and direct-call 403s; account lookup audited; revoke a test staff row and confirm the next request fails; production `https://signedchange.com/ops/` unchanged (404 like any unknown path).
7. Only then decide F-12 (billing data source) and F-11 (agreement metadata view).

## 10. Owner decisions needed

1. Create the preview D1 `OPS_DB` and the Cloudflare Access application (resource changes).
2. Who the first super_admin is (email) and who else gets which role.
3. F-12: the console reads the D1 billing ledger, which the running Worker does not write. Options: (a) keep data views empty/503 on preview; (b) a preview-only billing D1 with fake data for demonstration; (c) a later phase that wires the D1 ledger (payment boundary, separate approval) or rewrites queries against KV. No production payment data should ever be bound to the preview.
4. F-11: whether support should see agreement metadata (status, timestamps, party count; never content or signing links). Not built.

## 11. Tests (local only; exact commands and results)

Run from `/workspace/sc-admin/worker` after `npm ci`. Node v24.22.1, Miniflare 3, esbuild. All data is fake; outbound fetches are stubbed.

| Command | Result | What it covers |
|---|---|---|
| `node src/ops/tests/ops-access.test.mjs` | **108/108 PASS** | unauthenticated (U1), customer session/bearer/legacy tokens (U2), customerIsStaff (U3), customer email (U4), inactive (U5), unknown role (U6), golden matrix (R0), 4 roles × 12 GET routes (48 R checks), UI shell + headers, denial audit (A1), read-only/405/unknown/no-content routes (M1–M4), account lookup reason + audit + redaction (L1–L4), response redaction (S1–S4), confirmed actions (C1–C9), revocation and session invalidation (V1–V7), audit immutability, no secrets, fail-closed (I1–I4), fixture lockout (F1–F2), gate (G1–G5), Access JWT (J1–J10), UI asset sync + escaping (UI1–UI2) |
| `node src/ops/tests/ops-integration.test.mjs` | **12/12 PASS** | Applies the proposed index.js diff to a temp copy, bundles the whole Worker, Miniflare: production config `/ops/*` identical to unknown paths (P1–P3), preview config with Access JWT, real customer key from `/account/new` refused, role 403, deactivation, audit (V1–V8), fixtures-on-preview stays closed (F1) |
| `node src/ops/tests/ops-browser-server.mjs` + `python3 src/ops/tests/ops-browser-check.py /workspace/sc-admin-out/screens` | **14/14 PASS** | Playwright + Google Chrome against the integrated Worker on 127.0.0.1 (Access simulated by a locally signed JWT header): 404 without identity, each role desktop + mobile, no console errors, no off-origin requests, XSS payload rendered as text, account lookup, viewer's direct call to a hidden endpoint gets 403, console audit view, navigation matches the matrix. 13 screenshots |
| `node test/billing-ops.mjs` (repo file, unchanged) | **FAILS**: 0 pass, 6 FAIL, then TypeError at test 7 | Expected: it uses the removed fixture tokens and the 401 answer |
| same test with `docs/V2_PHASE_F_PROPOSED_BILLING_OPS_TEST.diff` applied in a temp copy | **22/22 PASS** (an earlier run: 21/22, test 22 Chrome screenshot timed out) | The original 22 billing-ops behaviours under the new roles |
| Baseline before my changes: `node test/billing-ops.mjs` at 79e8a04 | 21/22 (test 22: Chrome exited 21) | For comparison; test 22 is environment-dependent |

Mutation checks (to show the tests can fail): disabling the per-route permission check made 20 tests fail (88/108); removing the `sessions_valid_after` check made V5 and V7 fail. Both restored.

Not run: the other suites in `worker/test/` (`index.js` is unchanged in the repo); the preview guard test from 2a911e1 (not in my base).

Logs: `/workspace/sc-admin-out/ops-access.log`, `ops-integration.log`, `billing-ops-repo-unmodified.log`, `billing-ops-migrated.log`. Screenshots: `/workspace/sc-admin-out/screens/`.

## 12. Files changed (working tree, uncommitted)

Modified: `worker/src/ops/auth.js`, `worker/src/ops/handler.js`, `worker/ops-ui/index.html`, `worker/ops-ui/ops.js`.
New: `worker/src/ops/roles.js`, `audit.js`, `redact.js`, `schema.js`, `staff.js`, `ui-assets.js` (generated), `worker/ops-ui/build-assets.mjs`, `worker/src/ops/tests/ops-access.test.mjs`, `ops-integration.test.mjs`, `ops-browser-server.mjs`, `ops-browser-check.py`, `docs/V2_PHASE_F_OPERATIONS_CONSOLE_REPORT.md` (+ PDF), `docs/V2_PHASE_F_PROPOSED_INDEX_ROUTING.diff`, `docs/V2_PHASE_F_PROPOSED_BILLING_OPS_TEST.diff`.
Unchanged: `worker/src/ops/queries.js`, `worker/ops-ui/ops.css`, `worker/src/index.js`, everything in `worker/src/billing/`, payment code, tests outside `src/ops/tests/`.

## 13. Limitations

- Everything is local. Nothing is integrated in the repository, deployed or verified on the preview.
- The Access JWT path is tested with locally generated RSA keys and a stubbed certs endpoint, not against a real Cloudflare Access team.
- Tests live in `worker/src/ops/tests/` because of file ownership; the coordinator may move them to `worker/test/`. They are not bundled into the Worker (nothing imports them).
- `ui-assets.js` is generated; edit `ops-ui/*` then run `node ops-ui/build-assets.mjs` (test UI1 catches drift).
- No in-Worker rate limit for `/ops/*`.
- The base was `79e8a04`; origin has since moved to `2a911e1` (adds the preview guard files only; no overlap with `worker/src/ops`, `worker/ops-ui` or `worker/src/index.js`).
