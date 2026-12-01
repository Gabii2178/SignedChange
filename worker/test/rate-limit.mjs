// R9 hybrid rate-limit regression suite (GAP-A5-5 / D-6). Local Miniflare only.
// Proves both directions on the real Worker bundle (dist/worker.js):
//   abuse protection kept: anonymous 60/min per IP, invalid-credential lockout, per-IP ceiling, per-account limit;
//   legitimate access fixed: an authenticated document list is not refused because other traffic shared the IP.
// Every 429 carries Retry-After (seconds). Exit 1 on any FAIL.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const O = 'http://127.0.0.1:8799';
const mf = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'x@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'rl' } });
const res = []; const t = (n, ok, d = '') => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' (' + d + ')' : '')); };
const req = (ip, p, o = {}) => mf.dispatchFetch(O + p, { method: o.method || 'GET', body: o.body ? JSON.stringify(o.body) : undefined,
  headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(o.auth ? { Authorization: o.auth } : {}) } });
const bearer = a => 'Bearer ' + a.id + '.' + a.key;
const J = async r => { try { return await r.json(); } catch { return {}; } };
async function newAcct(ip) { return J(await req(ip, '/account/new', { method: 'POST' })); }
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Add a valve', price: '10.00', currency: 'USD', date: '2026-11-07', title: 'Valve' };
async function burst(n, fn) { const out = []; for (let i = 0; i < n; i++) out.push(await fn(i)); return out; }

// 1. Anonymous protection unchanged: 60 per minute per IP on /doc/* and /account/*.
{
  const ip = '198.51.100.1';
  const codes = await burst(61, () => req(ip, '/account/me').then(r => r.status));
  const last = await req(ip, '/account/me');
  t('1 anonymous: first 60 requests are answered normally (401 auth), not limited', codes.slice(0, 60).every(c => c === 401), codes.slice(0, 60).filter(c => c !== 401).length + ' unexpected');
  t('1 anonymous: request 61+ from the same IP is limited (429)', codes[60] === 429 && last.status === 429);
  const ra = Number(last.headers.get('Retry-After'));
  t('1 anonymous: 429 carries a Retry-After between 1 and 60 seconds', ra >= 1 && ra <= 60, String(ra));
  t('1 anonymous: other IPs are unaffected', (await req('198.51.100.2', '/account/me')).status === 401);
}
// 2. A bogus bearer credential is treated as anonymous AND trips the auth-failure lockout before more lookups.
{
  const ip = '198.51.100.3';
  const fake = 'Bearer ' + 'a'.repeat(24) + '.' + 'b'.repeat(43);
  const codes = await burst(12, () => req(ip, '/account/me', { auth: fake }).then(r => r.status));
  t('2 invalid credential: first 8 are 401, then 429 (no bypass of the anonymous limit via a fake header)', codes.slice(0, 8).every(c => c === 401) && codes.slice(8).every(c => c === 429), codes.join(','));
}
// 3. Legitimate access: one authenticated account on an IP that is already saturated by anonymous traffic.
{
  const ip = '198.51.100.4';
  const a = await newAcct('198.51.100.40');
  const d = await J(await req('198.51.100.40', '/doc/create', { method: 'POST', auth: bearer(a), body: { v: 3, template: 'custom', mode: 'remote', creatorSig: png, fields } }));
  await burst(65, () => req(ip, '/account/me'));
  t('3 setup: shared IP is limited for anonymous requests', (await req(ip, '/account/me')).status === 429);
  const me = await req(ip, '/account/me', { auth: bearer(a) });
  const body = await J(me);
  t('3 authenticated document list on that IP still works (200) and contains the document', me.status === 200 && Array.isArray(body.docs) && body.docs.some(x => x.id === d.id), me.status + ' ' + (body.docs ? body.docs.length : 'no docs'));
}
// 4. The D-6 browser scenario: >60 requests from one IP across several accounts within a minute; each account's list stays available.
{
  const ip = '198.51.100.5';
  const accts = []; for (let i = 0; i < 4; i++) accts.push(await newAcct('198.51.100.5' + i));
  const codes = await burst(100, i => req(ip, '/account/me', { auth: bearer(accts[i % 4]) }).then(r => r.status));
  t('4 100 authenticated list requests from one IP across 4 accounts: all 200 (previously 429 after 60)', codes.every(c => c === 200), codes.filter(c => c !== 200).length + ' refused');
}
// 5. Per-account limit still protects: one account cannot exceed 120/min even across IPs.
{
  const a = await newAcct('198.51.100.60');
  const codes = await burst(125, i => req('198.51.100.6' + (i % 5), '/account/me', { auth: bearer(a) }).then(r => r.status));
  const firstLimited = codes.indexOf(429);
  t('5 per-account: request 121 for one account is limited even when spread over 5 IPs', firstLimited === 120, 'first 429 at ' + firstLimited);
  const r = await req('198.51.100.69', '/account/me', { auth: bearer(a) });
  t('5 per-account 429 carries Retry-After', r.status === 429 && Number(r.headers.get('Retry-After')) >= 1);
  const b = await newAcct('198.51.100.70');
  t('5 another account is unaffected by that account\'s limit', (await req('198.51.100.61', '/account/me', { auth: bearer(b) })).status === 200);
}
// 6. Per-IP ceiling: many authenticated accounts from one IP are capped at 300/min in total.
{
  const ip = '198.51.100.7';
  const accts = []; for (let i = 0; i < 4; i++) accts.push(await newAcct('198.51.100.7' + i));
  const codes = await burst(305, i => req(ip, '/account/me', { auth: bearer(accts[i % 4]) }).then(r => r.status));
  t('6 per-IP ceiling: request 301 from one IP is limited even with valid credentials', codes.indexOf(429) === 300, 'first 429 at ' + codes.indexOf(429));
}
// 7. Signing endpoints keep their own stricter limits (unchanged).
{
  const ip = '198.51.100.8';
  const codes = await burst(22, () => req(ip, '/doc/get?d=x&t=y').then(r => r.status));
  t('7 /doc/get keeps its 20/min per-IP limit', codes[20] === 429 && codes.slice(0, 20).every(c => c !== 429), codes.join(','));
}
await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
