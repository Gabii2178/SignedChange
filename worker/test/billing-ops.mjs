import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import esbuild from 'esbuild';
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Miniflare } from 'miniflare';

const bundled = await esbuild.build({
  stdin: {
    contents: `
      export { handleOps } from './src/ops/handler.js';
      export { customerIsStaff } from './src/ops/auth.js';
      export { applyMigration } from './src/billing/d1-repo.js';
      export { applyOpsSchema } from './src/ops/schema.js';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
    sourcefile: 'ops-entry.js',
    loader: 'js',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});
const bundleFile = join(mkdtempSync(join(tmpdir(), 'sc-ops-bundle-')), 'api.mjs');
writeFileSync(bundleFile, bundled.outputFiles[0].text);
const { handleOps, customerIsStaff, applyMigration, applyOpsSchema } = await import(pathToFileURL(bundleFile).href);

const sql = readdirSync(new URL('../migrations/', import.meta.url)).filter(name => name.endsWith('.sql')).sort().map(name => readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8')).join('\n');
const env = { OPS_STAFF_FIXTURES: 'test-only' };
const results = [];
const t = (name, ok) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name); };

async function database(dir) {
  const mf = new Miniflare({ modules: true, script: 'export default { async fetch() { return new Response("ok") } }', d1Databases: { BILLING: 'ops' }, d1Persist: dir });
  const db = await mf.getD1Database('BILLING');
  await applyMigration(db, sql);
  return { mf, db };
}

// Phase F: staff identity is an email resolved against ops_staff; legacy fixture tokens map to staff rows.
const STAFF = { 'Staff fixture-viewer': 'viewer@staff.test', 'Staff fixture-investigator': 'agent@staff.test', 'Staff fixture-operator': 'ops@staff.test' };
const opsMf = new Miniflare({ modules: true, script: 'export default { async fetch() { return new Response("ok") } }', d1Databases: { OPS_DB: 'ops' }, d1Persist: mkdtempSync(join(tmpdir(), 'sc-ops-staff-')) });
const opsDb = await opsMf.getD1Database('OPS_DB');
await applyOpsSchema(opsDb);
for (const [id, email, role] of [['st-v', 'viewer@staff.test', 'support_viewer'], ['st-a', 'agent@staff.test', 'support_agent'], ['st-o', 'ops@staff.test', 'ops_admin']]) {
  await opsDb.prepare("INSERT INTO ops_staff (id, email, role, active, sessions_valid_after, created_at, updated_at) VALUES (?, ?, ?, 1, 0, '2026-01-01', '2026-01-01')").bind(id, email, role).run();
}
const staffHeaders = token => (STAFF[token] ? { 'X-Ops-Fixture-Identity': STAFF[token] } : token ? { Authorization: token } : {});
async function call(db, path, token, method = 'GET') {
  const headers = staffHeaders(token);
  const response = await handleOps(new Request('http://ops.local' + path, { method, headers }), env, db, { opsDb });
  return { status: response.status, body: await response.json() };
}

const opened = await database(mkdtempSync(join(tmpdir(), 'sc-ops-')));
const db = opened.db;
await db.prepare(`INSERT INTO payments (provider, provider_payment_id, account_id, amount_cents, refunded_cents, currency, status, subscription_id, created_at, updated_at) VALUES
  ('fake','pay-1','acct-1',500,100,'USD','succeeded','sub-m','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z'),
  ('fake','pay-2','acct-1',4900,0,'USD','succeeded','sub-y','2026-01-02T00:00:00.000Z','2026-01-02T00:00:00.000Z'),
  ('fake','pay-3','acct-2',500,0,'USD','succeeded',NULL,'2026-01-03T00:00:00.000Z','2026-01-03T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO subscriptions (provider, provider_subscription_id, account_id, offer_code, status, current_period_end, cancel_at_period_end, created_at, updated_at) VALUES
  ('fake','sub-m','acct-1','pro-monthly','active',1702592000000,1,'2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z'),
  ('fake','sub-y','acct-1','pro-yearly','active',1731536000000,0,'2026-01-02T00:00:00.000Z','2026-01-02T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO subscription_periods (provider, event_id, provider_subscription_id, provider_payment_id, account_id, offer_code, period_end, created_at) VALUES
  ('fake','period-m','sub-m','pay-1','acct-1','pro-monthly',1702592000000,'2026-01-01T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO subscription_activity (provider, event_id, provider_subscription_id, account_id, activity, offer_code, period_end, created_at) VALUES
  ('fake','fail-m','sub-m','acct-1','renewal-failed','pro-monthly',1702592000000,'2026-02-01T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO refunds (provider, provider_refund_id, provider_payment_id, amount_cents, currency, accepted, counted, linkage_error, created_at) VALUES
  ('fake','rf-1','pay-1',100,'USD',1,1,NULL,'2026-02-02T00:00:00.000Z'),
  ('fake','rf-no','pay-1',900,'USD',0,0,'refund-exceeds-payment','2026-02-03T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO refund_reversals (provider, provider_reversal_id, provider_refund_id, created_at) VALUES ('fake','rv-1','rf-1','2026-02-04T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO chargebacks (provider, provider_chargeback_id, provider_payment_id, created_at) VALUES ('fake','cb-1','pay-3','2026-02-05T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO dispute_cases (provider, provider_dispute_id, provider_payment_id, status, created_at, updated_at) VALUES
  ('fake','case-a','pay-1','open','2026-02-06T00:00:00.000Z','2026-02-06T00:00:00.000Z'),
  ('fake','case-b','pay-1','won','2026-02-07T00:00:00.000Z','2026-02-07T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO dispute_events (provider, provider_case_event_id, provider_dispute_id, event_type, created_at) VALUES
  ('fake','case-a-open','case-a','open','2026-02-06T00:00:00.000Z'),
  ('fake','case-b-open','case-b','open','2026-02-07T00:00:00.000Z'),
  ('fake','case-b-win','case-b','won','2026-02-08T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO receipts (provider, event_id, payload_hash, state, stage, attempt_id, lease_until, result_code, created_at, updated_at) VALUES
  ('fake','evt-ok','whsec-do-not-show','accepted','final','attempt-b',0,'accepted','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z'),
  ('fake','evt-stuck','hash','processing','claimed','attempt-a',999999,'', '2026-01-04T00:00:00.000Z','2026-01-04T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO reconciliation_notices (provider, provider_payment_id, linkage_error, ref, created_at) VALUES ('fake','pay-3','account-mismatch','evt-x','2026-02-09T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO audit_log (account_id, action, source, source_id, reason, event_id, at) VALUES ('acct-1','grant','subscription','sub-m','pro-monthly','evt-ok','2026-01-01T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO entitlements (account_id, source, source_id, offer_code, active_until, revoked_at, reason, updated_at) VALUES
  ('acct-life','payment','old-life','pro-lifetime',NULL,NULL,NULL,'2020-01-01T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO entitlement_history (account_id, source, source_id, action, reason, event_id, at) VALUES ('acct-1','subscription','sub-m','grant','pro-monthly','evt-ok','2026-01-01T00:00:00.000Z')`).run();
await db.prepare(`INSERT INTO outbox (idempotency_key, event_type, provider, provider_payment_id, payload_json, created_at) VALUES ('period:evt-ok','subscription.period','fake','pay-1','{}','2026-01-01T00:00:00.000Z')`).run();

const anon = await call(db, '/ops/overview');
t('1 unauthorized users cannot access (generic 404)', anon.status === 404);
t('2 a customer account is never staff', customerIsStaff({ id: 'acct-1', key: 'secret' }) === false && (await call(db, '/ops/overview', 'Bearer acct-1.secret-key-value')).status === 404);
for (const [token, role] of [['fixture-viewer', 'support_viewer'], ['fixture-investigator', 'support_agent'], ['fixture-operator', 'ops_admin']]) {
  const read = await call(db, '/ops/overview', 'Staff ' + token);
  const write = await call(db, '/ops/overview', 'Staff ' + token, 'POST');
  const index = role === 'support_viewer' ? 3 : role === 'support_agent' ? 4 : 5;
  t(index + ' ' + role + ' is read-only', read.status === 200 && read.body.role === role && write.status === 405);
}
const found = await call(db, '/ops/account?id=acct-1&reason=' + encodeURIComponent('Support ticket 42 billing check'), 'Staff fixture-investigator');
t('6 account search returns that account’s payments', found.status === 200 && found.body.payments.map(row => row.providerPaymentId).sort().join() === 'pay-1,pay-2');
const page = await call(db, '/ops/payments?limit=2&offset=0', 'Staff fixture-investigator');
const page2 = await call(db, '/ops/payments?limit=2&offset=2', 'Staff fixture-investigator');
t('7 payment pages return two rows then the remainder', page.body.payments.length === 2 && page2.body.payments.length === 1 && page.body.payments[0].amount === '5.00');
const subs = await call(db, '/ops/subscriptions?limit=20&offset=0', 'Staff fixture-investigator');
t('8 subscription history includes the monthly period and failed renewal', subs.body.subscriptions.length === 2 && subs.body.periods.some(row => row.event_id === 'period-m') && subs.body.activity.some(row => row.activity === 'renewal-failed'));
t('9 historical Lifetime is labeled and is not a new subscription', subs.body.historicalLifetime.length === 1 && subs.body.historicalLifetime[0].label === 'Historical Lifetime' && subs.body.subscriptions.every(row => row.offerCode !== 'pro-lifetime'));
const money = await call(db, '/ops/refunds?limit=20&offset=0', 'Staff fixture-investigator');
t('10 refunds show accepted and unaccepted rows and the reversal', money.body.refunds.some(row => row.provider_refund_id === 'rf-1' && row.accepted === true) && money.body.refunds.some(row => row.provider_refund_id === 'rf-no' && row.accepted === false) && money.body.reversals.some(row => row.provider_reversal_id === 'rv-1'));
t('11 chargebacks and disputes are separate lists', money.body.chargebacks.some(row => row.provider_chargeback_id === 'cb-1') && money.body.disputes.some(row => row.provider_dispute_id === 'case-a') && !JSON.stringify(money.body.chargebacks).includes('case-a'));
t('12 dispute cases keep their own events', money.body.disputes.find(row => row.provider_dispute_id === 'case-a').status === 'open' && money.body.disputeEvents.filter(row => row.provider_dispute_id === 'case-b').length === 2);
const hooks = await call(db, '/ops/receipts?limit=20&offset=0', 'Staff fixture-operator');
t('13 receipts show processing stage and attempt', hooks.body.receipts.find(row => row.event_id === 'evt-stuck').stage === 'claimed' && hooks.body.receipts.find(row => row.event_id === 'evt-ok').attempt_id === 'attempt-b');
t('14 webhook payload material is not in the response', !JSON.stringify(hooks.body).includes('whsec-do-not-show') && !JSON.stringify(hooks.body).includes('payload'));
const notes = await call(db, '/ops/reconciliation?limit=20&offset=0', 'Staff fixture-operator');
t('15 reconciliation notices show the payment and severity', notes.body.notices.some(row => row.provider_payment_id === 'pay-3' && row.linkage_error === 'account-mismatch' && row.severity === 'high' && row.resolved === false));
const log = await call(db, '/ops/audit?limit=20&offset=0', 'Staff fixture-operator');
t('16 audit shows the recorded grant', log.body.audit.some(row => row.action === 'grant' && row.event_id === 'evt-ok' && row.account_id === 'acct-1'));
const summary = await call(db, '/ops/overview', 'Staff fixture-viewer');
const rawCount = await db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS amount FROM payments').first();
t('17 overview figures match the payment rows', summary.body.payments === rawCount.n && summary.body.paymentTotal === '59.00' && summary.body.openDisputes === 1 && summary.body.historicalLifetime === 1 && summary.body.stuckReceipts === 1);
const empty = await database(mkdtempSync(join(tmpdir(), 'sc-ops-empty-')));
const emptyView = await call(empty.db, '/ops/overview', 'Staff fixture-viewer');
const emptyList = await call(empty.db, '/ops/payments?limit=20&offset=0', 'Staff fixture-investigator');
t('18 an empty database returns zero figures and an empty list', emptyView.status === 200 && emptyView.body.payments === 0 && emptyList.body.payments.length === 0);
await empty.mf.dispose();
const broken = { prepare() { throw new Error('sqlite secret failure'); } };
const failed = await handleOps(new Request('http://ops.local/ops/overview', { headers: staffHeaders('Staff fixture-viewer') }), env, broken, { opsDb });
const failedBody = await failed.json();
t('19 a database failure is a safe error', failed.status === 503 && failedBody.error === 'Billing records are unavailable.' && !JSON.stringify(failedBody).includes('secret'));
const before = await db.prepare('SELECT COUNT(*) AS n FROM payments').first();
await call(db, '/ops/payments?limit=20&offset=0', 'Staff fixture-operator');
await call(db, '/ops/refunds?limit=20&offset=0', 'Staff fixture-operator', 'POST');
const after = await db.prepare('SELECT COUNT(*) AS n FROM payments').first();
t('20 console requests do not change payment rows', before.n === after.n && before.n === 3);
const tooBig = await call(db, '/ops/payments?limit=51&offset=0', 'Staff fixture-investigator');
t('21 limits above 50 are rejected and a short page is bounded', tooBig.status === 400 && page.body.payments.length === 2 && page.body.limit === 2);

// Check 22 (Phase G rewrite). The old version shelled out to `chrome --screenshot=...` with a fixed profile and a hard-coded
// /opt/cursor/artifacts path. On a cold profile that one-shot mode never exits on the test box (reproduced standalone with a trivial
// page: first launch hangs past 20 s, the second launch with the same profile finishes in under a second), so the check failed
// for an environment reason and said nothing about the console. It now drives Chrome over CDP like the other browser suites and
// asserts the rendered console itself: real PNGs at the exact viewport size, the console header and role badge, a populated view,
// no error banner, and no sideways scrolling at 390 px.
let browser = false;
let browserNote = 'browser-not-run';
const shotChecks = [];
const { launchChrome, pngSize, artifactDir } = await import('../../scripts/browser-env.mjs');
let chrome = null;
try {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname.startsWith('/ops/') && !['/ops/', '/ops/index.html', '/ops/ops.css', '/ops/ops.js'].includes(url.pathname)) {
      const result = await handleOps(new Request('http://ops.local' + url.pathname + url.search, { headers: staffHeaders('Staff fixture-operator') }), env, db, { opsDb });
      response.writeHead(result.status, { 'Content-Type': 'application/json' });
      response.end(await result.text());
      return;
    }
    const file = url.pathname === '/' || url.pathname === '/ops/' ? '/index.html' : url.pathname.replace(/^\/ops/, '');
    if (!['/index.html', '/ops.css', '/ops.js'].includes(file)) {
      response.writeHead(404);
      response.end();
      return;
    }
    const target = new URL('../ops-ui' + file, import.meta.url);
    const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'text/html';
    response.writeHead(200, { 'Content-Type': type });
    response.end(readFileSync(target));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  chrome = await launchChrome();
  const shot = async (width, height, name, mobile) => {
    const page = await chrome.page(`http://127.0.0.1:${port}/ops/`, { width, height, mobile });
    let dom = null;
    for (let i = 0; i < 80; i++) {
      dom = await page.evaluate(`(() => ({ title: (document.querySelector('header strong') || {}).textContent || '', role: (document.getElementById('role') || {}).textContent || '', loadingHidden: !document.getElementById('loading') || document.getElementById('loading').hidden || getComputedStyle(document.getElementById('loading')).display === 'none', errorHidden: document.getElementById('error').hidden, viewText: (document.getElementById('view') || {}).innerText || '', scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }))()`);
      if (dom.loadingHidden && dom.viewText.trim()) break;
      await new Promise(r => setTimeout(r, 100));
    }
    const png = await page.screenshot();
    await page.close();
    writeFileSync(join(artifactDir(), name), png);
    const size = pngSize(png);
    return { name, png: png.length, size, dom, ok: png.length > 1000 && size.width === width && size.height === height && /SignedChange operations/.test(dom.title) && dom.role.trim().length > 0 && dom.errorHidden && dom.loadingHidden && dom.viewText.trim().length > 0 && dom.scrollWidth <= dom.innerWidth + 1 };
  };
  shotChecks.push(await shot(1280, 800, 'ops-console-desktop.png', false));
  shotChecks.push(await shot(390, 844, 'ops-console-mobile.png', true));
  server.close();
  browser = shotChecks.every(x => x.ok);
  browserNote = 'headless Chrome over CDP: ' + shotChecks.map(x => `${x.size.width}x${x.size.height} png ${x.png} bytes, role "${x.dom.role.trim()}", view ${x.dom.viewText.trim().length} chars`).join('; ');
} catch (error) {
  browserNote = 'browser check failed: ' + error.message;
} finally {
  if (chrome) await chrome.close();
}
t('22 desktop and mobile screenshots were captured and the console rendered (' + browserNote + ')', browser);
for (const x of shotChecks) {
  t(`22 ${x.name}: exact viewport size, header, role badge, populated view, no error banner, no sideways scroll`, x.ok, JSON.stringify({ size: x.size, dom: { ...x.dom, viewText: x.dom.viewText.slice(0, 60) } }));
}

await openedClose();
async function openedClose() { await opened.mf.dispose(); await opsMf.dispose(); }
console.log(results.filter(Boolean).length + '/' + results.length);
if (results.some(ok => !ok)) process.exit(1);
