// Phase F access-control tests for the Operations Console.
// Run from worker/: node src/ops/tests/ops-access.test.mjs
// Local only: Miniflare D1 with fake rows. No network, no real payment or production resources.
import esbuild from 'esbuild';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Miniflare } from 'miniflare';

const workerDir = new URL('../../../', import.meta.url).pathname;
const bundled = await esbuild.build({
  stdin: {
    contents: `
      export { handleOps, routeOps, ROUTES } from './src/ops/handler.js';
      export { customerIsStaff, fixturesAllowed, opsGate, clearAccessKeyCache } from './src/ops/auth.js';
      export { ROLES, PERMISSIONS, can } from './src/ops/roles.js';
      export { redact, cleanReason } from './src/ops/redact.js';
      export { applyOpsSchema } from './src/ops/schema.js';
      export { OPS_ASSETS } from './src/ops/ui-assets.js';
      export { applyMigration } from './src/billing/d1-repo.js';
    `,
    resolveDir: workerDir, sourcefile: 'ops-access-entry.js', loader: 'js',
  },
  bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent',
});
const bundleFile = join(mkdtempSync(join(tmpdir(), 'sc-ops-access-')), 'ops.mjs');
writeFileSync(bundleFile, bundled.outputFiles[0].text);
const M = await import(pathToFileURL(bundleFile).href);
const { render } = await import(pathToFileURL(join(workerDir, 'ops-ui/build-assets.mjs')).href);

const results = [];
const t = (name, ok) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name); };

// ---- databases (billing schema from the repo migrations; ops schema from src/ops/schema.js)
const sql = readdirSync(join(workerDir, 'migrations')).filter(n => n.endsWith('.sql')).sort().map(n => readFileSync(join(workerDir, 'migrations', n), 'utf8')).join('\n');
const mf = new Miniflare({ modules: true, script: 'export default { async fetch() { return new Response("ok") } }', kvNamespaces: ['DOCS'], d1Databases: { BILLING: 'b', OPS_DB: 'o' }, d1Persist: mkdtempSync(join(tmpdir(), 'sc-ops-d1-')) });
const billing = await mf.getD1Database('BILLING');
const opsDb = await mf.getD1Database('OPS_DB');
await M.applyMigration(billing, sql);
await M.applyOpsSchema(opsDb);

await billing.prepare(`INSERT INTO payments (provider, provider_payment_id, account_id, amount_cents, refunded_cents, currency, status, subscription_id, created_at, updated_at) VALUES
  ('fake','pay-1','acct-1',500,0,'USD','succeeded',NULL,'2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z'),
  ('fake','pay-2','acct-2',4900,0,'USD','succeeded',NULL,'2026-01-02T00:00:00.000Z','2026-01-02T00:00:00.000Z')`).run();
await billing.prepare(`INSERT INTO entitlements (account_id, source, source_id, offer_code, active_until, revoked_at, reason, updated_at) VALUES
  ('acct-1','payment','pay-1','pro-monthly',1,NULL,'see https://signedchange.com/doc/sign?id=d1&t=SECRETSIGNTOKEN and Bearer v2s.abcdefghijklmnopqrstu.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH','2026-01-01T00:00:00.000Z')`).run();
await billing.prepare(`INSERT INTO receipts (provider, event_id, payload_hash, state, stage, attempt_id, lease_until, result_code, created_at, updated_at) VALUES
  ('fake','evt-1','whsec-do-not-show','accepted','final','a1',0,'accepted','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`).run();
await billing.prepare(`INSERT INTO audit_log (account_id, action, source, source_id, reason, event_id, at) VALUES ('acct-1','grant','payment','pay-1','pro','evt-1','2026-01-01T00:00:00.000Z')`).run();

const now = Date.now();
const iso = new Date(now).toISOString();
const STAFF = [
  ['st-viewer', 'viewer@staff.test', 'support_viewer'],
  ['st-agent', 'agent@staff.test', 'support_agent'],
  ['st-ops', 'ops@staff.test', 'ops_admin'],
  ['st-super', 'super@staff.test', 'super_admin'],
  ['st-super2', 'super2@staff.test', 'super_admin'],
  ['st-agent2', 'agent2@staff.test', 'support_agent'],
  ['st-ops2', 'ops2@staff.test', 'ops_admin'],
  ['st-bogus', 'bogus@staff.test', 'root'],
];
for (const [id, email, role] of STAFF) await opsDb.prepare('INSERT INTO ops_staff (id, email, role, active, sessions_valid_after, created_at, updated_at) VALUES (?, ?, ?, 1, 0, ?, ?)').bind(id, email, role, iso, iso).run();
await opsDb.prepare("INSERT INTO ops_staff (id, email, role, active, sessions_valid_after, created_at, updated_at) VALUES ('st-off','off@staff.test','ops_admin',0,0,?,?)").bind(iso, iso).run();

// R7 agreement metadata fixture: a stored agreement whose CONTENT must never reach the console.
const docsKv = await mf.getKVNamespace('DOCS');
const AG_ID = 'agr0000000000000000001';
const SECRET_BITS = ['Confidential kitchen valve wording', 'Ada Lovelace Ltd', 'ada@example.com', 'bob@example.com', 'Bobby Tables', '1234.56', 'data:image/png;base64,SIGNATURE', 'SIGNHASH0123456789abcdef', 'tokenhash-secret-xyz'];
await docsKv.put('doc:' + AG_ID, JSON.stringify({ id: AG_ID, v: 3, version: 2, status: 'pending', mode: 'remote', created: '2026-11-30T10:00:00.000Z', sentAt: '2026-11-30T10:05:00.000Z', signExp: Date.parse('2026-12-07T10:05:00.000Z'),
  fields: { title: SECRET_BITS[0], biz: SECRET_BITS[1], contact: SECRET_BITS[2], clientContact: SECRET_BITS[3], client: SECRET_BITS[4], price: SECRET_BITS[5], desc: SECRET_BITS[0] }, creatorSig: SECRET_BITS[6], hash: SECRET_BITS[7], signHash: SECRET_BITS[8], atts: [{ hash: 'h1', type: 'image/png' }] }));
await docsKv.put('invite:' + AG_ID + ':k1', JSON.stringify({ to: SECRET_BITS[3], tokenHash: SECRET_BITS[8], at: '2026-11-30T10:06:00.000Z', ok: false, transport: 'none', error: 'not-configured' }));
const env = { OPS_STAFF_FIXTURES: 'test-only' };
const deps = { opsDb, docs: docsKv };
const ORIGIN = 'http://ops.local';
async function call(path, { who, method = 'GET', headers = {}, body, iat, e = env, d = deps, db = billing } = {}) {
  const h = { ...headers };
  if (who) h['X-Ops-Fixture-Identity'] = who;
  if (iat != null) h['X-Ops-Fixture-Iat'] = String(iat);
  const res = await M.handleOps(new Request(ORIGIN + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), e, db, d);
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, body: json, text, headers: res.headers };
}
const postHeaders = { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Ops-Request': '1' };
const isNotFound = r => r.status === 404 && r.text === '{"error":"not found"}';
const auditRows = async () => (await opsDb.prepare('SELECT * FROM ops_audit ORDER BY id').all()).results;

// ---- 1. unauthenticated and customers
const GET_ROUTES = Object.entries(M.ROUTES).filter(([, s]) => s.method === 'GET').map(([r]) => r);
const POST_ROUTES = Object.entries(M.ROUTES).filter(([, s]) => s.method === 'POST').map(([r]) => r);
let allAnon = true;
for (const r of ['', 'index.html', 'ops.js', ...GET_ROUTES]) allAnon = allAnon && isNotFound(await call('/ops/' + r));
for (const r of POST_ROUTES) allAnon = allAnon && isNotFound(await call('/ops/' + r, { method: 'POST', headers: postHeaders, body: {} }));
t('U1 unauthenticated: every console path and the UI shell answer the generic 404', allAnon);
const custA = await call('/ops/overview', { headers: { Authorization: 'Bearer v2s.abcdefghijklmnopqrstu.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH' } });
const custB = await call('/ops/overview', { headers: { Authorization: 'Bearer acct-1.secret-key-value' } });
const legacy = await call('/ops/overview', { headers: { Authorization: 'Staff fixture-operator' } });
t('U2 customer session / bearer key / legacy fixture token get the generic 404', isNotFound(custA) && isNotFound(custB) && isNotFound(legacy));
t('U3 customerIsStaff is always false', M.customerIsStaff({ id: 'acct-1' }) === false);
t('U4 unknown email (customer address) gets the generic 404', isNotFound(await call('/ops/overview', { who: 'customer@example.com' })));
t('U5 inactive staff gets the generic 404', isNotFound(await call('/ops/me', { who: 'off@staff.test' })));
t('U6 staff row with an unknown role gets the generic 404', isNotFound(await call('/ops/me', { who: 'bogus@staff.test' })));

// ---- 2. role matrix: golden copy of the documented matrix, then every role x every GET route
const GOLDEN = {
  support_viewer: ['self.session', 'ops.overview.read', 'ops.health.read'],
  support_agent: ['self.session', 'ops.overview.read', 'ops.health.read', 'billing.list.read', 'billing.account.lookup', 'agreement.meta.read'],
  ops_admin: ['self.session', 'ops.overview.read', 'ops.health.read', 'billing.list.read', 'billing.account.lookup', 'billing.pipeline.read', 'billing.audit.read', 'ops.audit.read', 'agreement.meta.read'],
  super_admin: ['self.session', 'ops.overview.read', 'ops.health.read', 'billing.list.read', 'billing.account.lookup', 'billing.pipeline.read', 'billing.audit.read', 'ops.audit.read', 'staff.read', 'staff.manage', 'agreement.meta.read'],
};
t('R0 role/permission matrix matches the documented matrix exactly', JSON.stringify(Object.fromEntries(Object.entries(M.ROLES).map(([k, v]) => [k, [...v]]))) === JSON.stringify(GOLDEN));
const ROLE_WHO = { support_viewer: 'viewer@staff.test', support_agent: 'agent@staff.test', ops_admin: 'ops@staff.test', super_admin: 'super@staff.test' };
const query = r => r === 'account' ? '?id=acct-1&reason=' + encodeURIComponent('Customer ticket 1234 billing question') : r === 'agreement-status' ? '?id=' + AG_ID + '&reason=' + encodeURIComponent('Customer ticket 5678 signing link question') : '';
for (const [role, who] of Object.entries(ROLE_WHO)) {
  for (const r of GET_ROUTES) {
    const expected = M.can(role, M.ROUTES[r].permission) ? 200 : 403;
    const res = await call('/ops/' + r + query(r), { who });
    t(`R ${role} GET /ops/${r} -> ${expected}`, res.status === expected && (expected === 200 ? res.body.ok === true && res.body.role === role : res.body.error === 'Forbidden.'));
  }
}
t('R ui shell served to authenticated staff with security headers', await (async () => {
  const r = await call('/ops/', { who: 'viewer@staff.test' });
  return r.status === 200 && r.text.includes('SignedChange operations') && r.headers.get('X-Robots-Tag').includes('noindex') && r.headers.get('Cache-Control') === 'no-store' && r.headers.get('Content-Security-Policy').includes("frame-ancestors 'none'");
})());
const denied = (await auditRows()).filter(r => r.outcome === 'denied');
t('A1 every 403 was audited as denied with actor and route', denied.length > 0 && denied.every(r => r.actor_id && r.actor_role && r.target_type === 'route' && r.target_id));

// ---- 3. read-only data routes and method checks
const before = await billing.prepare('SELECT COUNT(*) AS n FROM payments').first();
const p1 = await call('/ops/payments', { who: 'super@staff.test', method: 'POST', headers: postHeaders, body: {} });
const after = await billing.prepare('SELECT COUNT(*) AS n FROM payments').first();
t('M1 POST to a read route is 405 and billing rows are unchanged', p1.status === 405 && before.n === after.n);
t('M2 GET to an admin action is 405', (await call('/ops/staff/revoke', { who: 'super@staff.test' })).status === 405);
t('M3 unknown console route for staff is 404', (await call('/ops/export-everything', { who: 'super@staff.test' })).status === 404);
t('M4 the only agreement route is the metadata route; no route or permission names document content, PDFs or signing', Object.keys(M.ROUTES).filter(r => /doc|agreement|content|pdf|sign/.test(r)).join() === 'agreement-status' && M.ROUTES['agreement-status'].permission === 'agreement.meta.read' && !Object.values(M.PERMISSIONS).some(p => /doc|content|pdf|sign/.test(p)));
// ---- R7 agreement metadata: minimal, allow-listed, audited, reason required
{
  const r = await call('/ops/agreement-status' + query('agreement-status'), { who: 'agent@staff.test' });
  const a = r.body && r.body.agreement;
  const KEYS = ['id', 'status', 'mode', 'format', 'version', 'createdAt', 'sentAt', 'linkExpiresAt', 'signedAt', 'declinedAt', 'cancelledAt', 'attachmentCount', 'invitationDeliveries'];
  t('AG1 support_agent gets agreement metadata with exactly the allow-listed keys', r.status === 200 && a && JSON.stringify(Object.keys(a)) === JSON.stringify(KEYS) && a.status === 'pending' && a.version === 2 && a.attachmentCount === 1 && a.linkExpiresAt === '2026-12-07T10:05:00.000Z');
  t('AG2 no agreement content, party name, contact, price, signature, hash or token appears in the response', SECRET_BITS.every(x => !r.text.includes(x)) && !/title|desc|fields|creatorSig|signHash|tokenHash|"to"/.test(r.text));
  t('AG3 delivery state is shown without the recipient address', a.invitationDeliveries.length === 1 && a.invitationDeliveries[0].accepted === false && a.invitationDeliveries[0].transport === 'none' && a.invitationDeliveries[0].error === 'not-configured' && !('to' in a.invitationDeliveries[0]));
  t('AG4 support_viewer is refused agreement metadata (403)', (await call('/ops/agreement-status' + query('agreement-status'), { who: 'viewer@staff.test' })).status === 403);
  t('AG5 a reason of at least 10 characters is required (400)', (await call('/ops/agreement-status?id=' + AG_ID + '&reason=short', { who: 'agent@staff.test' })).status === 400);
  t('AG6 malformed id is 400, unknown id is 404', (await call('/ops/agreement-status?id=../x&reason=' + encodeURIComponent('long enough reason'), { who: 'agent@staff.test' })).status === 400 && (await call('/ops/agreement-status?id=agr0000000000000000099&reason=' + encodeURIComponent('long enough reason'), { who: 'agent@staff.test' })).status === 404);
  const rows = (await auditRows()).filter(x => x.action === 'agreement.meta.read' && x.outcome === 'allowed');
  t('AG7 every agreement metadata read is audited with target and reason', rows.length >= 1 && rows.every(x => x.target_type === 'agreement' && x.target_id && x.reason && x.reason.length >= 10));
  t('AG8 the stored agreement is unchanged by console reads', JSON.parse(await docsKv.get('doc:' + AG_ID)).fields.title === SECRET_BITS[0]);
}
// ---- R7 preview billing: payments disabled, billing DB never read
{
  const trap = new Proxy({}, { get() { throw new Error('billing DB must not be touched'); } });
  let allDisabled = true;
  for (const r of ['overview', 'health', 'payments', 'subscriptions', 'refunds', 'account', 'receipts', 'reconciliation', 'audit']) {
    const res = await call('/ops/' + r + query(r) + (M.ROUTES[r].paged ? (query(r) ? '&' : '?') + 'limit=5&offset=0' : ''), { who: 'super@staff.test', db: trap, d: { ...deps, paymentsDisabled: true } });
    allDisabled = allDisabled && res.status === 200 && res.body.paymentsDisabled === true && /Payments are disabled in this preview/.test(res.body.message) && !('payments' in res.body) && !('paymentTotal' in res.body);
  }
  t('PD1 with payments disabled every billing route says so and never reads the billing DB', allDisabled);
  t('PD2 the console UI renders the payments-disabled notice instead of tables', /paymentsDisabled/.test(readFileSync(join(workerDir, 'ops-ui/ops.js'), 'utf8')) && /payments-disabled/.test(readFileSync(join(workerDir, 'ops-ui/ops.js'), 'utf8')));
}

// ---- 4. account lookup requires a reason and is audited
t('L1 account lookup without a reason is 400', (await call('/ops/account?id=acct-1', { who: 'agent@staff.test' })).status === 400);
t('L2 account lookup with a short reason is 400', (await call('/ops/account?id=acct-1&reason=short', { who: 'agent@staff.test' })).status === 400);
const look = await call('/ops/account?id=acct-1&reason=' + encodeURIComponent('Ticket 77 refund question https://signedchange.com/doc/sign?t=LEAKME'), { who: 'agent@staff.test' });
const lookRow = (await auditRows()).filter(r => r.action === 'account.lookup').pop();
t('L3 lookup returns the account and is audited with who/target/reason/time', look.status === 200 && look.body.payments.length === 1 && lookRow.actor_id === 'st-agent' && lookRow.target_type === 'account' && lookRow.target_id === 'acct-1' && lookRow.reason.startsWith('Ticket 77') && !!Date.parse(lookRow.at));
t('L4 signing link in a reason is redacted before it is stored', !lookRow.reason.includes('LEAKME') && lookRow.reason.includes('[redacted]'));

// ---- 5. redaction of secrets in responses
const ent = look.text;
t('S1 signing links and customer session tokens in billing rows are redacted in responses', !ent.includes('SECRETSIGNTOKEN') && !ent.includes('v2s.abcdefghijklmnopqrstu') && ent.includes('[redacted]'));
const rec = await call('/ops/receipts', { who: 'ops@staff.test' });
t('S2 webhook payload hash never returned', rec.status === 200 && !rec.text.includes('whsec-do-not-show') && !rec.text.includes('payload'));
const red = M.redact({ password: 'p', token: 't', sessionKey: 'k', nested: { api_key: 'x', note: 'Bearer abc.def', jwt: 'eyJ', ok: 'fine' }, link: 'https://x.test/doc/get?id=1&t=zzz' });
t('S3 redact() drops secret fields and masks secret values', JSON.stringify(red) === JSON.stringify({ nested: { note: '[redacted]', ok: 'fine' }, link: '[redacted]' }));
t('S4 staff list returns no secrets', await (async () => { const r = await call('/ops/staff', { who: 'super@staff.test' }); return r.status === 200 && r.body.staff.every(s => Object.keys(s).sort().join() === 'active,email,id,role,updatedAt'); })());

// ---- 6. confirmed admin actions
const act = (path, who, body, headers = postHeaders) => call(path, { who, method: 'POST', headers, body });
t('C1 ops_admin cannot manage staff (403, audited)', (await act('/ops/staff/revoke', 'ops@staff.test', { staffId: 'st-agent2', confirm: 'st-agent2', reason: 'Leaving the company today' })).status === 403
  && (await auditRows()).some(r => r.actor_id === 'st-ops' && r.action === 'staff.revoke' && r.outcome === 'denied'));
t('C2 missing confirmation is 400', (await act('/ops/staff/revoke', 'super@staff.test', { staffId: 'st-agent2', reason: 'Leaving the company today' })).status === 400);
t('C3 mismatched confirmation is 400', (await act('/ops/staff/revoke', 'super@staff.test', { staffId: 'st-agent2', confirm: 'st-agent', reason: 'Leaving the company today' })).status === 400);
t('C4 short reason is 400', (await act('/ops/staff/revoke', 'super@staff.test', { staffId: 'st-agent2', confirm: 'st-agent2', reason: 'bye' })).status === 400);
t('C5 cannot act on yourself', (await act('/ops/staff/revoke', 'super@staff.test', { staffId: 'st-super', confirm: 'st-super', reason: 'Testing self revoke path' })).status === 403);
t('C6 cannot revoke or re-role a super_admin in band', (await act('/ops/staff/revoke', 'super@staff.test', { staffId: 'st-super2', confirm: 'st-super2', reason: 'Testing super admin guard' })).status === 403
  && (await act('/ops/staff/role', 'super@staff.test', { staffId: 'st-super2', confirm: 'st-super2', role: 'support_viewer', reason: 'Testing super admin guard' })).status === 403);
t('C7 cannot grant super_admin in band', (await act('/ops/staff/role', 'super@staff.test', { staffId: 'st-ops2', confirm: 'st-ops2', role: 'super_admin', reason: 'Escalation attempt test' })).status === 400);
t('C8 cross-site POST (no Origin / custom header) is rejected', (await act('/ops/staff/revoke', 'super@staff.test', { staffId: 'st-agent2', confirm: 'st-agent2', reason: 'Leaving the company today' }, { 'Content-Type': 'application/json', Origin: 'https://evil.test' })).status === 403);
t('C9 rejected attempts are audited', (await auditRows()).filter(r => r.actor_id === 'st-super' && r.outcome === 'rejected').length >= 5);

// ---- 7. revocation is immediate
const okBefore = await call('/ops/me', { who: 'agent2@staff.test' });
const rv = await act('/ops/staff/revoke', 'super@staff.test', { staffId: 'st-agent2', confirm: 'st-agent2', reason: 'Contract ended, remove access' });
const okAfter = await call('/ops/me', { who: 'agent2@staff.test' });
const rvRow = (await auditRows()).find(r => r.action === 'staff.revoke' && r.outcome === 'allowed');
t('V1 revoked staff loses access on the very next request', okBefore.status === 200 && rv.status === 200 && isNotFound(okAfter));
t('V2 revocation audited with actor, target, reason', rvRow && rvRow.actor_id === 'st-super' && rvRow.target_id === 'st-agent2' && rvRow.reason === 'Contract ended, remove access');

// role downgrade invalidates existing sessions; a fresh sign-in gets only the new role
const oldIat = Math.floor(now / 1000) - 60;
t('V3 ops_admin can read pipeline before downgrade', (await call('/ops/receipts', { who: 'ops2@staff.test', iat: oldIat })).status === 200);
const rc = await act('/ops/staff/role', 'super@staff.test', { staffId: 'st-ops2', confirm: 'st-ops2', role: 'support_viewer', reason: 'Moved to read-only support' });
t('V4 role change succeeds and is audited', rc.status === 200 && (await auditRows()).some(r => r.action === 'staff.role.change' && r.target_id === 'st-ops2:ops_admin->support_viewer'));
t('V5 session issued before the role change is rejected', isNotFound(await call('/ops/receipts', { who: 'ops2@staff.test', iat: oldIat })));
const freshIat = Math.floor(Date.now() / 1000) + 5;
const fresh = await call('/ops/receipts', { who: 'ops2@staff.test', iat: freshIat });
const freshMe = await call('/ops/me', { who: 'ops2@staff.test', iat: freshIat });
t('V6 fresh session has only the new role', fresh.status === 403 && freshMe.status === 200 && freshMe.body.role === 'support_viewer');
const endIat = Math.floor(Date.now() / 1000) - 5;
const se = await act('/ops/session/end', 'viewer@staff.test', {});
t('V7 sign-out ends that staff member’s existing sessions', se.status === 200 && isNotFound(await call('/ops/me', { who: 'viewer@staff.test', iat: endIat })));

// ---- 8. audit immutability and fail-closed
let upd = false, del = false;
try { await opsDb.prepare("UPDATE ops_audit SET reason = 'x'").run(); } catch { upd = true; }
try { await opsDb.prepare('DELETE FROM ops_audit').run(); } catch { del = true; }
t('I1 ops_audit rejects UPDATE and DELETE', upd && del);
const allAudit = JSON.stringify(await auditRows());
t('I2 audit trail contains no tokens, signing links, or fixture headers', !/LEAKME|SECRETSIGNTOKEN|v2s\.|Bearer|whsec|X-Ops-Fixture/.test(allAudit));
const failing = { prepare(q) { const stmt = opsDb.prepare(q); if (/INSERT INTO ops_audit/.test(q)) return { bind() { return { run: async () => { throw new Error('audit down'); } }; } }; return stmt; } };
const fc = await call('/ops/payments', { who: 'super@staff.test', d: { opsDb: failing } });
t('I3 if the audit row cannot be written, no data is returned (503)', fc.status === 503 && !fc.text.includes('pay-1'));
const brokenBilling = { prepare() { throw new Error('sqlite secret failure'); } };
const bb = await call('/ops/overview', { who: 'super@staff.test', db: brokenBilling });
t('I4 billing failure is a safe 503 without internals', bb.status === 503 && !bb.text.includes('secret'));

// ---- 9. fixtures can never run on a deployment, and the gate
t('F1 fixtures disabled when a deployment marker is set', !M.fixturesAllowed({ OPS_STAFF_FIXTURES: 'test-only', ENVIRONMENT: 'preview' }) && !M.fixturesAllowed({ OPS_STAFF_FIXTURES: 'test-only', OPS_CONSOLE: 'preview-enabled' }) && !M.fixturesAllowed({ OPS_STAFF_FIXTURES: 'yes' }));
t('F2 fixture header ignored on a deployed config', isNotFound(await call('/ops/me', { who: 'super@staff.test', e: { OPS_STAFF_FIXTURES: 'test-only', ENVIRONMENT: 'preview' } })));

const PREVIEW_HOST = 'signedchange-v2-preview.example.workers.dev';
const gateEnv = { OPS_CONSOLE: 'preview-enabled', ENVIRONMENT: 'preview', OPS_ALLOWED_HOSTS: PREVIEW_HOST, OPS_ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', OPS_ACCESS_AUD: 'aud-123', OPS_DB: opsDb, OPS_BILLING_DB: billing };
const gate = (e, host = PREVIEW_HOST) => M.opsGate(new Request(`https://${host}/ops/`), e);
t('G1 gate open only with every preview condition', gate(gateEnv) === true);
t('G2 gate closed without the flag / marker / Access config / OPS_DB', !gate({ ...gateEnv, OPS_CONSOLE: undefined }) && !gate({ ...gateEnv, ENVIRONMENT: 'production' }) && !gate({ ...gateEnv, OPS_ACCESS_AUD: '' }) && !gate({ ...gateEnv, OPS_DB: undefined }));
t('G3 gate closed on production hosts even if allow-listed', !gate({ ...gateEnv, OPS_ALLOWED_HOSTS: 'signedchange.com' }, 'signedchange.com') && !gate({ ...gateEnv, OPS_ALLOWED_HOSTS: 'signedchange-unlock.x.workers.dev' }, 'signedchange-unlock.x.workers.dev') && !gate(gateEnv, 'other.workers.dev'));
t('G4 gate closed if fixtures are configured on the deployment', !gate({ ...gateEnv, OPS_STAFF_FIXTURES: 'test-only' }));
t('G5 routeOps with the gate closed returns null (index.js keeps its normal unknown-route answer)', (await M.routeOps(new Request('https://signedchange.com/ops/overview', { headers: { 'X-Ops-Fixture-Identity': 'super@staff.test' } }), { OPS_STAFF_FIXTURES: 'test-only' })) === null);

// ---- 10. Cloudflare Access JWT verification
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
const b64u = b => Buffer.from(b).toString('base64url');
async function jwt(claims, { key = kp.privateKey, alg = 'RS256', kid = 'k1' } = {}) {
  const h = b64u(JSON.stringify({ alg, kid, typ: 'JWT' }));
  const p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(new Uint8Array(sig));
}
let certFetches = 0;
const fakeFetch = async url => { certFetches++; return new Response(JSON.stringify({ keys: url === 'https://team.cloudflareaccess.com/cdn-cgi/access/certs' ? [jwk] : [] }), { status: 200 }); };
const sec = Math.floor(Date.now() / 1000);
const good = { aud: ['aud-123'], iss: 'https://team.cloudflareaccess.com', email: 'Super@Staff.test', iat: sec, exp: sec + 600 };
async function viaAccess(token, path = '/ops/me', e = { ...gateEnv, OPS_STAFF_FIXTURES: undefined }) {
  M.clearAccessKeyCache();
  const r = await M.handleOps(new Request(`https://${PREVIEW_HOST}${path}`, { headers: { 'Cf-Access-Jwt-Assertion': token } }), e, billing, { opsDb, fetch: fakeFetch });
  return { status: r.status, text: await r.text() };
}
const gj = await viaAccess(await jwt(good));
t('J1 valid Access JWT for an active staff email is accepted', gj.status === 200 && JSON.parse(gj.text).role === 'super_admin');
t('J2 wrong audience rejected', isNotFound(await viaAccess(await jwt({ ...good, aud: ['other'] }))));
t('J3 expired token rejected', isNotFound(await viaAccess(await jwt({ ...good, exp: sec - 1 }))));
t('J4 wrong issuer rejected', isNotFound(await viaAccess(await jwt({ ...good, iss: 'https://evil.cloudflareaccess.com' }))));
t('J5 signature from another key rejected', isNotFound(await viaAccess(await jwt(good, { key: other.privateKey }))));
t('J6 alg none / unknown kid rejected', isNotFound(await viaAccess(b64u(JSON.stringify({ alg: 'none', kid: 'k1' })) + '.' + b64u(JSON.stringify(good)) + '.')) && isNotFound(await viaAccess(await jwt(good, { kid: 'k2' }))));
t('J7 valid JWT for a customer email (not in ops_staff) rejected', isNotFound(await viaAccess(await jwt({ ...good, email: 'customer@example.com' }))));
t('J8 valid JWT for revoked staff rejected', isNotFound(await viaAccess(await jwt({ ...good, email: 'agent2@staff.test' }))));
M.clearAccessKeyCache();
const routed = await M.routeOps(new Request(`https://${PREVIEW_HOST}/ops/overview`, { headers: { 'Cf-Access-Jwt-Assertion': await jwt(good) } }), { ...gateEnv }, { fetch: fakeFetch });
const routedBody = await routed.json();
M.clearAccessKeyCache();
const routedProd = await M.routeOps(new Request('https://signedchange.com/ops/overview', { headers: { 'Cf-Access-Jwt-Assertion': await jwt(good) } }), { ...gateEnv }, { fetch: fakeFetch });
t('J9 routeOps: valid Access JWT on the allowed preview host is served (billing shown as disabled on the preview, R7); same JWT on signedchange.com is not routed (null)', routed.status === 200 && routedBody.paymentsDisabled === true && !('payments' in routedBody) && routedProd === null);
t('J10 no real network: Access certs only fetched through the injected fake', certFetches > 0);

// ---- 11. UI
t('UI1 generated ui-assets.js is in sync with ops-ui/*', readFileSync(join(workerDir, 'src/ops/ui-assets.js'), 'utf8') === render());
const uiJs = readFileSync(join(workerDir, 'ops-ui/ops.js'), 'utf8');
t('UI2 UI keeps no credentials in the URL or storage and escapes rendered values', !/staff=|localStorage|sessionStorage|Authorization/.test(uiJs) && /const esc = /.test(uiJs) && !/\+ row\[h\[1\]\] \+/.test(uiJs));

await mf.dispose();
console.log(results.filter(Boolean).length + '/' + results.length);
if (results.some(ok => !ok)) process.exit(1);
