// SignedChange preview guard tests (A5/A6). Run: node --test preview/test/
// Requires worker/node_modules (npm ci in worker/) for the Worker-bundle tests.
// Never prints identifier values: assertions report rule ids and file names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, existsSync, copyFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FORBIDDEN, GUARD_ID, MARKER_FILE, productionIdentifiers, scanPublic, walk, contentHash } from '../guard-rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = join(ROOT, 'site');
const BUILD = join(ROOT, 'preview', 'build-preview.mjs');
const tmp = p => mkdtempSync(join(tmpdir(), 'scpg-' + p + '-'));
const build = (site, out, extra = []) => spawnSync(process.execPath, [BUILD, '--site', site, '--out', out, ...extra], { encoding: 'utf8' });
const treeHash = dir => { const h = createHash('sha256'); for (const f of walk(dir).sort()) { h.update(relative(dir, f)); h.update(readFileSync(f)); } return h.digest('hex'); };

const OUT = tmp('out');
const siteHashBefore = treeHash(SITE);
const main = build(SITE, OUT);
const PUB = join(OUT, 'public');
const IDS = productionIdentifiers(SITE);

test('preview build succeeds on the real site', () => {
  assert.equal(main.status, 0, main.stderr);
  assert.ok(existsSync(join(PUB, 'app.html')) && existsSync(join(OUT, 'worker.js')));
});

test('production identifiers are discoverable in the PRODUCTION source (so the scan is meaningful)', () => {
  assert.deepEqual(IDS.map(i => i.id).sort(), ['prod-paypal-client-id', 'prod-paypal-plan-id']);
  const app = readFileSync(join(SITE, 'app.js'), 'utf8');
  for (const r of ['paypal-host', 'paypal-sdk-query', 'paypal-buttons', 'subscription-create', 'create-order-handler', 'hosted-checkout', 'payment-api-route'])
    assert.ok(FORBIDDEN.find(f => f.id === r).re.test(app), 'production app.js should still contain ' + r);
});

test('built preview assets contain no PayPal SDK, client ID, plan ID, checkout handler or production API origin', () => {
  const hits = scanPublic(PUB, SITE);
  assert.deepEqual(hits, [], 'forbidden references: ' + hits.map(h => h.file + '[' + h.rule + ']').join(', '));
});

test('every preview CSP meta drops PayPal sources; API constants are same-origin', () => {
  for (const f of walk(PUB).filter(f => f.endsWith('.html'))) {
    const m = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(readFileSync(f, 'utf8'));
    if (m) assert.ok(!/paypal/i.test(m[1]), relative(PUB, f));
  }
  for (const f of ['app.js', 'sign.js', 'verify.js', 'trust.js']) assert.match(readFileSync(join(PUB, f), 'utf8'), /API\s*=\s*location\.origin/, f);
});

test('app.js and app.html carry the disabled-checkout stub', () => {
  const js = readFileSync(join(PUB, 'app.js'), 'utf8'), html = readFileSync(join(PUB, 'app.html'), 'utf8');
  assert.ok(js.includes('DISABLED by the SignedChange preview guard (' + GUARD_ID + ')'));
  assert.ok(!/loadSmartSub|loadSmartLife|function pay\(/.test(js));
  assert.equal((html.match(/data-preview-guard="payments-disabled"/g) || []).length, 2);
  assert.match(html, /id="paySub" type="button" hidden disabled>/);
  assert.match(html, /id="payLife" type="button" hidden disabled>/);
  // app.js still parses
  execFileSync(process.execPath, ['--check', join(PUB, 'app.js')]);
});

test('build marker is written', () => {
  const j = JSON.parse(readFileSync(join(PUB, MARKER_FILE), 'utf8'));
  assert.equal(j.guard, GUARD_ID); assert.equal(j.paymentsDisabled, true);
});

test('build marker records dirtiness and a content hash that matches the built assets (Phase G)', () => {
  const j = JSON.parse(readFileSync(join(PUB, MARKER_FILE), 'utf8'));
  assert.equal(typeof j.sourceDirty, 'boolean');
  assert.match(j.contentSha256, /^[0-9a-f]{64}$/);
  assert.equal(contentHash(PUB), j.contentSha256);
});

test('production site/ is not modified by the preview build', () => {
  assert.equal(treeHash(SITE), siteHashBefore);
});

// ---- failure modes: re-introducing production payment resources must break the build ----
function mutated(fn) { const s = tmp('site'); cpSync(SITE, s, { recursive: true }); fn(s); return s; }
const expectFail = (s, label) => { const o = tmp('bad'); const r = build(s, o, ['--no-worker']); assert.notEqual(r.status, 0, label + ' should fail the build'); assert.match(r.stderr, /preview guard:/); assert.ok(!existsSync(join(o, 'public', MARKER_FILE)), 'no marker on failure'); return r.stderr; };

test('FAILS if the PayPal SDK script tag is added to any page', () => {
  const s = mutated(d => { const p = join(d, 'index.html'); writeFileSync(p, readFileSync(p, 'utf8').replace('</body>', '<script src="https://www.paypal.com/sdk/js?client-id=sb"></script></body>')); });
  assert.match(expectFail(s, 'sdk tag'), /index\.html \[paypal-host\]/);
});
test('FAILS if the production client ID is reintroduced in another file', () => {
  const v = IDS.find(i => i.id === 'prod-paypal-client-id').value;
  const s = mutated(d => writeFileSync(join(d, 'nav.js'), readFileSync(join(d, 'nav.js'), 'utf8') + `\nwindow.x='${v}';\n`));
  assert.match(expectFail(s, 'client id'), /nav\.js \[prod-paypal-client-id\]/);
});
test('FAILS if the production plan ID is reintroduced in another file', () => {
  const v = IDS.find(i => i.id === 'prod-paypal-plan-id').value;
  const s = mutated(d => writeFileSync(join(d, 'templates.js'), readFileSync(join(d, 'templates.js'), 'utf8') + `\nwindow.y='${v}';\n`));
  assert.match(expectFail(s, 'plan id'), /templates\.js \[(prod-paypal-plan-id|paypal-plan-id)\]/);
});
test('FAILS if a checkout handler is added outside the guarded block', () => {
  const s = mutated(d => writeFileSync(join(d, 'controls.js'), readFileSync(join(d, 'controls.js'), 'utf8') + '\nif(window.paypal)window.paypal.Buttons({createOrder:()=>1});\n'));
  assert.match(expectFail(s, 'handler'), /controls\.js \[paypal-buttons\]/);
});
test('FAILS (does not silently ship) if the app.js payment block anchors change', () => {
  const s = mutated(d => { const p = join(d, 'app.js'); writeFileSync(p, readFileSync(p, 'utf8').replace('// ---- payments (PayPal hosted checkout; card data never touches this site) ----', '// payments')); });
  assert.match(expectFail(s, 'anchor'), /payment block anchors changed/);
});
test('FAILS if the buy-section markup changes', () => {
  const s = mutated(d => { const p = join(d, 'app.html'); writeFileSync(p, readFileSync(p, 'utf8').replace('id="paySub" type="button" hidden>', 'id="paySub" type="button">')); });
  assert.match(expectFail(s, 'markup'), /app\.html #paySub/);
});
test('scanner flags a raw (unguarded) copy of site/ — i.e. deploying site/ as-is to the preview', () => {
  const rules = new Set(scanPublic(SITE, SITE).map(h => h.rule));
  for (const r of ['paypal-host', 'prod-paypal-client-id', 'prod-paypal-plan-id', 'paypal-buttons', 'subscription-create', 'hosted-checkout', 'prod-api-origin']) assert.ok(rules.has(r), r);
});

// ---- Worker preview entry (runtime, fail-closed) ----
test('preview Worker: payment routes 404, strict CSP, refuses unguarded assets or non-preview config', async () => {
  const { Miniflare } = await import(pathToFileURL(join(ROOT, 'worker', 'node_modules', 'miniflare', 'dist', 'src', 'index.js')).href);
  const assets = dir => async req => { const u = new URL(req.url); const f = join(dir, decodeURIComponent(u.pathname)); return existsSync(f) ? new Response(readFileSync(f), { status: 200 }) : new Response('nf', { status: 404 }); };
  const mk = (bindings, dir = PUB) => new Miniflare({ scriptPath: join(OUT, 'worker.js'), modulesRoot: OUT, modules: true, compatibilityDate: '2024-09-23', kvNamespaces: ['PAYMENTS'],
    durableObjects: { GIFT_LOCK: 'GiftLock' }, serviceBindings: { ASSETS: assets(dir) }, bindings: { TOKEN_SECRET: 'test-only', SITE_ORIGIN: 'http://w', ...bindings } });
  const ok = { ENVIRONMENT: 'preview', PAYPAL_API: 'http://127.0.0.1:9/', PAYPAL_VERIFY_URL: 'http://127.0.0.1:9/' };
  let mf = mk(ok);
  try {
    for (const p of ['/ipn', '/paypal-webhook', '/account/paypal-order', '/account/paypal-capture', '/account/paypal-sub', '/account/paypal-sub/x', '/anything/PayPal']) {
      const r = await mf.dispatchFetch('http://w' + p, { method: 'POST', body: '{}' });
      assert.equal(r.status, 404, p); assert.match(await r.text(), /Payments are disabled in this preview/);
    }
    const r = await mf.dispatchFetch('http://w/app.html');
    assert.equal(r.status, 200);
    const csp = r.headers.get('content-security-policy');
    for (const d of ["script-src 'self'", "frame-src 'none'", "form-action 'self'", "connect-src 'self'"]) assert.ok(csp.includes(d), d);
    assert.ok(!/paypal/i.test(csp));
    assert.equal(r.headers.get('x-signedchange-preview'), GUARD_ID);
    assert.ok(!/paypal\.com/i.test(await r.text()));
    const api = await mf.dispatchFetch('http://w/account/oauth/providers');
    assert.ok(api.headers.get('content-security-policy').includes("frame-src 'none'"));
  } finally { await mf.dispose(); }
  for (const [label, b, dir] of [['ENVIRONMENT=production', { ...ok, ENVIRONMENT: 'production' }], ['ENVIRONMENT unset', { PAYPAL_API: ok.PAYPAL_API }], ['live PAYPAL_API', { ...ok, PAYPAL_API: 'https://api-m.paypal.com' }], ['PAYPAL_API unset (live default in paypal-rest.js)', { ENVIRONMENT: 'preview', PAYPAL_VERIFY_URL: ok.PAYPAL_VERIFY_URL }], ['live PAYPAL_VERIFY_URL', { ...ok, PAYPAL_VERIFY_URL: 'https://ipnpb.paypal.com/cgi-bin/webscr' }], ['raw site/ assets (no marker)', ok, SITE]]) {
    mf = mk(b, dir);
    try { const r = await mf.dispatchFetch('http://w/app.html'); assert.equal(r.status, 503, label); assert.match(await r.text(), /Preview guard/); }
    finally { await mf.dispose(); }
  }
});

test.after(() => rmSync(OUT, { recursive: true, force: true }));
