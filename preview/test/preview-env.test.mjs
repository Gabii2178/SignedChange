// Environment / deployment-mistake checks for the preview (sc-preview-env/1).
// Run: node --test preview/test/preview-env.test.mjs   (no network, no Cloudflare, no secrets)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJsonc, checkConfig, checkRepo, checkPredeploy, PROD, BRANCH } from '../check-preview-env.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CFG_PATH = join(ROOT, 'preview', 'wrangler.preview.jsonc');
const RAW = readFileSync(CFG_PATH, 'utf8');
const base = () => parseJsonc(RAW);
const rules = cfg => checkConfig(cfg).map(f => f.rule);
const expectRule = (mut, rule) => { const c = base(); mut(c); assert.ok(rules(c).includes(rule), `expected ${rule}, got ${rules(c).join(',') || 'none'}`); };

test('committed preview config passes every static rule', () => {
  assert.deepEqual(checkConfig(base(), RAW), []);
});
test('repo owns the whole preview pipeline (no box-only paths, prod example intact, gitignore)', () => {
  assert.deepEqual(checkRepo(ROOT), []);
});
test('jsonc parser keeps // inside strings', () => {
  assert.equal(base().vars.PAYPAL_API, 'http://127.0.0.1:9/');
});
test('CLI exits 0 on the committed config', () => {
  const r = spawnSync(process.execPath, [join(ROOT, 'preview', 'check-preview-env.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

// ---- deployment mistakes that must be caught ----
test('FAILS: production Worker name', () => expectRule(c => { c.name = PROD.worker; }, 'name'));
test('FAILS: production KV namespace id', () => expectRule(c => { c.kv_namespaces[0].id = PROD.kv; }, 'prod-kv'));
test('FAILS: production Durable Object namespace id anywhere', () => { const c = base(); c.vars.X = PROD.durableObject; assert.ok(rules(c).includes('prod-do-ref')); });
test('FAILS: DO bound to another script', () => expectRule(c => { c.durable_objects.bindings[0].script_name = 'other'; }, 'do-external'));
test('FAILS: routes / custom domain / env block / D1 / keep_vars', () => {
  for (const k of ['routes', 'route', 'env', 'd1_databases', 'keep_vars']) expectRule(c => { c[k] = k === 'keep_vars' ? true : []; }, 'forbidden-key');
});
test('FAILS: workers_dev disabled', () => expectRule(c => { c.workers_dev = false; }, 'workers-dev'));
test('FAILS: deploying raw site/ or an unguarded entry', () => {
  expectRule(c => { c.assets.directory = '../site'; }, 'assets-dir');
  expectRule(c => { c.main = '../worker/src/index.js'; }, 'main');
  expectRule(c => { c.no_bundle = false; }, 'no-bundle');
  expectRule(c => { delete c.find_additional_modules; }, 'extra-modules');
  expectRule(c => { c.assets.run_worker_first = false; }, 'assets-worker-first');
});
test('FAILS: ENVIRONMENT missing or production', () => {
  expectRule(c => { delete c.vars.ENVIRONMENT; }, 'environment');
  expectRule(c => { c.vars.ENVIRONMENT = 'production'; }, 'environment');
});
test('FAILS: SITE_ORIGIN pointing at production', () => expectRule(c => { c.vars.SITE_ORIGIN = 'https://signedchange.com'; }, 'site-origin'));
test('FAILS: PAYPAL_API unset (live fallback) or live / sandbox / arbitrary host', () => {
  expectRule(c => { delete c.vars.PAYPAL_API; }, 'paypal-stub');
  for (const u of ['https://api-m.paypal.com', 'https://api-m.sandbox.paypal.com', 'https://192.0.2.1/']) expectRule(c => { c.vars.PAYPAL_API = u; }, 'paypal-stub');
  expectRule(c => { c.vars.PAYPAL_VERIFY_URL = 'https://ipnpb.paypal.com/cgi-bin/webscr'; }, 'paypal-stub');
});
test('FAILS: real PayPal plan id shape', () => expectRule(c => { c.vars.SUB_PLAN_ID = 'P-' + 'A'.repeat(24); }, 'paypal-plan'));
test('FAILS: deliverable receiver email', () => expectRule(c => { c.vars.RECEIVER_EMAIL = 'owner@gmail.com'; }, 'receiver-email'));
test('FAILS: live credentials or test switches as plain vars', () => {
  for (const k of ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'TOKEN_SECRET', 'RESEND_API_KEY', 'MAIL_TRANSPORT', 'OAUTH_FIXTURE', 'IDENTITY_MOCK', 'OPS_STAFF_FIXTURES', 'SC_TEST_FAULT'])
    expectRule(c => { c.vars[k] = 'x'; }, 'forbidden-var');
});
test('FAILS: secret-looking value in any var (value never printed)', () => {
  const c = base(); c.vars.SOMETHING = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig';
  const f = checkConfig(c); assert.ok(f.some(x => x.rule === 'secret-in-config')); assert.ok(!JSON.stringify(f).includes('eyJhbGci'));
});
test('FAILS: production host in a non-origin var', () => expectRule(c => { c.vars.MAIL_FROM = 'support@signedchange.com'; }, 'prod-host-var'));
test('FAILS: unreviewed top-level key', () => expectRule(c => { c.placement = { mode: 'smart' }; }, 'unexpected-key'));
test('FAILS: box-only path re-introduced into the pipeline', () => {
  const d = mkdtempSync(join(tmpdir(), 'scenv-repo-'));
  for (const p of ['preview', 'worker/src', 'docs', '.github/workflows']) mkdirSync(join(d, p), { recursive: true });
  for (const p of ['preview/build-preview.mjs', 'preview/guard-rules.mjs', 'preview/check-preview-env.mjs', 'preview/verify-live-preview.mjs', 'preview/wrangler.preview.jsonc', 'worker/src/preview-entry.js', 'docs/V2_PREVIEW_DEPLOY_RUNBOOK.md', '.github/workflows/preview-guard.yml', 'worker/wrangler.toml.example', '.gitignore'])
    cpSync(join(ROOT, p), join(d, p));
  assert.deepEqual(checkRepo(d), []);
  writeFileSync(join(d, 'preview/build-preview.mjs'), readFileSync(join(d, 'preview/build-preview.mjs'), 'utf8') + "\n// cp /workspace/sc-v2-cfpreview-5b87e51/worker/src/preview-entry.js\n");
  assert.ok(checkRepo(d).some(f => f.rule === 'box-only-path'));
  rmSync(d, { recursive: true, force: true });
});

// ---- predeploy: built output must match a clean, pushed commit on the right branch ----
test('predeploy: clean pushed build passes; untracked inputs, stale, dirty, unpushed, wrong-branch and missing build fail', async () => {
  const d = mkdtempSync(join(tmpdir(), 'scenv-pre-')); const origin = join(d, 'origin.git'), w = join(d, 'w');
  const g = (...a) => execFileSync('git', ['-C', w, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  execFileSync('git', ['init', '-q', '--bare', origin]);
  mkdirSync(w); execFileSync('git', ['init', '-q', '-b', BRANCH, w]);
  g('config', 'user.email', 't@invalid.example'); g('config', 'user.name', 't');
  cpSync(join(ROOT, 'site'), join(w, 'site'), { recursive: true });
  mkdirSync(join(w, 'preview'));
  for (const f of ['build-preview.mjs', 'guard-rules.mjs']) cpSync(join(ROOT, 'preview', f), join(w, 'preview', f));
  cpSync(join(ROOT, '.gitignore'), join(w, '.gitignore'));
  g('add', '-A'); g('commit', '-qm', 'c1'); g('remote', 'add', 'origin', origin); g('push', '-q', 'origin', BRANCH);
  const build = () => { execFileSync(process.execPath, [join(w, 'preview', 'build-preview.mjs'), '--no-worker'], { cwd: w, stdio: 'ignore' });
    writeFileSync(join(w, 'dist', 'preview', 'worker.js'), "// stand-in bundle for the test\nconst a='sc-preview-guard/1',b='Payments are disabled in this preview.';class GiftLock{}\n"); };
  build();
  assert.deepEqual(await checkPredeploy(w), []);
  writeFileSync(join(w, 'preview', 'extra.mjs'), '// not committed\n');
  assert.ok((await checkPredeploy(w)).some(f => f.rule === 'untracked-input'));
  rmSync(join(w, 'preview', 'extra.mjs'));
  writeFileSync(join(w, 'site', 'robots.txt'), 'changed\n');
  assert.ok((await checkPredeploy(w)).some(f => f.rule === 'dirty-tree'));
  g('commit', '-qam', 'c2');
  const r2 = (await checkPredeploy(w)).map(f => f.rule);
  assert.ok(r2.includes('stale-build') && r2.includes('not-pushed'), r2.join(','));
  g('checkout', '-qb', 'main');
  assert.ok((await checkPredeploy(w)).some(f => f.rule === 'branch'));
  rmSync(join(w, 'dist'), { recursive: true, force: true });
  assert.ok((await checkPredeploy(w)).some(f => f.rule === 'no-build'));
  rmSync(d, { recursive: true, force: true });
});
