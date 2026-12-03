#!/usr/bin/env node
// Repo-owned SignedChange preview build (replaces the box-only build-public.mjs + preview-entry.js).
// Usage: node preview/build-preview.mjs [--site <dir>] [--out <dir>] [--no-worker]
// Output (gitignored): dist/preview/public  (static assets)  and  dist/preview/worker.js (bundle).
// The production site (site/) and production Worker (worker/src/index.js) are read, never written.
// Every rewrite below is anchored: if an anchor is missing the build FAILS instead of silently
// shipping production payment wiring to the preview (requirement A6).
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GUARD_ID, MARKER_FILE, PROD_API, LEGACY_SITE, walk, scanPublic, contentHash } from './guard-rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SITE = resolve(arg('--site', join(ROOT, 'site')));
const OUT = resolve(arg('--out', join(ROOT, 'dist', 'preview')));
const PUB = join(OUT, 'public');
const fail = m => { throw new Error('preview guard: ' + m + ' — refusing to build an unsafe preview.'); };

// exact, counted replacement; a miss is a hard failure
function must(text, find, repl, count, label) {
  const n = text.split(find).length - 1;
  if (n !== count) fail(`${label}: expected ${count} anchor(s), found ${n}`);
  return text.split(find).join(repl);
}

const API_RE = /(?:const )?API\s*=\s*\(location\.hostname\s*===\s*'localhost'\s*\|\|\s*location\.hostname\s*===\s*'127\.0\.0\.1'\)\s*\?\s*location\.origin\s*:\s*'[^']*'/g;
const apiSameOrigin = m => (m.startsWith('const ') ? 'const API = location.origin' : 'API = location.origin');

const PAY_START = '// ---- payments (PayPal hosted checkout; card data never touches this site) ----';
const PAY_END = 'loadSmartLife();\n';
const PAY_STUB = [
  '// ---- payments: DISABLED by the SignedChange preview guard (' + GUARD_ID + ') ----',
  '// No PayPal SDK, client ID, plan ID, hosted form or payment API call exists in this build.',
  "['paySub','payLife'].forEach(id=>{const b=$(id);if(b){b.hidden=true;b.disabled=true}});",
  "const rmsg=t=>{$('rmsg').textContent=t};",
  "const SK='sc_sub';async function claimSub(){return false}",
  '',
].join('\n');

function transformAppJs(t) {
  const a = t.indexOf(PAY_START), b = t.indexOf(PAY_END, a);
  if (a < 0 || b < 0 || t.indexOf(PAY_START, a + 1) >= 0) fail('app.js payment block anchors changed');
  t = t.slice(0, a) + PAY_STUB + t.slice(b + PAY_END.length);
  t = must(t, `SITE='${LEGACY_SITE}'`, 'SITE=location.origin', 1, 'app.js SITE constant');
  return t;
}
function transformAppHtml(t) {
  const notice = '<p class="small" data-preview-guard="payments-disabled">Checkout is disabled in this preview. No payment can be made here.</p>';
  t = must(t, '<div id="ppSub" class="ppsub"><p class="small">Loading secure PayPal / card checkout…</p></div>', '<div id="ppSub" class="ppsub">' + notice + '</div>', 1, 'app.html #ppSub');
  t = must(t, '<div id="ppLife" class="ppsub"><p class="small">Loading secure PayPal / card checkout…</p></div>', '<div id="ppLife" class="ppsub">' + notice + '</div>', 1, 'app.html #ppLife');
  t = must(t, 'id="paySub" type="button" hidden>', 'id="paySub" type="button" hidden disabled>', 1, 'app.html #paySub');
  t = must(t, 'id="payLife" type="button" hidden>', 'id="payLife" type="button" hidden disabled>', 1, 'app.html #payLife');
  return t;
}
// Remove PayPal sources from every CSP meta tag and point the API allowance at 'self'.
function transformCsp(t) {
  return t.replace(/(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/gi, (m, a, c, z) => {
    c = c.split(PROD_API).join("'self'").split(';').map(d => d.trim().split(/\s+/).filter(tok => !/paypal/i.test(tok)).join(' ')).filter(Boolean).join('; ');
    return a + c + z;
  });
}

const SKIP = new Set(['CNAME', 'googlef788a37be151109b.html']);
function build() {
  if (!existsSync(join(SITE, 'app.js'))) fail('site directory not found: ' + SITE);
  rmSync(OUT, { recursive: true, force: true });
  let n = 0;
  for (const p of walk(SITE)) {
    const rel = relative(SITE, p).split('\\').join('/');
    if (SKIP.has(rel) || rel.startsWith('test/')) continue;
    let buf = readFileSync(p);
    if (/\.(js|mjs|html)$/.test(rel)) {
      let t = buf.toString('utf8');
      t = t.replace(API_RE, apiSameOrigin);
      if (rel === 'app.js') t = transformAppJs(t);
      if (rel === 'app.html') t = transformAppHtml(t);
      if (rel.endsWith('.html')) { t = transformCsp(t); t = t.split(PROD_API).join("'self'"); t = t.replace(/<head>/i, '<head><meta name="robots" content="noindex,nofollow">'); }
      else t = t.split(PROD_API).join('');
      buf = Buffer.from(t);
    }
    if (rel === 'ga.js') buf = Buffer.from('// preview: analytics disabled\nwindow.scLoadGA=function(){};window.scTrack=function(){};\n');
    if (rel === 'sitemap.xml') buf = Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n');
    if (rel === 'robots.txt') buf = Buffer.from('User-agent: *\nDisallow: /\n');
    const o = join(PUB, rel); mkdirSync(dirname(o), { recursive: true }); writeFileSync(o, buf); n++;
  }
  const hits = scanPublic(PUB, SITE);
  if (hits.length) { rmSync(OUT, { recursive: true, force: true }); fail('forbidden production payment/API references in output: ' + hits.map(h => h.file + ' [' + h.rule + ']').join(', ')); }
  let commit = 'unknown'; try { commit = execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
  // Phase G: the marker used to name HEAD even for an uncommitted tree. It now also says whether the inputs were dirty and carries a
  // hash of the exact built assets, so the marker can never silently misattribute content to a commit.
  let dirty = false; try { dirty = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--untracked-files=all', '--', 'preview', 'site', 'worker/src', 'scripts', 'worker/package.json', 'worker/package-lock.json'], { encoding: 'utf8' }).trim().length > 0; } catch { dirty = true; }
  writeFileSync(join(PUB, MARKER_FILE), JSON.stringify({ guard: GUARD_ID, sourceCommit: commit, sourceDirty: dirty, contentSha256: contentHash(PUB), files: n, paymentsDisabled: true }, null, 2) + '\n');
  return n;
}

function bundleWorker() {
  const esb = join(ROOT, 'worker', 'node_modules', '.bin', 'esbuild');
  if (!existsSync(esb)) fail('worker/node_modules missing; run npm ci in worker/ or pass --no-worker');
  execFileSync(esb, [join(ROOT, 'worker', 'src', 'preview-entry.js'), '--bundle', '--format=esm', '--outfile=' + join(OUT, 'worker.js'), '--log-level=warning'], { stdio: 'inherit' });
  const w = readFileSync(join(OUT, 'worker.js'), 'utf8');
  for (const s of [GUARD_ID, 'Payments are disabled in this preview.', "frame-src 'none'", 'GiftLock']) if (!w.includes(s)) fail('worker bundle is missing guard element: ' + s);
}

const files = build();
if (!process.argv.includes('--no-worker')) bundleWorker();
console.log(`preview build OK: ${files} files -> ${relative(process.cwd(), PUB) || PUB}; guard ${GUARD_ID}; 0 forbidden references`);
