#!/usr/bin/env node
// Post-deploy LIVE check of the public preview (read-only HTTP GETs; no Cloudflare API, no writes).
// Usage: node preview/verify-live-preview.mjs [--expect <full-commit-sha>] [--origin <url>] [--out <file.json>]
// Output is LIVE evidence only for the moment it ran; it is never a substitute for the Cloudflare
// deployment record (deployment id, version id) which must be read separately.
import { writeFileSync } from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ORIGIN = arg('--origin', 'https://signedchange-v2-preview.signedchange.workers.dev');
const EXPECT = arg('--expect', '');
if (/signedchange\.com|signedchange-unlock/i.test(ORIGIN)) { console.error('refusing: not a preview origin'); process.exit(2); }
const checks = [];
const add = (id, pass, detail) => checks.push({ id, pass: !!pass, detail });
const get = async p => { const r = await fetch(ORIGIN + p, { redirect: 'manual', headers: { 'cache-control': 'no-cache' } }); return { status: r.status, headers: r.headers, text: await r.text() }; };
const mk = await get('/preview-build.json');
let marker = null; try { marker = JSON.parse(mk.text); } catch {}
add('marker-present', mk.status === 200 && marker && marker.guard === 'sc-preview-guard/1' && marker.paymentsDisabled === true, `GET /preview-build.json -> ${mk.status}`);
if (EXPECT) add('marker-commit', marker && marker.sourceCommit === EXPECT, `marker sourceCommit ${marker ? String(marker.sourceCommit).slice(0, 12) : 'n/a'} vs expected ${EXPECT.slice(0, 12)}`);
const html = await get('/app.html');
add('app-html-200', html.status === 200, `GET /app.html -> ${html.status}`);
add('guard-header', html.headers.get('x-signedchange-preview') === 'sc-preview-guard/1', `x-signedchange-preview: ${html.headers.get('x-signedchange-preview')}`);
const csp = html.headers.get('content-security-policy') || '';
add('csp-strict', ["script-src 'self'", "connect-src 'self'", "frame-src 'none'", "form-action 'self'"].every(d => csp.includes(d)) && !/paypal/i.test(csp), 'response CSP same-origin only, no PayPal');
add('app-html-no-paypal', !/paypal(objects)?\.com/i.test(html.text), 'app.html has no PayPal host');
add('app-html-noindex', /noindex/i.test(html.text) || /noindex/i.test(html.headers.get('x-robots-tag') || ''), 'noindex present');
const js = await get('/app.js');
add('app-js-no-paypal', js.status === 200 && !/paypal(objects)?\.com|sdk\/js\?client-id=|\.Buttons\s*\(/i.test(js.text), `GET /app.js -> ${js.status}; no PayPal SDK/buttons`);
add('app-js-no-prod-api', !/signedchange-unlock\.signedchange\.workers\.dev|signedchange-app\.surge\.sh/.test(js.text), 'app.js has no production API / surge origin');
const ipn = await get('/ipn');
add('payment-route-blocked', ipn.status === 404, `GET /ipn -> ${ipn.status}`);
const res = { kind: 'LIVE HTTP evidence (read-only GETs)', origin: ORIGIN, at: new Date().toISOString(), expect: EXPECT || null, pass: checks.filter(c => c.pass).length, fail: checks.filter(c => !c.pass).length, checks };
if (arg('--out')) writeFileSync(arg('--out'), JSON.stringify(res, null, 2) + '\n');
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'} ${c.id}: ${c.detail}`);
console.log(`${res.pass} pass, ${res.fail} fail`);
process.exit(res.fail ? 1 : 0);
