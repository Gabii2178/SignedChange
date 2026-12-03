// Phase D harness: serves site/ locally, proxies API paths to the Worker in Miniflare,
// and launches headless Chrome through Playwright. Local only: every off-origin request is aborted.
// Needs: worker/dist/worker.js (cd worker && npm ci && npx esbuild src/index.js --bundle --format=esm --outfile=dist/worker.js)
// and playwright-core (resolvable from here, or set PLAYWRIGHT_CORE to its path). Chrome: CHROME_PATH or /usr/bin/google-chrome.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import { chromePath } from '../../scripts/browser-env.mjs';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try { return require('playwright-core'); } catch {}
  return require(process.env.PLAYWRIGHT_CORE || '/workspace/pw-tools/node_modules/playwright-core');
}
export const SITE = process.env.SC_SITE_DIR || new URL('..', import.meta.url).pathname;
const ROOT = new URL('../..', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.mp4': 'video/mp4' };
const API = ['/account', '/doc', '/fx', '/verify', '/check', '/redeem'];

export async function start(port = 8791) {
  const ORIGIN = `http://127.0.0.1:${port}`;
  const { Miniflare } = require(join(ROOT, 'worker/node_modules/miniflare'));
  process.chdir(join(ROOT, 'worker'));
  const mf = new Miniflare({
    scriptPath: 'dist/worker.js', modules: true,
    kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
    bindings: { SITE_ORIGIN: ORIGIN, RECEIVER_EMAIL: 'preview@invalid.example', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:9/', TOKEN_SECRET: 'phase-d-local' },
  });
  let hop = 1;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, ORIGIN);
    if (API.some(p => url.pathname === p || url.pathname.startsWith(p + '/'))) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      headers.set('CF-Connecting-IP', '203.0.113.' + (hop++ % 200 + 1));
      try {
        const r = await mf.dispatchFetch(ORIGIN + url.pathname + url.search, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
        res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
        res.end(Buffer.from(await r.arrayBuffer()));
      } catch (e) { res.writeHead(502); res.end('{}'); }
      return;
    }
    let p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    if (p.endsWith('/')) p += 'index.html';
    const file = join(SITE, p);
    if (!file.startsWith(SITE) || !existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: true, executablePath: chromePath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  async function page({ width = 1440, height = 900, lang = 'en', theme = 'light', mobile = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
    await ctx.addInitScript(([l, t]) => { try { if (!sessionStorage.getItem('pd_init')) { sessionStorage.setItem('pd_init', '1'); localStorage.setItem('sc_lang', l); localStorage.setItem('sc_theme', t); localStorage.setItem('sc_consent', 'denied'); } } catch {} }, [lang, theme]);
    await ctx.route('**/*', route => { const u = route.request().url(); return u.startsWith(ORIGIN) || u.startsWith('data:') || u.startsWith('blob:') ? route.continue() : route.abort(); });
    const pg = await ctx.newPage();
    pg.errors = []; pg.on('pageerror', e => pg.errors.push(String(e)));
    return pg;
  }
  async function stop() { await browser.close(); server.close(); await mf.dispose(); }
  return { ORIGIN, page, stop, browser };
}
