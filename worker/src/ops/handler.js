// Operations Console request handling: deny by default.
//   routeOps(req, env)            -> the only entry index.js should call (gated, preview only)
//   handleOps(req, env, db, deps) -> authentication + per-route authorisation + audit
import { authenticateStaff, opsGate } from './auth.js';
import { auditStatement, readOpsAudit } from './audit.js';
import { PERMISSIONS as P, ROLES, can } from './roles.js';
import { redact, cleanReason } from './redact.js';
import { accountSearch, audit, health, ledger, overview, pageParams, receipts, reconciliation, refundsAndDisputes, subscriptions } from './queries.js';
import { changeRole, endOwnSessions, listStaff, revokeStaff } from './staff.js';
import { OPS_ASSETS } from './ui-assets.js';
import { agreementMeta, agreementIdOk } from './agreement-meta.js';

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

// Identical to the main Worker's unknown-route answer, so /ops/ is not discoverable.
export function notFound() {
  return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: { 'Vary': 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' } });
}

function json(body, status) {
  return new Response(JSON.stringify(redact(body)), { status, headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json' } });
}

// route -> { method, permission, audit action }. Anything not listed is 404.
export const ROUTES = Object.freeze({
  'me': { method: 'GET', permission: P.SELF_SESSION, action: 'self.read' },
  'overview': { method: 'GET', permission: P.OVERVIEW_READ, action: 'overview.read' },
  'health': { method: 'GET', permission: P.HEALTH_READ, action: 'health.read' },
  'payments': { method: 'GET', permission: P.BILLING_LIST_READ, action: 'payments.list', paged: true },
  'subscriptions': { method: 'GET', permission: P.BILLING_LIST_READ, action: 'subscriptions.list', paged: true },
  'refunds': { method: 'GET', permission: P.BILLING_LIST_READ, action: 'refunds.list', paged: true },
  'account': { method: 'GET', permission: P.ACCOUNT_LOOKUP, action: 'account.lookup' },
  'receipts': { method: 'GET', permission: P.PIPELINE_READ, action: 'receipts.list', paged: true },
  'reconciliation': { method: 'GET', permission: P.PIPELINE_READ, action: 'reconciliation.list', paged: true },
  'audit': { method: 'GET', permission: P.ENTITLEMENT_AUDIT_READ, action: 'entitlement_audit.list', paged: true },
  'ops-audit': { method: 'GET', permission: P.OPS_AUDIT_READ, action: 'ops_audit.list', paged: true },
  'staff': { method: 'GET', permission: P.STAFF_READ, action: 'staff.list' },
  'agreement-status': { method: 'GET', permission: P.AGREEMENT_META_READ, action: 'agreement.meta.read' },
  'staff/role': { method: 'POST', permission: P.STAFF_MANAGE, action: 'staff.role.change', confirmed: true },
  'staff/revoke': { method: 'POST', permission: P.STAFF_MANAGE, action: 'staff.revoke', confirmed: true },
  'session/end': { method: 'POST', permission: P.SELF_SESSION, action: 'session.end' },
});

const STATIC = { '': 'index.html', 'index.html': 'index.html', 'ops.css': 'ops.css', 'ops.js': 'ops.js' };

function defaultDeps(env, deps) {
  return {
    opsDb: deps.opsDb ?? env.OPS_DB ?? null,
    docs: deps.docs ?? env.PAYMENTS ?? null,
    // R7: on the preview no billing data is ever read or shown (payments are disabled there).
    paymentsDisabled: deps.paymentsDisabled === true || (env && env.ENVIRONMENT === 'preview'),
    fetch: deps.fetch ?? ((...a) => fetch(...a)),
    now: deps.now ?? (() => Date.now()),
  };
}

// POSTs must be same-origin JSON with the console's custom header (CSRF defence).
function postAllowed(req) {
  const origin = req.headers.get('Origin');
  const self = new URL(req.url).origin;
  return origin === self && (req.headers.get('Content-Type') || '').startsWith('application/json') && req.headers.get('X-Ops-Request') === '1';
}

export async function handleOps(req, env, db, deps = {}) {
  const d = defaultDeps(env || {}, deps);
  const url = new URL(req.url);
  if (url.pathname !== '/ops' && !url.pathname.startsWith('/ops/')) return notFound();
  let staff = null;
  try { staff = await authenticateStaff(req, env || {}, d.opsDb, d); } catch { staff = null; }
  if (!staff) return notFound(); // unauthenticated, customers, revoked staff: indistinguishable from an unknown route

  const route = url.pathname === '/ops' ? '' : url.pathname.slice(5);
  const ctx = { now: d.now(), requestId: crypto.randomUUID() };
  const record = (action, outcome, extra = {}) => auditStatement(d.opsDb, { now: ctx.now, actorId: staff.id, actorRole: staff.role, action, outcome, requestId: ctx.requestId, ...extra }).run();

  if (Object.prototype.hasOwnProperty.call(STATIC, route)) {
    if (req.method !== 'GET') return json({ ok: false, error: 'Method not allowed.' }, 405);
    const asset = OPS_ASSETS[STATIC[route]];
    return new Response(asset.body, { status: 200, headers: { ...SECURITY_HEADERS, 'Content-Type': asset.type } });
  }

  const spec = Object.prototype.hasOwnProperty.call(ROUTES, route) ? ROUTES[route] : null;
  if (!spec) return json({ ok: false, error: 'Not found.' }, 404);
  if (!can(staff.role, spec.permission)) {
    try { await record(spec.action, 'denied', { targetType: 'route', targetId: route }); } catch { /* denial stands even if audit fails */ }
    return json({ ok: false, error: 'Forbidden.' }, 403);
  }
  if (req.method !== spec.method) return json({ ok: false, error: spec.method === 'GET' ? 'Read only.' : 'Method not allowed.' }, 405);
  if (spec.method === 'POST' && !postAllowed(req)) return json({ ok: false, error: 'Request rejected.' }, 403);

  try {
    if (spec.method === 'POST') {
      let body = {};
      if (route !== 'session/end') { try { body = await req.json(); } catch { return json({ ok: false, error: 'A JSON body is required.' }, 400); } }
      const result = route === 'staff/role' ? await changeRole(d.opsDb, staff, body, ctx)
        : route === 'staff/revoke' ? await revokeStaff(d.opsDb, staff, body, ctx)
        : await endOwnSessions(d.opsDb, staff, ctx);
      if (result.status !== 200) await record(spec.action, 'rejected', { targetType: 'staff', targetId: typeof body.staffId === 'string' ? body.staffId : null, reason: body.reason });
      return json(result.body, result.status);
    }

    let page = null;
    if (spec.paged) { page = pageParams(url); if (!page) return json({ ok: false, error: 'Invalid page.' }, 400); }
    let targetType = null, targetId = null, reason = null;
    if (route === 'account') {
      targetType = 'account'; targetId = url.searchParams.get('id') || '';
      reason = cleanReason(url.searchParams.get('reason') || '');
      if (!targetId || targetId.length > 80) return json({ ok: false, error: 'Account id required.' }, 400);
      if (reason.length < 10) return json({ ok: false, error: 'A reason of at least 10 characters is required.' }, 400);
    }
    if (route === 'agreement-status') {
      targetType = 'agreement'; targetId = url.searchParams.get('id') || '';
      reason = cleanReason(url.searchParams.get('reason') || '');
      if (!agreementIdOk(targetId)) return json({ ok: false, error: 'Agreement id required.' }, 400);
      if (reason.length < 10) return json({ ok: false, error: 'A reason of at least 10 characters is required.' }, 400);
    }
    const BILLING_ROUTES = ['overview', 'health', 'payments', 'subscriptions', 'refunds', 'account', 'receipts', 'reconciliation', 'audit'];
    // Audit first; if the audit row cannot be written, no data is returned (fail closed).
    await record(spec.action, 'allowed', { targetType, targetId, reason });

    let data;
    if (d.paymentsDisabled && BILLING_ROUTES.includes(route)) {
      return json({ ok: true, role: staff.role, paymentsDisabled: true, message: 'Payments are disabled in this preview. No billing records are read or shown.' }, 200);
    }
    if (route === 'agreement-status') {
      const meta = await agreementMeta(d.docs, targetId);
      return meta ? json({ ok: true, role: staff.role, agreement: meta }, 200) : json({ ok: false, error: 'No agreement with this id.' }, 404);
    }
    if (route === 'me') data = { id: staff.id, permissions: ROLES[staff.role] };
    else if (route === 'overview') data = await overview(db);
    else if (route === 'health') data = await health(db);
    else if (route === 'payments') data = await ledger(db, page, url.searchParams.get('status'));
    else if (route === 'subscriptions') data = await subscriptions(db, page);
    else if (route === 'refunds') data = await refundsAndDisputes(db, page);
    else if (route === 'account') data = await accountSearch(db, targetId);
    else if (route === 'receipts') data = await receipts(db, page);
    else if (route === 'reconciliation') data = await reconciliation(db, page);
    else if (route === 'audit') data = await audit(db, page);
    else if (route === 'ops-audit') data = await readOpsAudit(d.opsDb, page);
    else if (route === 'staff') data = await listStaff(d.opsDb);
    return json({ ok: true, role: staff.role, ...data }, 200);
  } catch {
    return json({ ok: false, error: 'Billing records are unavailable.' }, 503);
  }
}

// The single entry point for worker/src/index.js. Returns null when the gate is
// closed, so index.js continues its normal routing and /ops/* behaves exactly like
// any unknown path (same status, body and headers). The gate is closed unless every
// condition holds: OPS_CONSOLE flag, ENVIRONMENT=preview, allow-listed non-production
// host, Cloudflare Access config, OPS_DB binding, and no fixture setting.
export async function routeOps(req, env, deps = {}) {
  if (!opsGate(req, env)) return null;
  return handleOps(req, env, env.OPS_BILLING_DB || null, { fetch: deps.fetch });
}
