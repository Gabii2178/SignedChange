// Phase F integration test. The /ops routing (originally docs/V2_PHASE_F_PROPOSED_INDEX_ROUTING.diff)
// is now integrated in worker/src/index.js, so this bundles the REAL Worker source (a temporary copy
// of worker/src, unmodified) with esbuild and drives it through Miniflare.
// Run from worker/: node src/ops/tests/ops-integration.test.mjs
// Local only. Outbound fetches are answered by an in-process stub; nothing leaves the box.
import { execFileSync } from 'node:child_process';
import esbuild from 'esbuild';
import { cpSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare } from 'miniflare';

const workerDir = new URL('../../../', import.meta.url).pathname;
const repoDir = join(workerDir, '..');
const tmp = mkdtempSync(join(tmpdir(), 'sc-ops-int-'));
cpSync(join(workerDir, 'src'), join(tmp, 'worker/src'), { recursive: true });
if (!readFileSync(join(tmp, 'worker/src/index.js'), 'utf8').includes("from './ops/handler.js'")) throw new Error('index.js is missing the integrated /ops routing');
const out = join(tmp, 'worker.mjs');
await esbuild.build({ entryPoints: [join(tmp, 'worker/src/index.js')], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent', nodePaths: [join(workerDir, 'node_modules')], external: ['node:*', 'cloudflare:*'] });

const results = [];
const t = (name, ok) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name); };

// Access keys for the stubbed team domain
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
const b64u = b => Buffer.from(b).toString('base64url');
async function jwt(claims) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' })); const p = b64u(JSON.stringify(claims));
  return h + '.' + p + '.' + b64u(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p))));
}
let outbound = [];
const outboundService = req => { outbound.push(req.url); return req.url === 'https://team.cloudflareaccess.com/cdn-cgi/access/certs' ? new Response(JSON.stringify({ keys: [jwk] })) : new Response('blocked', { status: 599 }); };

const PREVIEW_HOST = 'signedchange-v2-preview.signedchange.workers.dev';
const base = { SITE_ORIGIN: 'https://' + PREVIEW_HOST, TOKEN_SECRET: 'local-test-only', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_API: 'http://127.0.0.1:9/', PAYPAL_VERIFY_URL: 'http://127.0.0.1:9/', RECEIVER_EMAIL: 'preview@invalid.example' };
const previewVars = { ...base, ENVIRONMENT: 'preview', OPS_CONSOLE: 'preview-enabled', OPS_ALLOWED_HOSTS: PREVIEW_HOST, OPS_ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', OPS_ACCESS_AUD: 'aud-123' };
const mk = (bindings, d1) => new Miniflare({ modules: true, script: readFileSync(out, 'utf8'), compatibilityDate: '2024-09-23', bindings, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, d1Databases: d1, d1Persist: mkdtempSync(join(tmpdir(), 'sc-ops-int-d1-')), outboundService });

async function snap(mf, url, init) {
  const r = await mf.dispatchFetch(url, init);
  return { status: r.status, body: await r.text(), headers: JSON.stringify([...r.headers].filter(([k]) => k !== 'date').sort()) };
}
const same = (a, b) => a.status === b.status && a.body === b.body && a.headers === b.headers;

// 1. production-like configuration (no OPS_* vars, no OPS_DB): /ops/* indistinguishable from unknown paths
const prod = mk({ ...base, SITE_ORIGIN: 'https://signedchange.com' }, {});
const P = 'https://signedchange.com';
let ok = true;
for (const [path, init] of [['/ops/', {}], ['/ops/overview', {}], ['/ops', {}], ['/ops/staff/revoke', { method: 'POST', body: '{}' }], ['/ops/overview', { method: 'OPTIONS' }], ['/ops/ops.js', { headers: { 'X-Ops-Fixture-Identity': 'x@y.z', Authorization: 'Staff fixture-operator' } }]]) {
  const a = await snap(prod, P + path, init);
  const b = await snap(prod, P + path.replace('/ops', '/zz-unknown'), init);
  ok = ok && same(a, b);
}
t('P1 production config: every /ops path (GET, POST, OPTIONS, fixture headers) answers exactly like an unknown path', ok);
t('P2 production config: no outbound call was made for /ops', outbound.length === 0);
t('P3 existing route still works with the routing change (GET /check reaches its handler: 403 for a bad token)', (await snap(prod, P + '/check?token=bad')).status === 403);
await prod.dispose();

// 2. preview configuration with the gate open
const prev = mk(previewVars, { OPS_DB: 'ops', OPS_BILLING_DB: 'billing' });
const opsDb = await prev.getD1Database('OPS_DB');
const billing = await prev.getD1Database('OPS_BILLING_DB');
const bundle = await esbuild.build({ stdin: { contents: "export { applyOpsSchema } from './src/ops/schema.js'; export { applyMigration } from './src/billing/d1-repo.js';", resolveDir: workerDir, loader: 'js' }, bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
const { applyOpsSchema, applyMigration } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
await applyOpsSchema(opsDb);
await applyMigration(billing, readdirSync(join(workerDir, 'migrations')).filter(n => n.endsWith('.sql')).sort().map(n => readFileSync(join(workerDir, 'migrations', n), 'utf8')).join('\n'));
const iso = new Date().toISOString();
await opsDb.prepare("INSERT INTO ops_staff (id, email, role, active, sessions_valid_after, created_at, updated_at) VALUES ('st-a','agent@staff.test','support_agent',1,0,?,?)").bind(iso, iso).run();
const V = 'https://' + PREVIEW_HOST;
const sec = Math.floor(Date.now() / 1000);
const token = await jwt({ aud: ['aud-123'], iss: 'https://team.cloudflareaccess.com', email: 'agent@staff.test', iat: sec, exp: sec + 600 });

t('V1 preview: unauthenticated /ops/ is the generic 404', (await snap(prev, V + '/ops/')).status === 404);
const reg = await prev.dispatchFetch(V + '/account/new', { method: 'POST', headers: { Origin: V } });
const regBody = await reg.json().catch(() => ({}));
const custKey = regBody.key || regBody.token || '';
const cust = await snap(prev, V + '/ops/overview', { headers: { Authorization: 'Bearer ' + custKey } });
t('V2 preview: a real customer bearer key created through /account/new gets the generic 404 on /ops', reg.status === 200 && !!custKey && cust.status === 404 && cust.body === '{"error":"not found"}');
const shell = await snap(prev, V + '/ops/', { headers: { 'Cf-Access-Jwt-Assertion': token } });
t('V3 preview: verified Access staff gets the UI shell', shell.status === 200 && shell.body.includes('SignedChange operations'));
const ov = await snap(prev, V + '/ops/overview', { headers: { 'Cf-Access-Jwt-Assertion': token } });
t('V4 preview: support_agent reads overview through the real Worker', ov.status === 200 && JSON.parse(ov.body).role === 'support_agent');
t('V5 preview: support_agent is refused pipeline data (403)', (await snap(prev, V + '/ops/receipts', { headers: { 'Cf-Access-Jwt-Assertion': token } })).status === 403);
const ovb = JSON.parse(ov.body);
t('V4b preview: billing overview says payments are disabled in preview and shows no billing figures (R7)', ovb.paymentsDisabled === true && /Payments are disabled in this preview/.test(ovb.message) && !('payments' in ovb) && !('paymentTotal' in ovb));
const pay = JSON.parse((await snap(prev, V + '/ops/payments?limit=5&offset=0', { headers: { 'Cf-Access-Jwt-Assertion': token } })).body);
t('V4c preview: payments list is not read; payments-disabled notice instead', pay.paymentsDisabled === true && !('payments' in pay));
// a real agreement created through the real Worker, then looked up by support
const acctNew = await (await prev.dispatchFetch(V + '/account/new', { method: 'POST', headers: { Origin: V, 'CF-Connecting-IP': '203.0.113.200' } })).json();
const sigPng = 'data:image/png;base64,' + readFileSync(join(workerDir, 'test/sig.png')).toString('base64');
const made = await (await prev.dispatchFetch(V + '/doc/create', { method: 'POST', headers: { Origin: V, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.200', Authorization: 'Bearer ' + acctNew.id + '.' + acctNew.key },
  body: JSON.stringify({ v: 3, template: 'custom', mode: 'remote', creatorSig: sigPng, fields: { biz: 'Ada Private', contact: 'ada.private@example.com', client: 'Bob Private', clientContact: 'bob.private@example.com', job: 'Kitchen', desc: 'Secret valve wording', price: '777.00', currency: 'USD', date: '2026-11-07', title: 'Private title' } }) })).json();
const meta = await snap(prev, V + '/ops/agreement-status?id=' + made.id + '&reason=' + encodeURIComponent('Ticket 42: customer asks if the link was sent'), { headers: { 'Cf-Access-Jwt-Assertion': token } });
const mj = JSON.parse(meta.body);
t('V4d preview: support_agent reads a real agreement\'s status metadata through the real Worker', meta.status === 200 && mj.agreement && mj.agreement.id === made.id && mj.agreement.status === 'pending');
t('V4e preview: no agreement content, names, contacts or price in that response', !/Ada Private|Bob Private|example\.com|Secret valve|777|Private title|base64/.test(meta.body));
await opsDb.prepare("UPDATE ops_staff SET active = 0 WHERE id = 'st-a'").run();
t('V6 preview: deactivated staff is refused on the next request', (await snap(prev, V + '/ops/overview', { headers: { 'Cf-Access-Jwt-Assertion': token } })).status === 404);
const audit = (await opsDb.prepare('SELECT action, outcome, actor_id FROM ops_audit ORDER BY id').all()).results;
t('V7 preview: console reads and denials are in ops_audit', audit.some(r => r.action === 'overview.read' && r.outcome === 'allowed') && audit.some(r => r.action === 'receipts.list' && r.outcome === 'denied'));
t('V8 outbound calls limited to the stubbed Access certs URL', outbound.length > 0 && outbound.every(u => u === 'https://team.cloudflareaccess.com/cdn-cgi/access/certs'));
await prev.dispose();

// 3. preview with fixtures accidentally configured: gate closed
const bad = mk({ ...previewVars, OPS_STAFF_FIXTURES: 'test-only' }, { OPS_DB: 'ops2' });
const g = await snap(bad, V + '/ops/me', { headers: { 'X-Ops-Fixture-Identity': 'agent@staff.test' } });
const u = await snap(bad, V + '/zz-unknown/me', { headers: { 'X-Ops-Fixture-Identity': 'agent@staff.test' } });
t('F1 preview with OPS_STAFF_FIXTURES set: console stays closed and looks like an unknown path', same(g, u));
await bad.dispose();

console.log(results.filter(Boolean).length + '/' + results.length);
if (results.some(x => !x)) process.exit(1);
