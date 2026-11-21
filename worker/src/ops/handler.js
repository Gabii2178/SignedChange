import { staffFromRequest } from './auth.js';
import { accountSearch, audit, health, ledger, overview, pageParams, receipts, reconciliation, refundsAndDisputes, subscriptions } from './queries.js';

function json(body, status) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

export async function handleOps(req, env, db) {
  const url = new URL(req.url);
  if (!url.pathname.startsWith('/ops/')) return json({ ok: false, error: 'Not found.' }, 404);
  const staff = staffFromRequest(req, env);
  if (!staff) return json({ ok: false, error: 'Staff sign-in required.' }, 401);
  if (req.method !== 'GET') return json({ ok: false, error: 'Read only.' }, 405);
  const route = url.pathname.slice(5);
  try {
    if (route === 'overview') return json({ ok: true, role: staff.role, ...await overview(db) }, 200);
    if (route === 'health') return json({ ok: true, role: staff.role, ...await health(db) }, 200);
    if (route === 'account') {
      const found = await accountSearch(db, url.searchParams.get('id') || '');
      if (!found) return json({ ok: false, error: 'Account id required.' }, 400);
      return json({ ok: true, role: staff.role, ...found }, 200);
    }
    const page = pageParams(url);
    if (!page) return json({ ok: false, error: 'Invalid page.' }, 400);
    if (route === 'payments') return json({ ok: true, role: staff.role, ...await ledger(db, page, url.searchParams.get('status')) }, 200);
    if (route === 'subscriptions') return json({ ok: true, role: staff.role, ...await subscriptions(db, page) }, 200);
    if (route === 'refunds') return json({ ok: true, role: staff.role, ...await refundsAndDisputes(db, page) }, 200);
    if (route === 'receipts') return json({ ok: true, role: staff.role, ...await receipts(db, page) }, 200);
    if (route === 'reconciliation') return json({ ok: true, role: staff.role, ...await reconciliation(db, page) }, 200);
    if (route === 'audit') return json({ ok: true, role: staff.role, ...await audit(db, page) }, 200);
    return json({ ok: false, error: 'Not found.' }, 404);
  } catch {
    return json({ ok: false, error: 'Billing records are unavailable.' }, 503);
  }
}
