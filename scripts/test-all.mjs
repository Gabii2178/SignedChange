#!/usr/bin/env node
// SignedChange consolidated local test runner (R15). Local only: Miniflare + headless Chrome.
// No secrets, no network to Cloudflare, no deploy, no real email, no payment provider.
// Usage: node scripts/test-all.mjs [--group worker,payment-local,ops,preview,site,browser] [--only name,name] [--json out.json] [--no-build]
// npm test (root package.json) runs this file.
// Suites run one at a time (several use fixed local ports: 8765/8766/8775/8796/8798...).
// Excluded on purpose: worker/test/live.mjs (it calls the PRODUCTION Worker; never run from CI or this runner).
// A suite passes only if: exit 0, no FAIL / "not ok" line, and at least one counted check.
// Counting per suite kind:
//   lines : count lines starting "PASS"/"FAIL"
//   tap   : node --test --test-reporter=tap, read "# pass N" / "# fail N"
//   ratio : read the "N/M ..." summary line the suite prints (pass=N, fail=M-N)
//   exit  : single check, pass when exit 0 and the expected OK text is printed
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const W = join(ROOT, 'worker');
const lines = (group, name, cwd, file) => ({ group, name, cwd, argv: [file], kind: 'lines' });
const SUITES = [
  ...['run', 'accounts', 'oauth', 'access', 'lifecycle', 'lifecycle-draft', 'reliability', 'confirming', 'phase4', 'phase5',
    'trust', 'three-fixes', 'm5-audit', 'phase-e', 'email', 'email-phase-c', 'email-r6', 'rate-limit', 'compare-render',
    'v2', 'v3', 'gift', 'phase-g', 'phase1-security', 'ratelimit-shared', 'phase1-testing-gaps',
    'phase1-claim-oauth-regressions', 'phase1-session-race-regressions', 'phase1-testing-defects', 'phase1-closure-regressions'].map(n => lines('worker', n, W, 'test/' + n + '.mjs')),
  { group: 'worker', name: 'sign-race', cwd: W, argv: ['test/sign-race.mjs'], kind: 'ratio', re: /^(\d+)\/(\d+) simultaneous signs kept one fingerprint/m },
  ...['life', 'smartsub', 'billing-d1', 'billing-phase2', 'billing-phase5', 'billing-ops'].map(n => lines('payment-local', n, W, 'test/' + n + '.mjs')),
  lines('ops', 'ops-access', W, 'src/ops/tests/ops-access.test.mjs'),
  lines('ops', 'ops-integration', W, 'src/ops/tests/ops-integration.test.mjs'),
  { group: 'preview', name: 'preview-guard+env', cwd: ROOT, argv: ['--test', '--test-reporter=tap', 'preview/test/preview-guard.test.mjs', 'preview/test/preview-env.test.mjs'], kind: 'tap' },
  { group: 'preview', name: 'preview-runtime', cwd: ROOT, argv: ['--test', '--test-reporter=tap', 'preview/test/preview-runtime.test.mjs'], kind: 'tap' },
  { group: 'preview', name: 'check-preview-env', cwd: ROOT, argv: ['preview/check-preview-env.mjs'], kind: 'exit', re: /preview env check OK/ },
  { group: 'site', name: 'i18n-coverage', cwd: ROOT, argv: ['site/test/i18n-coverage.mjs'], kind: 'exit', re: /missing 0/ },
  lines('site', 'fr-coverage', ROOT, 'site/test/fr-coverage.mjs'),
  lines('site', 'fr-render', ROOT, 'site/test/fr-render.mjs'),
  lines('browser', 'rc-hardening', ROOT, 'site/test/rc-hardening.mjs'),
  lines('browser', 'trust-browser', ROOT, 'site/test/trust-browser.mjs'),
  lines('browser', 'v2-acceptance', ROOT, 'site/test/v2-acceptance.mjs'),
  lines('browser', 'phase-d-ui', ROOT, 'site/test/phase-d-ui.mjs'),
  lines('browser', 'owner-approval', ROOT, 'site/test/owner-approval.mjs'),
  lines('browser', 'preview-network', ROOT, 'site/test/preview-network.mjs'),
  lines('browser', 'oauth-handoff-browser', ROOT, 'site/test/oauth-handoff-browser.mjs'),
  lines('browser', 'm4-browser', ROOT, 'site/test/m4-browser.mjs'),
  { ...lines('browser', 'm4-browser-shared-ip', ROOT, 'site/test/m4-browser.mjs'), env: { SC_M4_SHARED_IP: '1' } },
];
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : ''; };
const groups = opt('--group') ? opt('--group').split(',') : null;
const names = opt('--only') ? opt('--only').split(',') : null;
const jsonOut = opt('--json');
const timeoutMs = Number(process.env.SC_TEST_TIMEOUT_MS || 600000);
const artifacts = process.env.SC_ARTIFACT_DIR || join(ROOT, '.test-artifacts');

if (!args.includes('--no-build')) {
  // Every worker/browser suite loads worker/dist/worker.js; rebuild it from src so results describe this tree.
  const esb = join(W, 'node_modules', '.bin', 'esbuild');
  const b = spawnSync(esb, ['src/index.js', '--bundle', '--format=esm', '--outfile=dist/worker.js', '--log-level=error'], { cwd: W, encoding: 'utf8' });
  if (b.status !== 0) { console.error('build failed: worker/dist/worker.js\n' + (b.stderr || b.stdout)); process.exit(2); }
  console.log('built worker/dist/worker.js from worker/src/index.js');
}

const rows = [];
for (const s of SUITES) {
  if (groups && !groups.includes(s.group)) continue;
  if (names && !names.includes(s.name)) continue;
  const file = join(s.cwd, s.argv[s.argv.length - 1]);
  if (!existsSync(file)) { rows.push({ group: s.group, name: s.name, status: 'MISSING', pass: 0, fail: 0, exit: null }); console.log('MISSING ' + s.name); continue; }
  const t0 = Date.now();
  const r = spawnSync(process.execPath, s.argv, { cwd: s.cwd, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, SC_ARTIFACT_DIR: artifacts, ...(s.env || {}) } });
  const out = (r.stdout || '') + (r.stderr || '');
  let pass = 0, fail = 0;
  if (s.kind === 'tap') { pass = +(/^# pass (\d+)/m.exec(out) || [0, 0])[1]; fail = +(/^# fail (\d+)/m.exec(out) || [0, 0])[1]; }
  else if (s.kind === 'ratio') { const m = s.re.exec(out); if (m) { pass = +m[1]; fail = +m[2] - +m[1]; } }
  else if (s.kind === 'exit') { if (s.re.test(out) && r.status === 0) pass = 1; else fail = 1; }
  else { pass = (out.match(/^PASS\b/gm) || []).length; fail = (out.match(/^FAIL\b/gm) || []).length; }
  const notOk = (out.match(/^not ok\b/gm) || []).length;
  const ok = r.status === 0 && fail === 0 && notOk === 0 && pass > 0;
  const status = ok ? 'PASS' : (r.error && r.error.code === 'ETIMEDOUT' ? 'TIMEOUT' : 'FAIL');
  const row = { group: s.group, name: s.name, status, pass, fail, exit: r.status, ms: Date.now() - t0, env: s.env || undefined,
    failures: out.split('\n').filter(l => /^FAIL\b|^not ok\b/.test(l)).slice(0, 20).map(l => l.slice(0, 300)), tail: ok ? '' : out.split('\n').slice(-15).join('\n').slice(0, 3000) };
  rows.push(row);
  console.log(`${status.padEnd(7)} ${s.group.padEnd(13)} ${s.name.padEnd(22)} pass=${pass} fail=${fail} exit=${r.status} ${Math.round(row.ms / 1000)}s`);
  for (const f of row.failures) console.log('        ' + f);
  if (!ok && !row.failures.length) console.log(row.tail.split('\n').map(l => '        | ' + l).join('\n'));
}
const bad = rows.filter(r => r.status !== 'PASS');
console.log(`\nSuites: ${rows.length - bad.length}/${rows.length} passing. Checks: ${rows.reduce((a, r) => a + r.pass, 0)} pass, ${rows.reduce((a, r) => a + r.fail, 0)} fail (this tree only, local).`);
if (jsonOut) { mkdirSync(dirname(resolve(jsonOut)), { recursive: true }); writeFileSync(jsonOut, JSON.stringify(rows, null, 2)); }
process.exit(bad.length ? 1 : 0);
