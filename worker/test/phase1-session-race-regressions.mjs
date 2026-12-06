// Phase 1 regression tests for SC Scout findings SEC-25 (revocation undone by a stale sliding renewal) and
// SEC-26 (concurrent logins drop a session from the session index). Source: scratch/proof-sessions.mjs (SC Scout).
// WRITTEN TO PASS ONCE THE BUGS ARE FIXED. Against f4f1231 they are EXPECTED TO FAIL.
// Two layers:
//   A. Direct tests of src/accounts.js (bundled with esbuild at run time) on an in-memory KV mock that models Workers KV
//      staleness (SEC-25) and latency (SEC-26). Outcome-based assertions, so a fix that moves revocation to another key passes.
//      Limitation: the mock env has only PAYMENTS. A fix that needs a Durable Object binding (GIFT_LOCK) will make layer A throw;
//      in that case rely on layer B and update the mock env, flagging it to the coordinator.
//   B. Black-box through the real Worker in Miniflare (real DO bindings): parallel logins then password reset.
// No network, no secrets, MAIL_TRANSPORT=fake. Registered in scripts/test-all.mjs (worker group) at Phase 1 integration.
import { Miniflare } from 'miniflare';
import { buildSync } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const tmp = mkdtempSync(join(tmpdir(), 'sc-sessrace-'));
buildSync({ entryPoints: [fileURLToPath(new URL('../src/accounts.js', import.meta.url))], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'accounts.bundle.mjs'), logLevel: 'error' });
const A = await import(pathToFileURL(join(tmp, 'accounts.bundle.mjs')).href);
rmSync(tmp, { recursive: true, force: true });

function kvMock() {
  const m = new Map(); const stale = new Map(); let delay = 0;
  const pause = () => delay ? new Promise(r => setTimeout(r, delay)) : null;
  return { m, stale, setDelay: d => { delay = d; },
    async get(k, type) { await pause(); const v = stale.has(k) ? stale.get(k) : m.get(k); if (v == null) return null; return type === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { await pause(); m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list() { return { keys: [], list_complete: true }; } };
}
// Closure (SEC-14): reset/verify now spend the token on the GIFT_LOCK DO first. Minimal in-memory model of the
// existing DO counter ops ('use' with a limit, 'unuse', 'get'); serialised like a real DO per name.
function giftLockMock() {
  const counts = new Map();
  return {
    idFromName: name => name,
    get: name => ({ fetch: async (_u, init) => {
      const b = JSON.parse(init.body); const n = counts.get(name) || 0;
      if (b.op === 'use') { if (b.limit != null && n >= b.limit) return Response.json({ ok: false, n }); counts.set(name, n + 1); return Response.json({ ok: true, n: n + 1 }); }
      if (b.op === 'unuse') { if (n > 0) counts.set(name, n - 1); return Response.json({ ok: true }); }
      if (b.op === 'get') return Response.json({ ok: true, n });
      return Response.json({ ok: false }, { status: 400 });
    } }),
  };
}
const R = tok => { const hs = new Map([['User-Agent', 'regress'], ['Authorization', tok ? 'Bearer ' + tok : '']]); return { headers: { get: k => hs.get(k) || null } }; };
const h = {};
const day = 86400e3;

// ---- SEC-25: logout must not be undone by a renewal that read the pre-logout record ----
{
  const kv = kvMock(); const env = { PAYMENTS: kv };
  await kv.put('acct:acctA', JSON.stringify({ email: 'a@example.com', emailVerified: true, created: new Date().toISOString() }));
  const s = await A.createSession(env, 'acctA', R());
  const key = 'sess:' + s.id;
  const rec = JSON.parse(kv.m.get(key)); rec.exp = Date.now() + 3 * day; rec.created = new Date(Date.now() - 11 * day).toISOString(); kv.m.set(key, JSON.stringify(rec)); // near expiry: next read renews
  t('SEC-25 setup: the session record is near expiry (renewal pending) and not revoked', JSON.parse(kv.m.get(key)).revoked !== true && JSON.parse(kv.m.get(key)).exp - Date.now() < 7 * day);
  kv.stale.set(key, kv.m.get(key)); // an edge location keeps serving the pre-logout record
  await A.logout(R(s.token), env, h, s.id);
  await A.readSession(env, R(s.token)); // request served from the stale copy (may be accepted: eventual consistency), triggers a renewal write
  kv.stale.clear(); // consistent reads from now on
  const after = await A.readSession(env, R(s.token));
  t('SEC-25 once reads are consistent again the logged-out token is refused', after === null);
}
// Same with revoke-by-id and with password reset's revoke-all path (via logout of every listed session).
{
  const kv = kvMock(); const env = { PAYMENTS: kv };
  await kv.put('acct:acctC', JSON.stringify({ email: 'c@example.com', emailVerified: true, created: new Date().toISOString() }));
  const s = await A.createSession(env, 'acctC', R());
  const key = 'sess:' + s.id;
  const rec = JSON.parse(kv.m.get(key)); rec.exp = Date.now() + 2 * day; rec.created = new Date(Date.now() - 12 * day).toISOString(); kv.m.set(key, JSON.stringify(rec));
  kv.stale.set(key, kv.m.get(key));
  await A.revokeSession(Object.assign(R(s.token), { json: async () => ({ id: s.id }) }), env, h, { id: 'acctC', session: 'other' });
  await A.readSession(env, R(s.token));
  kv.stale.clear();
  t('SEC-25 a session revoked by id is not resurrected by a stale renewal', (await A.readSession(env, R(s.token))) === null);
}

// ---- SEC-26: parallel logins must all stay revocable (none may fall out of the index and survive revoke-all) ----
{
  const kv = kvMock(); const env = { PAYMENTS: kv, GIFT_LOCK: giftLockMock() };
  await kv.put('acct:acctB', JSON.stringify({ email: 'b@example.com', emailVerified: true, created: new Date().toISOString() }));
  kv.setDelay(5);
  const sessions = await Promise.all([1, 2, 3, 4, 5, 6].map(() => A.createSession(env, 'acctB', R())));
  kv.setDelay(0);
  const ix = JSON.parse(kv.m.get('sessix:acctB') || '[]'); console.log('INFO index holds ' + ix.length + ' of ' + sessions.length + ' parallel sessions');
  // Run the real password-reset handler (seeded with a one-time reset record) so any valid revoke-all design is exercised.
  const rtok = 'r'.repeat(43);
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('rst:' + rtok))).toString('hex');
  await kv.put('rst:' + digest, JSON.stringify({ acct: 'acctB', exp: Date.now() + 3600e3 }));
  const resetReq = Object.assign(R(), { json: async () => ({ token: rtok, password: 'brand new password 77' }) });
  const resetOut = await A.reset(resetReq, env, h);
  t('SEC-26 (mock) setup: the reset handler accepted the seeded reset record (' + resetOut.status + ')', resetOut.status === 200);
  const survivors = [];
  for (const s of sessions) if (await A.readSession(env, R(s.token))) survivors.push(s.id);
  t('SEC-26 (mock) after the real password reset no session from the parallel burst is still valid (' + survivors.length + ' survive)', survivors.length === 0);
}

// ---- SEC-26 black-box: parallel real logins, then a real password reset must kill every one of them ----
{
  const O = 'https://signedchange-app.surge.sh';
  const mf = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
    bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'r@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'regress', MAIL_TRANSPORT: 'fake' } });
  const kv = await mf.getKVNamespace('PAYMENTS');
  let n = 0;
  const call = async (p, o = {}) => { const r = await mf.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.' + (1 + (n++ % 250)), ...(o.headers || {}) } }); const text = await r.text(); let body = {}; try { body = JSON.parse(text); } catch { body = {}; } return { status: r.status, body }; };
  const post = (p, obj, o = {}) => call(p, { method: 'POST', body: JSON.stringify(obj), ...o });
  const tokenFor = async (kind, to) => { let best = null; for (const k of (await kv.list({ prefix: 'mailauth:' })).keys) { const row = JSON.parse(await kv.get(k.name)); if (row && row.kind === kind && row.to === to && (!best || row.at >= best.at)) best = row; } return best ? best.token : ''; };
  await post('/account/register', { email: 'par@example.com', password: 'correct horse battery' });
  await post('/account/verify', { token: await tokenFor('verify', 'par@example.com') });
  const logins = await Promise.all(Array.from({ length: 8 }, () => post('/account/login', { email: 'par@example.com', password: 'correct horse battery' })));
  const toks = logins.map(l => l.body.session).filter(Boolean);
  const ixIds = JSON.parse(await kv.get('sessix:' + (await kv.list({ prefix: 'sessix:' })).keys[0].name.slice(7)) || '[]');
  const before = [];
  for (const tk of toks) before.push((await call('/account/me', { headers: { Authorization: 'Bearer ' + tk } })).status);
  await post('/account/forgot', { email: 'par@example.com' });
  const rst = await tokenFor('reset', 'par@example.com');
  const reset = await post('/account/reset', { token: rst, password: 'brand new password 77' });
  const survivors = [];
  for (const tk of toks) if ((await call('/account/me', { headers: { Authorization: 'Bearer ' + tk } })).status === 200) survivors.push(1);
  t('SEC-26 (black-box) setup: 8 parallel logins gave 8 working sessions and the reset was accepted (' + toks.length + '/' + before.filter(c => c === 200).length + '/' + reset.status + ')', toks.length === 8 && before.every(c => c === 200) && reset.status === 200);
  t('SEC-26 (black-box) after password reset none of the 8 parallel sessions still works (' + survivors.length + ' survive, index held ' + ixIds.length + ')', survivors.length === 0);
  await mf.dispose();
}

console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
