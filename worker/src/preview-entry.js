// SignedChange V2 preview Worker entry (repo-owned preview guard, sc-preview-guard/1).
// Deployed ONLY as signedchange-v2-preview. The production Worker keeps main = src/index.js and
// never loads this file, so production behaviour is unchanged.
// Guarantees, all fail-closed:
//  1. Payment routes (and any path containing "paypal") answer 404 and never reach index.js.
//  2. Every response carries a strict CSP: scripts, frames and connections are same-origin only,
//     forms may only post to this origin, so no PayPal SDK, button frame or hosted form can run.
//  3. The Worker refuses to serve (503) unless ENVIRONMENT=preview, PAYPAL_API and PAYPAL_VERIFY_URL
//     are set to non-PayPal stubs, and the assets were produced by preview/build-preview.mjs
//     (marker file present).
import app, { GiftLock } from './index.js';
export { GiftLock };

const PREVIEW_GUARD_ID = 'sc-preview-guard/1';
const PREVIEW_MARKER = '/preview-build.json';
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', pdf: 'application/pdf', mp4: 'video/mp4', webmanifest: 'application/manifest+json', xml: 'application/xml', txt: 'text/plain; charset=utf-8', json: 'application/json', woff2: 'font/woff2', ico: 'image/x-icon' };
const API = ['/account', '/doc', '/redeem', '/verify', '/check', '/fx'];
const BLOCKED = ['/ipn', '/paypal-webhook', '/account/paypal-order', '/account/paypal-capture', '/account/paypal-sub'];
const PREVIEW_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self'; connect-src 'self'; frame-src 'none'; form-action 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
const EXTRA = { 'x-robots-tag': 'noindex, nofollow', 'x-signedchange-preview': PREVIEW_GUARD_ID, 'content-security-policy': PREVIEW_CSP };

function withHeaders(res, extra) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) r.headers.set(k, v);
  return r;
}
const jsonRes = (status, body) => withHeaders(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }), EXTRA);

function isPaymentPath(P) {
  return BLOCKED.some(b => P === b || P.startsWith(b + '/')) || /paypal/i.test(P);
}
function configProblem(env) {
  if (!env || env.ENVIRONMENT !== 'preview') return 'ENVIRONMENT is not "preview"';
  // paypal-rest.js falls back to the live PayPal API when PAYPAL_API is unset, so both must be
  // explicitly set to a non-PayPal stub on the preview.
  for (const k of ['PAYPAL_API', 'PAYPAL_VERIFY_URL']) {
    if (!env[k]) return k + ' is not set to a preview stub';
    if (/paypal\.com/i.test(String(env[k]))) return k + ' points at a live PayPal endpoint';
  }
  if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') return 'ASSETS binding missing';
  return '';
}
let markerOk = false;
async function checkMarker(env, url) {
  if (markerOk) return true;
  try {
    const r = await env.ASSETS.fetch(new Request(new URL(PREVIEW_MARKER, url)));
    if (r.status !== 200) return false;
    const j = await r.json();
    markerOk = j && j.guard === PREVIEW_GUARD_ID && j.paymentsDisabled === true;
  } catch { markerOk = false; }
  return markerOk;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const P = url.pathname;
    if (isPaymentPath(P)) return jsonRes(404, { ok: false, error: 'Payments are disabled in this preview.' });
    const problem = configProblem(env);
    if (problem) return jsonRes(503, { ok: false, error: 'Preview guard: refusing to serve (' + problem + ').' });
    if (!(await checkMarker(env, url))) return jsonRes(503, { ok: false, error: 'Preview guard: assets were not produced by preview/build-preview.mjs.' });
    if (API.some(p => P === p || P.startsWith(p + '/'))) {
      const res = await app.fetch(req, env, ctx);
      return withHeaders(res, { ...EXTRA, 'cache-control': 'no-store' });
    }
    let areq = req;
    if (P.endsWith('/')) { const u = new URL(url); u.pathname = P + 'index.html'; areq = new Request(u, req); }
    const res = await env.ASSETS.fetch(areq);
    const ext = (areq === req ? P : P + 'index.html').split('.').pop().toLowerCase();
    const extra2 = TYPES[ext] && res.status < 400 ? { 'content-type': TYPES[ext] } : {};
    return withHeaders(res, /\.(html|js|css)$|\/$/.test(P) ? { ...EXTRA, ...extra2, 'cache-control': 'no-store' } : { ...EXTRA, ...extra2 });
  },
};
