// R4 runtime-guard tightening tests for worker/src/preview-entry.js (sc-preview-guard/1).
// Run: node --test preview/test/preview-runtime.test.mjs   (local Miniflare only; no network, no secrets)
// Covers: production-origin references, unsafe bindings/config, missing preview configuration,
// /ops staying closed on the preview without its gate, and same-origin API answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = mkdtempSync(join(tmpdir(), 'scpr-out-'));
const built = spawnSync(process.execPath, [join(ROOT, 'preview', 'build-preview.mjs'), '--site', join(ROOT, 'site'), '--out', OUT], { encoding: 'utf8' });
const PUB = join(OUT, 'public');
const { Miniflare } = await import(pathToFileURL(join(ROOT, 'worker', 'node_modules', 'miniflare', 'dist', 'src', 'index.js')).href);
const assets = dir => async req => { const u = new URL(req.url); const f = join(dir, decodeURIComponent(u.pathname)); return existsSync(f) ? new Response(readFileSync(f), { status: 200 }) : new Response('nf', { status: 404 }); };
const OK = { ENVIRONMENT: 'preview', PAYPAL_API: 'http://127.0.0.1:9/', PAYPAL_VERIFY_URL: 'http://127.0.0.1:9/', SITE_ORIGIN: 'http://w', TOKEN_SECRET: 'test-only' };
const mk = (bindings, { kv = true } = {}) => new Miniflare({ scriptPath: join(OUT, 'worker.js'), modulesRoot: OUT, modules: true, compatibilityDate: '2024-09-23',
  kvNamespaces: kv ? ['PAYMENTS'] : [], durableObjects: { GIFT_LOCK: 'GiftLock' }, serviceBindings: { ASSETS: assets(PUB) }, bindings });
async function status(bindings, path = '/app.html', opt) {
  const mf = mk(bindings, opt);
  try { const r = await mf.dispatchFetch('http://w' + path); return { status: r.status, text: await r.text(), headers: r.headers }; } finally { await mf.dispose(); }
}

test('guarded preview build succeeds', () => { assert.equal(built.status, 0, built.stderr); });

test('baseline: correct preview config serves the app (200)', async () => {
  const r = await status(OK);
  assert.equal(r.status, 200);
});

const REFUSE = [
  ['SITE_ORIGIN = production signedchange.com', { ...OK, SITE_ORIGIN: 'https://signedchange.com' }],
  ['SITE_ORIGIN = www.signedchange.com', { ...OK, SITE_ORIGIN: 'https://www.signedchange.com' }],
  ['SITE_ORIGIN = production Worker host', { ...OK, SITE_ORIGIN: 'https://signedchange-unlock.signedchange.workers.dev' }],
  ['SITE_ORIGIN = old surge.sh site', { ...OK, SITE_ORIGIN: 'https://signedchange-app.surge.sh' }],
  ['SITE_ORIGIN missing', (() => { const b = { ...OK }; delete b.SITE_ORIGIN; return b; })()],
  ['SITE_ORIGIN is a different (non-request) origin', { ...OK, SITE_ORIGIN: 'https://other-preview.example.workers.dev' }],
  ['PAYPAL_API is a non-loopback, non-PayPal host', { ...OK, PAYPAL_API: 'https://stub.example.com/' }],
  ['PAYPAL_VERIFY_URL is a non-loopback host', { ...OK, PAYPAL_VERIFY_URL: 'https://example.com/ipn' }],
  ['PAYPAL_CLIENT_ID configured', { ...OK, PAYPAL_CLIENT_ID: 'x' }],
  ['PAYPAL_CLIENT_SECRET configured', { ...OK, PAYPAL_CLIENT_SECRET: 'x' }],
  ['PAYPAL_WEBHOOK_ID configured', { ...OK, PAYPAL_WEBHOOK_ID: 'x' }],
  ['real-shaped SUB_PLAN_ID', { ...OK, SUB_PLAN_ID: 'P-' + 'A'.repeat(24) }],
  ['MAIL_TRANSPORT=fake on a deployment', { ...OK, MAIL_TRANSPORT: 'fake' }],
  ['OAUTH_FIXTURE on a deployment', { ...OK, OAUTH_FIXTURE: '1' }],
  ['OPS_STAFF_FIXTURES on a deployment', { ...OK, OPS_STAFF_FIXTURES: 'test-only' }],
  ['IDENTITY_MOCK on a deployment', { ...OK, IDENTITY_MOCK: '1' }],
  ['SC_TEST_FAULT on a deployment', { ...OK, SC_TEST_FAULT: 'x' }],
];
for (const [label, b] of REFUSE) {
  test('REFUSES (503): ' + label, async () => {
    const r = await status(b);
    assert.equal(r.status, 503, label);
    assert.match(r.text, /Preview guard: refusing to serve/);
    assert.ok(!r.text.includes('signedchange.com/') && !/[A-Za-z0-9]{30,}/.test(r.text), 'no config values echoed');
  });
}

test('REFUSES (503): PAYMENTS storage binding missing', async () => {
  const r = await status(OK, '/app.html', { kv: false });
  assert.equal(r.status, 503);
  assert.match(r.text, /PAYMENTS storage binding missing/);
});

test('refusal also covers API paths (never reaches index.js)', async () => {
  const r = await status({ ...OK, SITE_ORIGIN: 'https://signedchange.com' }, '/account/oauth/providers');
  assert.equal(r.status, 503);
});

test('/ops on the preview without its gate answers exactly like an unknown route (404), with guard headers', async () => {
  const r = await status(OK, '/ops/');
  assert.equal(r.status, 404);
  assert.deepEqual(JSON.parse(r.text), { error: 'not found' });
  assert.ok(r.headers.get('content-security-policy').includes("frame-src 'none'"));
  const r2 = await status({ ...OK, OPS_CONSOLE: 'preview-enabled' }, '/ops/me');
  assert.equal(r2.status, 404, 'flag alone (no Access config, no OPS_DB) keeps /ops closed');
});

test('API answers on the preview do not grant CORS to production origins', async () => {
  const mf = mk(OK);
  try {
    const r = await mf.dispatchFetch('http://w/account/oauth/providers', { headers: { Origin: 'https://signedchange.com' } });
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
    const same = await mf.dispatchFetch('http://w/account/oauth/providers', { headers: { Origin: 'http://w' } });
    assert.equal(same.headers.get('Access-Control-Allow-Origin'), 'http://w');
  } finally { await mf.dispose(); }
});

test.after(() => rmSync(OUT, { recursive: true, force: true }));
