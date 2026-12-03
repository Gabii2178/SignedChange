#!/usr/bin/env node
// SignedChange preview environment / deployment checker (sc-preview-env/1). Read-only: never writes,
// never calls Cloudflare, never prints secret values (findings carry rule ids and key names only).
// Usage:
//   node preview/check-preview-env.mjs                 # static: config + repo-ownership checks (CI)
//   node preview/check-preview-env.mjs --predeploy     # + built output, clean tree, branch, pushed HEAD
//   node preview/check-preview-env.mjs --config <file> [--root <dir>] [--json]
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PREVIEW_NAME = 'signedchange-v2-preview';
export const PREVIEW_ORIGIN = 'https://signedchange-v2-preview.signedchange.workers.dev';
export const BRANCH = 'Gabii2178-patch-1';
// Production identifiers: deny list only (identification, not secrets).
export const PROD = {
  worker: 'signedchange-unlock',
  kv: '5c355c98162342beba5b66c3f7c6b438',
  durableObject: '4b85e9b1b0f84b54bc39cfad5f1e5e51',
  hosts: [/(^|[./@])signedchange\.com\b/i, /signedchange-unlock\./i, /signedchange-app\.surge\.sh/i, /paypal(objects)?\.com/i],
};
const ALLOWED_TOP = new Set(['name', 'main', 'no_bundle', 'find_additional_modules', 'compatibility_date', 'compatibility_flags', 'workers_dev', 'preview_urls', 'assets', 'observability', 'kv_namespaces', 'durable_objects', 'migrations', 'vars']);
const FORBIDDEN_TOP = ['routes', 'route', 'zone_id', 'env', 'd1_databases', 'r2_buckets', 'services', 'queues', 'keep_vars', 'keep_secrets', 'tail_consumers', 'dispatch_namespaces', 'triggers', 'custom_domain'];
// Vars that must never be plain config on the preview: live payment credentials and test-only switches.
const FORBIDDEN_VARS = ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID', 'TOKEN_SECRET', 'GOOGLE_CLIENT_SECRET', 'APPLE_PRIVATE_KEY', 'MICROSOFT_CLIENT_SECRET', 'RESEND_API_KEY', 'BREVO_API_KEY',
  'OAUTH_FIXTURE', 'OAUTH_FIXTURE_BASE', 'MAIL_TRANSPORT', 'MAIL_FAIL', 'IDENTITY_MOCK', 'OPS_STAFF_FIXTURES', 'SC_TEST_FAULT', 'FX_STUB', 'FX_NOW', 'SC_ENV'];
const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/;
const SECRETISH = [/^eyJ[\w-]{10,}\.[\w-]{10,}\./, /-----BEGIN/, /^(sk|rk|re)_[A-Za-z0-9]{16,}/, /^[A-Za-z0-9+/_-]{40,}={0,2}$/];

// JSONC -> JSON: strip // and /* */ comments outside strings, then trailing commas.
export function parseJsonc(src) {
  let out = '', i = 0, inStr = false;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (inStr) { out += c; if (c === '\\') { out += n; i += 2; continue; } if (c === '"') inStr = false; i++; continue; }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2); if (i < 0) throw new Error('unterminated comment'); i += 2; continue; }
    out += c; i++;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

export function checkConfig(cfg, raw = JSON.stringify(cfg)) {
  const f = []; const bad = (rule, detail) => f.push({ rule, detail });
  if (cfg.name !== PREVIEW_NAME) bad('name', `name must be exactly ${PREVIEW_NAME}`);
  if (raw.includes(PROD.worker)) bad('prod-worker-ref', 'config mentions the production Worker name');
  if (raw.includes(PROD.kv)) bad('prod-kv-ref', 'config contains the production KV namespace ID');
  if (raw.includes(PROD.durableObject)) bad('prod-do-ref', 'config contains the production Durable Object namespace ID');
  for (const k of Object.keys(cfg)) if (!ALLOWED_TOP.has(k)) bad('unexpected-key', `top-level key "${k}" is not on the reviewed allow list`);
  for (const k of FORBIDDEN_TOP) if (k in cfg) bad('forbidden-key', `"${k}" is not allowed on the preview (routes/domains/extra storage/env overrides)`);
  if (cfg.workers_dev !== true) bad('workers-dev', 'workers_dev must be true (preview is reachable only on workers.dev)');
  if (cfg.main !== '../dist/preview/worker.js') bad('main', 'main must be the guarded bundle ../dist/preview/worker.js');
  if (cfg.no_bundle !== true) bad('no-bundle', 'no_bundle must be true (deploy the guarded, checked bundle as-is)');
  if (cfg.find_additional_modules !== false) bad('extra-modules', 'find_additional_modules must be false (else public/*.html are uploaded as Worker modules)');
  const a = cfg.assets || {};
  if (a.directory !== '../dist/preview/public') bad('assets-dir', 'assets.directory must be ../dist/preview/public (guarded output, never site/)');
  if (a.binding !== 'ASSETS' || a.run_worker_first !== true) bad('assets-worker-first', 'assets must bind ASSETS with run_worker_first=true so preview-entry.js guards every request');
  const kv = cfg.kv_namespaces || [];
  if (kv.length !== 1 || kv[0].binding !== 'PAYMENTS' || !/^[0-9a-f]{32}$/.test(kv[0].id || '')) bad('kv', 'exactly one KV binding PAYMENTS with a 32-hex preview namespace id');
  for (const k of kv) if (k.id === PROD.kv || k.preview_id === PROD.kv) bad('prod-kv', 'KV binding points at production storage');
  const dob = (cfg.durable_objects && cfg.durable_objects.bindings) || [];
  for (const d of dob) if (d.script_name) bad('do-external', `Durable Object ${d.name} uses script_name (would bind another Worker's namespace)`);
  const v = cfg.vars || {};
  if (v.ENVIRONMENT !== 'preview') bad('environment', 'vars.ENVIRONMENT must be "preview"');
  if (v.SITE_ORIGIN !== PREVIEW_ORIGIN) bad('site-origin', `vars.SITE_ORIGIN must be ${PREVIEW_ORIGIN}`);
  for (const k of ['PAYPAL_API', 'PAYPAL_VERIFY_URL']) if (!LOOPBACK.test(String(v[k] || ''))) bad('paypal-stub', `vars.${k} must be a dead loopback stub (unset falls back to live PayPal)`);
  if (/^P-[0-9A-Z]{20,}$/.test(String(v.SUB_PLAN_ID || ''))) bad('paypal-plan', 'vars.SUB_PLAN_ID has a real PayPal plan ID shape');
  if (v.RECEIVER_EMAIL && !/@(invalid|example)(\.|$)|\.invalid$|\.example$/.test(v.RECEIVER_EMAIL)) bad('receiver-email', 'vars.RECEIVER_EMAIL must be a non-deliverable placeholder');
  for (const k of FORBIDDEN_VARS) if (k in v) bad('forbidden-var', `vars.${k} must not be set on the preview (secret or test-only switch)`);
  for (const [k, val] of Object.entries(v)) {
    const s = String(val);
    if (SECRETISH.some(r => r.test(s))) bad('secret-in-config', `vars.${k} looks like a secret value (value not shown)`);
    if (k !== 'SITE_ORIGIN' && PROD.hosts.some(r => r.test(s))) bad('prod-host-var', `vars.${k} points at a production or PayPal host`);
  }
  return f;
}

// Repo-ownership: the preview pipeline must not depend on box-only paths or untracked tooling.
export const PIPELINE_FILES = ['preview/build-preview.mjs', 'preview/guard-rules.mjs', 'preview/check-preview-env.mjs', 'preview/verify-live-preview.mjs', 'preview/wrangler.preview.jsonc', 'worker/src/preview-entry.js', 'docs/V2_PREVIEW_DEPLOY_RUNBOOK.md', '.github/workflows/preview-guard.yml'];
export function checkRepo(root) {
  const f = []; const bad = (rule, detail) => f.push({ rule, detail });
  for (const rel of PIPELINE_FILES) {
    const p = join(root, rel);
    if (!existsSync(p)) { bad('missing-file', `${rel} is missing`); continue; }
    const t = readFileSync(p, 'utf8');
    if (rel === 'preview/check-preview-env.mjs') continue; // contains the deny patterns themselves
    const scan = rel.endsWith('.md') ? t.replace(/^.*box-only.*$/gim, '') : t; // docs may name the old box-only paths as history
    if (/\/workspace\/|sc-build-tools|sc-v2-cfpreview-/.test(scan)) bad('box-only-path', `${rel} references a box-only path`);
  }
  const ex = join(root, 'worker', 'wrangler.toml.example');
  if (existsSync(ex) && !/name\s*=\s*"signedchange-unlock"/.test(readFileSync(ex, 'utf8'))) bad('prod-example-changed', 'worker/wrangler.toml.example no longer describes production; do not repurpose it for preview');
  const gi = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
  for (const g of ['dist/', '.dev.vars', 'wrangler.toml']) if (!gi.split(/\r?\n/).includes(g)) bad('gitignore', `.gitignore must contain ${g}`);
  return f;
}

const git = (root, ...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' }).trim();
export async function checkPredeploy(root) {
  const f = []; const bad = (rule, detail) => f.push({ rule, detail });
  let head = '';
  try {
    head = git(root, 'rev-parse', 'HEAD');
    const br = git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
    if (br !== BRANCH) bad('branch', `checked-out branch is ${br}, expected ${BRANCH}`);
    if (git(root, 'status', '--porcelain', '--untracked-files=no')) bad('dirty-tree', 'tracked files have uncommitted changes; the deployed bundle would not match any commit');
    // Untracked files under the build inputs would be bundled but belong to no commit.
    if (git(root, 'status', '--porcelain', '--untracked-files=all', '--', 'preview', 'site', 'worker/src')) bad('untracked-input', 'build inputs (preview/, site/, worker/src/) have untracked or uncommitted files; the marker commit would not describe the bundle');
    try { execFileSync('git', ['-C', root, 'merge-base', '--is-ancestor', 'HEAD', 'origin/' + BRANCH]); } catch { bad('not-pushed', `HEAD ${head.slice(0, 7)} is not on origin/${BRANCH}`); }
  } catch { bad('git', 'not a git checkout'); }
  const pub = join(root, 'dist', 'preview', 'public'), mk = join(pub, 'preview-build.json'), wk = join(root, 'dist', 'preview', 'worker.js');
  if (!existsSync(mk) || !existsSync(wk)) { bad('no-build', 'dist/preview is missing; run node preview/build-preview.mjs'); return f; }
  const m = JSON.parse(readFileSync(mk, 'utf8'));
  if (m.guard !== 'sc-preview-guard/1' || m.paymentsDisabled !== true) bad('marker', 'build marker is not a guarded preview build');
  if (head && m.sourceCommit !== head) bad('stale-build', `build marker commit ${String(m.sourceCommit).slice(0, 7)} != HEAD ${head.slice(0, 7)}; rebuild`);
  const { scanPublic, contentHash } = await import(pathToFileURL(join(root, 'preview', 'guard-rules.mjs')).href);
  if (m.sourceDirty !== false) bad('dirty-build', 'build marker says the build inputs were not clean (sourceDirty must be false); commit, then rebuild');
  if (typeof m.contentSha256 !== 'string' || contentHash(pub) !== m.contentSha256) bad('content-mismatch', 'built assets do not match the content hash recorded in the build marker; rebuild');
  const hits = scanPublic(pub, join(root, 'site'));
  if (hits.length) bad('forbidden-output', 'built assets contain forbidden references: ' + hits.map(h => h.file + '[' + h.rule + ']').join(', '));
  const w = readFileSync(wk, 'utf8');
  for (const s of ['sc-preview-guard/1', 'Payments are disabled in this preview.', 'GiftLock']) if (!w.includes(s)) bad('bundle', `worker bundle missing guard element "${s}"`);
  return f;
}

async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const root = resolve(arg('--root', join(dirname(fileURLToPath(import.meta.url)), '..')));
  const cfgPath = resolve(arg('--config', join(root, 'preview', 'wrangler.preview.jsonc')));
  const raw = readFileSync(cfgPath, 'utf8');
  const findings = [...checkConfig(parseJsonc(raw), raw), ...checkRepo(root)];
  if (process.argv.includes('--predeploy')) findings.push(...await checkPredeploy(root));
  if (process.argv.includes('--json')) console.log(JSON.stringify({ ok: !findings.length, findings }, null, 2));
  else if (findings.length) { for (const x of findings) console.error(`FAIL [${x.rule}] ${x.detail}`); }
  else console.log(`preview env check OK (${process.argv.includes('--predeploy') ? 'static + predeploy' : 'static'}): ${cfgPath}`);
  process.exit(findings.length ? 1 : 0);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
