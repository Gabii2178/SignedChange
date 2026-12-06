// S2-F1 (Inspector stage 2): the `#session=` hand-off in site/app.js, in headless Chrome with the real app.js.
// Local only: local server + Miniflare Worker through phase-d-harness (every off-origin request is aborted). No real Google.
// Checks: a cold tab rejects a crafted fragment; a crafted fragment with a guessed/wrong one-time value is rejected;
// the real click starts sign-in with a one-time value in the start URL and a pending marker; the matching fragment is accepted;
// the marker is single use (a second crafted fragment in the same tab is refused); the marker is cleared on any later page load.
import { start } from './phase-d-harness.mjs';
const results = [];
const t = (name, ok, info = '') => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !info ? '' : '  -> ' + info)); };
const h = await start(8806);
const TOKEN = 'v2s.abcDEF123.' + 'S'.repeat(32);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Records every localStorage.setItem('sc_session', ...) the page makes, and the Authorization headers of API calls.
async function newPage() {
  const pg = await h.page({ width: 1100, height: 900 });
  await pg.addInitScript(() => {
    window.__sc = JSON.parse(sessionStorage.getItem('__sc_log') || '[]');
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'sc_session') { window.__sc.push(String(v)); try { sessionStorage.setItem('__sc_log', JSON.stringify(window.__sc)); } catch {} } return set.call(this, k, v); };
  });
  pg.auth = [];
  await pg.context().route('**/account/**', route => {
    const r = route.request(); const a = r.headers().authorization; if (a) pg.auth.push(a);
    const u = new URL(r.url());
    if (u.pathname === '/account/oauth/providers') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, providers: { google: 'ready' } }) });
    if (u.pathname === '/account/oauth/google/start') return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>start reached</p>' });
    if (u.pathname === '/account/sessions') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sessions: [] }) });
    return route.continue();
  });
  return pg;
}
const stored = pg => pg.evaluate(() => (window.__sc || []).slice());
const marker = pg => pg.evaluate(() => sessionStorage.getItem('sc_oauth_pending'));
try {
  // 1. cold tab, crafted fragment with a well-formed one-time value
  let pg = await newPage();
  await pg.goto(h.ORIGIN + '/app.html#session=' + TOKEN + '&n=' + 'A'.repeat(24), { waitUntil: 'networkidle' });
  t('a cold tab rejects a crafted #session= link (nothing stored, fragment removed)', (await stored(pg)).length === 0 && !(await pg.evaluate(() => localStorage.getItem('sc_session'))) && (await pg.evaluate(() => location.hash)) === '#account');
  // 2. the link without a one-time value is not even accepted by the pattern
  await pg.goto(h.ORIGIN + '/app.html#session=' + TOKEN, { waitUntil: 'networkidle' });
  await pg.reload({ waitUntil: 'networkidle' });
  t('a #session= link without the one-time value is refused', (await stored(pg)).length === 0);
  await pg.context().close();

  // 3. the real click: starts sign-in, sets the marker and puts the one-time value in the start URL
  pg = await newPage();
  await pg.goto(h.ORIGIN + '/app.html#account', { waitUntil: 'networkidle' });
  await pg.waitForFunction(() => { const b = document.getElementById('oauthGoogle'); return b && b.dataset.state === 'ready'; }, null, { timeout: 15000 });
  const startReq = pg.waitForRequest(r => new URL(r.url()).pathname === '/account/oauth/google/start', { timeout: 15000 });
  await pg.click('#oauthGoogle');
  const sreq = await startReq;
  const su = new URL(sreq.url());
  const pend = JSON.parse((await marker(pg)) || 'null');
  const nval = su.searchParams.get('n') || '';
  t('clicking Google starts sign-in with a one-time value that matches the pending marker', !!pend && pend.n === nval && /^[\w-]{16,64}$/.test(nval) && Number.isFinite(pend.t) && su.searchParams.get('return') === h.ORIGIN + '/app.html#account', JSON.stringify({ pend, q: su.search }));

  // 4. wrong one-time value in the starting tab: refused, and the marker is spent
  await pg.goto(h.ORIGIN + '/app.html#account', { waitUntil: 'networkidle' }); // fresh load clears the marker
  t('a later page load clears the pending marker (same-origin success, back button, abandoned sign-in)', (await marker(pg)) === null);

  // 5. full happy path in a fresh start: matching fragment accepted once
  await pg.waitForFunction(() => { const b = document.getElementById('oauthGoogle'); return b && b.dataset.state === 'ready'; }, null, { timeout: 15000 });
  const req2 = pg.waitForRequest(r => new URL(r.url()).pathname === '/account/oauth/google/start', { timeout: 15000 });
  await pg.click('#oauthGoogle');
  const n2 = new URL((await req2).url()).searchParams.get('n');
  await pg.goto(h.ORIGIN + '/app.html#session=' + TOKEN + '&n=' + 'B'.repeat(24), { waitUntil: 'networkidle' });
  const wrong = await stored(pg);
  t('in the starting tab a fragment with the wrong one-time value is refused', wrong.length === 0);
  // marker was consumed by that load, so even the right value is now refused (single use)
  await pg.goto(h.ORIGIN + '/app.html#session=' + TOKEN + '&n=' + n2, { waitUntil: 'networkidle' });
  t('the marker is single use: the right value after a spent marker is refused', (await stored(pg)).length === 0);

  // 6. accepted path: start, then return with the matching value
  await pg.goto(h.ORIGIN + '/app.html#account', { waitUntil: 'networkidle' });
  await pg.waitForFunction(() => { const b = document.getElementById('oauthGoogle'); return b && b.dataset.state === 'ready'; }, null, { timeout: 15000 });
  const req3 = pg.waitForRequest(r => new URL(r.url()).pathname === '/account/oauth/google/start', { timeout: 15000 });
  await pg.click('#oauthGoogle');
  const n3 = new URL((await req3).url()).searchParams.get('n');
  await pg.goto(h.ORIGIN + '/app.html#session=' + TOKEN + '&n=' + n3, { waitUntil: 'networkidle' });
  await sleep(300);
  const ok = await stored(pg);
  t('the matching hand-off is accepted once: session stored, fragment removed, marker cleared', ok.length === 1 && ok[0] === TOKEN && (await pg.evaluate(() => location.hash)) === '#account' && (await marker(pg)) === null);
  // a crafted link afterwards in the same tab
  await pg.goto(h.ORIGIN + '/app.html#session=' + 'v2s.evil99999.' + 'E'.repeat(32) + '&n=' + n3, { waitUntil: 'networkidle' });
  const after = await stored(pg);
  t('after a successful hand-off the same tab cannot accept a crafted #session= (replayed one-time value)', after.length === 1 && after[0] === TOKEN);
  await pg.context().close();
} finally { await h.stop(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
