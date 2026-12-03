// Phase G (GAP-INT-6): the GUARDED PREVIEW BUILD of the site must make every request to its own origin and nothing else.
// Builds the preview assets into a temp dir, serves them with the local Worker, opens the real pages in headless Chrome (EN and FR)
// and records EVERY request the browser attempts (including ones the harness then aborts). Local only, nothing is deployed.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const results = [];
const t = (name, ok, info = '') => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !info ? '' : '  -> ' + info)); };
const root = new URL('../..', import.meta.url).pathname;
const out = mkdtempSync(join(tmpdir(), 'sc-preview-net-'));
execFileSync(process.execPath, [join(root, 'preview/build-preview.mjs'), '--out', out, '--no-worker'], { stdio: 'pipe' });
const pub = join(out, 'public');
process.env.SC_SITE_DIR = pub;
const { start } = await import('./phase-d-harness.mjs');
const h = await start(8804);
const FORBIDDEN_HOST = /paypal|signedchange-unlock|surge\.sh|googletagmanager|google-analytics|signedchange\.com/i;
try {
  const attempted = [];
  const pages = ['index.html', 'pricing.html', 'app.html', 'app.html#account', 'app.html#create', 'sign.html', 'verify.html', 'features.html', 'how.html', 'faq.html'];
  const apiCalls = new Set();
  for (const lang of ['en', 'fr']) for (const path of pages) {
    const pg = await h.page({ width: 1280, height: 900, lang });
    pg.on('request', r => attempted.push(r.url()));
    await pg.goto(h.ORIGIN + '/' + path, { waitUntil: 'networkidle' });
    await pg.waitForTimeout(150);
    const state = await pg.evaluate(() => ({ api: typeof API === 'undefined' ? null : API, origin: location.origin, paypal: typeof window.paypal, sdk: !!document.querySelector('script[src*="paypal"],iframe[src*="paypal"]') }));
    if (state.api !== null) t(`[${lang}] ${path}: API constant is location.origin`, state.api === state.origin, state.api);
    if (!(state.paypal === 'undefined' && !state.sdk)) t(`[${lang}] ${path}: no PayPal SDK object or frame`, false, JSON.stringify(state));
    await pg.context().close();
  }
  const offOrigin = attempted.filter(u => !(u.startsWith(h.ORIGIN + '/') || u.startsWith('data:') || u.startsWith('blob:') || u === 'about:blank'));
  for (const u of attempted) if (u.startsWith(h.ORIGIN + '/') && /^\/(account|doc|fx|verify|check|redeem)(\/|$|\?)/.test(new URL(u).pathname)) apiCalls.add(new URL(u).pathname);
  t(`browser attempted ${attempted.length} requests over 20 page loads (EN+FR): every one is same-origin (0 off-origin)`, attempted.length > 20 && offOrigin.length === 0, offOrigin.slice(0, 5).join(' | '));
  t('no attempted request names a PayPal, production-API, Surge, analytics or production-site host', !attempted.some(u => FORBIDDEN_HOST.test(new URL(u).hostname)));
  t('same-origin API paths were really exercised (' + [...apiCalls].sort().join(', ') + ')', apiCalls.size >= 1);
  t('no payment route was requested by the guarded pages', ![...apiCalls].some(p => /paypal|^\/(ipn|redeem)/.test(p)), [...apiCalls].join(','));
  // Static: every absolute http(s) URL inside the built text assets points at a non-fetching context only (link text, canonical, schema).
  const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  const js = walk(pub).filter(p => /\.(js|mjs)$/.test(p));
  const live = [];
  for (const p of js) for (const m of readFileSync(p, 'utf8').matchAll(/(?:fetch|XMLHttpRequest|import|new WebSocket|sendBeacon|\.open)\s*\(\s*['"`](https?:\/\/[^'"`]+)/g)) live.push(p.slice(pub.length) + ' ' + m[1]);
  t('no built script fetches, opens or imports an absolute external URL', live.length === 0, live.slice(0, 5).join(' | '));
  const apiConst = [];
  for (const p of js) { const s = readFileSync(p, 'utf8'); if (/\bAPI\s*=/.test(s)) apiConst.push(p.slice(pub.length) + ': ' + (/API\s*=\s*location\.origin/.test(s) || /API\s*=\s*''/.test(s) ? 'same-origin' : 'OTHER')); }
  t('every API constant in the built scripts is same-origin (' + apiConst.join('; ') + ')', apiConst.length > 0 && apiConst.every(x => x.endsWith('same-origin')), apiConst.join('; '));
} finally { await h.stop(); rmSync(out, { recursive: true, force: true }); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
