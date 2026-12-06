// Phase 1 (Minibot 3) rate-limit hardening suite. Local Miniflare only; no network, no real mail.
//  A. ratelimit.js unit checks (bundled from src): IPv6 /64 keys, eviction keeps blocked buckets.
//  B. Real Worker bundle (dist/worker.js): per-email login throttle shared across IPs (GIFT_LOCK
//     counter), refund on success, forgot cap, no account enumeration, IPv6 /64 rotation blocked,
//     fallback to in-memory limits when the shared counter is unreachable.
//  C. SEC-28: Origin allow-list + JSON Content-Type on /account/new, /register, /forgot.
//  D. DEF-2 (resolve caller before the failed-credential bucket), Retry-After on account 429s, DEF-1 null body.
// Exit 1 on any FAIL.
import { Miniflare } from 'miniflare';
import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const res = []; const t = (n, ok, d = '') => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' (' + d + ')' : '')); };

// ---------- A. unit ----------
const out = join(mkdtempSync(join(tmpdir(), 'sc-rl-')), 'ratelimit.mjs');
const b = spawnSync('node_modules/.bin/esbuild', ['src/ratelimit.js', '--bundle', '--format=esm', '--outfile=' + out, '--log-level=error'], { encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL A0 bundle ratelimit.js'); process.exit(1); }
const RL = await import(pathToFileURL(out).href);
t('A1 IPv4 key unchanged', RL.clientKey('198.51.100.7') === '198.51.100.7');
t('A2 IPv6 addresses in one /64 share a key', RL.clientKey('2001:db8:1:2::1') === RL.clientKey('2001:0db8:0001:0002:ffff:eeee:dddd:cccc'), RL.clientKey('2001:db8:1:2::1'));
t('A3 different /64 gets a different key', RL.clientKey('2001:db8:1:3::1') !== RL.clientKey('2001:db8:1:2::1'));
t('A4 IPv4-mapped IPv6 collapses to IPv4', RL.clientKey('::ffff:198.51.100.7') === '198.51.100.7');
t('A5 missing IP -> "local"; garbage passes through unchanged', RL.clientKey('') === 'local' && RL.clientKey('not:an:ip') === 'not:an:ip');
t('A6 account-id keys are not rewritten', RL.normaliseKey('da:AbC_123-xyz') === 'da:AbC_123-xyz' && RL.normaliseKey('d:2001:db8:1:2::9') === 'd:' + RL.clientKey('2001:db8:1:2::9'));
{
  const L = RL.createLimiter({ maxKeys: 100 });
  for (let i = 0; i < 4; i++) L.hit('login:203.0.113.9', 3);
  t('A7 bucket over its limit is blocked', L.hit('login:203.0.113.9', 3) === true);
  for (let i = 0; i < 1000; i++) L.hit('d:10.0.' + (i >> 8) + '.' + (i & 255), 60);
  t('A8 flooding with 1000 fresh keys keeps the map bounded', L.size() <= 100, String(L.size()));
  t('A9 ... and the blocked bucket survives the flood (old code cleared every bucket)', L.hit('login:203.0.113.9', 3) === true);
  t('A10 limits and Retry-After within the window', L.retryAfter('login:203.0.113.9') >= 1 && L.retryAfter('login:203.0.113.9') <= 60);
}

{
  const outA = join(mkdtempSync(join(tmpdir(), 'sc-rl-ops-')), 'auth.mjs');
  const ba = spawnSync('node_modules/.bin/esbuild', ['src/ops/auth.js', '--bundle', '--format=esm', '--outfile=' + outA, '--log-level=error'], { encoding: 'utf8' });
  const A = ba.status === 0 ? await import(pathToFileURL(outA).href) : null;
  const enc64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tok = enc64({ alg: 'RS256', kid: 'k1' }) + '.' + enc64({ email: 'x@example.com' }) + '.sig';
  let calls = 0; const failing = async () => { calls++; return new Response('down', { status: 503 }); };
  const env = { OPS_ACCESS_TEAM_DOMAIN: 'team.example.cloudflareaccess.com', OPS_ACCESS_AUD: 'aud' };
  if (A) { A.clearAccessKeyCache(); for (let i = 0; i < 20; i++) await A.verifyAccessJwt(tok, env, failing, 1000 + i); }
  t('A11 ops: Access certs outage -> 20 requests in 30 s cause 1 outbound fetch, all denied', A && calls === 1, String(calls));
  if (A) await A.verifyAccessJwt(tok, env, failing, 1000 + 30001);
  t('A12 ops: fetch is retried after the 30 s backoff', A && calls === 2, String(calls));
}

// ---------- B. Worker ----------
const O = 'https://signedchange-app.surge.sh';
const base = { SITE_ORIGIN: O, RECEIVER_EMAIL: 'x@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'rl2', MAIL_TRANSPORT: 'fake' };
const mk = extra => new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, bindings: { ...base, ...extra } });
const J = async r => { try { return await r.json(); } catch { return {}; } };
let n = 0; const nextIp = () => '203.0.113.' + (1 + (n++ % 250)); // a fresh IP per call: per-IP limits never trigger
const call = (mf, p, body, ip = nextIp()) => mf.dispatchFetch('http://w' + p, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip } });

const mf = mk({});
const kv = await mf.getKVNamespace('PAYMENTS');
async function verifyToken(to) {
  let best = null;
  for (const k of (await kv.list({ prefix: 'mailauth:' })).keys) { const row = JSON.parse(await kv.get(k.name)); if (row && row.kind === 'verify' && row.to === to && (!best || row.at >= best.at)) best = row; }
  return best ? best.token : '';
}
const PW = 'correct horse battery';
async function verifiedAccount(email) {
  await call(mf, '/account/register', { email, password: PW });
  const v = await J(await call(mf, '/account/verify', { token: await verifyToken(email) }));
  return v.ok === true;
}
{
  const email = 'victim@example.com';
  t('B0 set up a verified account', await verifiedAccount(email));
  const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await call(mf, '/account/login', { email, password: 'wrong password ' + i })).status);
  t('B1 10 wrong passwords from 10 different IPs are answered normally (401)', codes.every(c => c === 401), codes.join(','));
  const r11 = await call(mf, '/account/login', { email, password: 'wrong password 11' });
  t('B2 the 11th attempt for that email from yet another IP is refused (429)', r11.status === 429);
  const ra = Number(r11.headers.get('Retry-After'));
  t('B3 429 carries Retry-After within the 15-minute window', ra >= 1 && ra <= 900, String(ra));
  const body = JSON.stringify(await J(r11));
  t('B4 429 body contains no email, password or token', !body.includes('victim') && !body.includes('wrong password'));
  t('B5 even the right password is refused while the email is throttled (documented trade-off)', (await call(mf, '/account/login', { email, password: PW })).status === 429);
  t('B6 another email is unaffected', (await call(mf, '/account/login', { email: 'other@example.com', password: 'wrong password x' })).status === 401);
  const ghost = [];
  for (let i = 0; i < 11; i++) ghost.push((await call(mf, '/account/login', { email: 'nobody-here@example.com', password: 'wrong password ' + i })).status);
  t('B7 unknown email throttles identically (no enumeration): 10x401 then 429', ghost.slice(0, 10).every(c => c === 401) && ghost[10] === 429, ghost.join(','));
  t('B8 normalisation: case/space variants share the bucket', (await call(mf, '/account/login', { email: '  VICTIM@Example.com ', password: 'x'.repeat(12) })).status === 429);
}
{
  const email = 'regular@example.com';
  await verifiedAccount(email);
  const seq = [];
  for (let i = 0; i < 9; i++) seq.push((await call(mf, '/account/login', { email, password: 'typo password ' + i })).status);
  seq.push((await call(mf, '/account/login', { email, password: PW })).status);   // 10th slot used, then given back
  seq.push((await call(mf, '/account/login', { email, password: 'typo password x' })).status); // fits only because of the refund
  seq.push((await call(mf, '/account/login', { email, password: 'typo password y' })).status);
  t('B9 a successful login gives its slot back (9x401, 200, 401, then 429)', seq.join(',') === '401,401,401,401,401,401,401,401,401,200,401,429', seq.join(','));
}
{
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await call(mf, '/account/forgot', { email: 'victim@example.com' })).status);
  t('B10 forgot: 3 requests per email per hour from different IPs, then 429', codes.slice(0, 3).every(c => c === 200) && codes[3] === 429, codes.join(','));
  const ghost = [];
  for (let i = 0; i < 4; i++) ghost.push((await call(mf, '/account/forgot', { email: 'nobody-here@example.com' })).status);
  t('B11 forgot: unknown email behaves identically (no enumeration)', ghost.join(',') === codes.join(','), ghost.join(','));
  t('B12 forgot: malformed body still gets the generic 200 (not counted)', (await call(mf, '/account/forgot', { email: 'not-an-email' })).status === 200);
}
{
  const statuses = [];
  for (let i = 1; i <= 61; i++) statuses.push((await call(mf, '/account/me', null, '2001:db8:aa:bb::' + i.toString(16))).status);
  t('B13 IPv6: rotating addresses inside one /64 no longer escapes the 60/min anonymous limit', statuses.slice(0, 60).every(c => c === 401) && statuses[60] === 429, statuses.slice(58).join(','));
  t('B14 IPv6: a different /64 is unaffected', (await call(mf, '/account/me', null, '2001:db8:aa:cc::1')).status === 401);
}
await mf.dispose();
{
  const down = mk({ SC_TEST_FAULT: 'rl-shared-down' });
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await call(down, '/account/login', { email: 'fallback@example.com', password: 'wrong password ' + i })).status);
  t('B15 shared counter unreachable: login still answers and falls back to an in-memory per-email limit', codes.slice(0, 10).every(c => c === 401) && codes[10] === 429, codes.join(','));
  await down.dispose();
}
// ---------- C. SEC-28: CSRF guard on /account/new, /account/register, /account/forgot ----------
{
  const PREVIEW = 'https://signedchange-v2-preview.signedchange.workers.dev';
  const cs = mk({ OAUTH_ALLOWED_ORIGINS: PREVIEW + ', http://insecure.example.com' });
  const ckv = await cs.getKVNamespace('PAYMENTS');
  let k = 0;
  // null = omit the header (a default parameter would replace undefined)
  const post = (p, { origin = O, type = 'application/json', body = {} } = {}) => {
    const headers = { 'CF-Connecting-IP': '192.0.2.' + (1 + (k++ % 250)) };
    if (origin !== null) headers.Origin = origin;
    if (type !== null) headers['Content-Type'] = type;
    return cs.dispatchFetch('http://w' + p, { method: 'POST', body: typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), headers });
  };
  const routes = { '/account/new': {}, '/account/register': { email: 'csrf@example.com', password: PW }, '/account/forgot': { email: 'csrf@example.com' } };
  const keysBefore = (await ckv.list()).keys.length;
  for (const [p, body] of Object.entries(routes)) {
    const foreign = await post(p, { origin: 'https://evil.example', type: 'text/plain', body: JSON.stringify(body) });
    const fb = await foreign.text();
    t(`C1 ${p}: foreign origin + text/plain refused with generic 403`, foreign.status === 403 && fb === JSON.stringify({ ok: false, error: 'Request rejected.' }), foreign.status + ' ' + fb);
    t(`C2 ${p}: foreign origin with JSON also refused (403)`, (await post(p, { origin: 'https://evil.example', body })).status === 403);
    t(`C3 ${p}: "Origin: null" refused (403)`, (await post(p, { origin: 'null', body })).status === 403);
    for (const type of ['text/plain', 'text/plain;charset=UTF-8', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
      const r = await post(p, { type, body: JSON.stringify(body) });
      const b = await r.text();
      t(`C4 ${p}: site origin but Content-Type ${type.split(';')[0]} refused with generic 415`, r.status === 415 && b === JSON.stringify({ ok: false, error: 'Unsupported request.' }), r.status + ' ' + b);
    }
    { const r5 = await post(p, { type: null, body: new TextEncoder().encode(JSON.stringify(body)) }); t(`C5 ${p}: missing Content-Type refused (415)`, r5.status === 415, r5.status + ' ' + (await r5.text())); }
  }
  t('C6 refused requests changed nothing in KV (no account, token or mail record)', (await ckv.list()).keys.length === keysBefore);
  const nw = await J(await post('/account/new'));
  t('C7 /account/new from the site origin works (JSON)', nw.ok === true && !!nw.id);
  t('C8 /account/new from the preview origin (OAUTH_ALLOWED_ORIGINS) works', (await J(await post('/account/new', { origin: PREVIEW }))).ok === true);
  t('C9 /account/new with no Origin header works', (await J(await post('/account/new', { origin: null }))).ok === true);
  t('C10 /account/new with application/json; charset=utf-8 works', (await J(await post('/account/new', { type: 'application/json; charset=utf-8' }))).ok === true);
  t('C11 http:// entry in OAUTH_ALLOWED_ORIGINS is ignored (https only)', (await post('/account/new', { origin: 'http://insecure.example.com' })).status === 403);
  const reg = await post('/account/register', { origin: PREVIEW, body: routes['/account/register'] });
  t('C12 /account/register from the preview origin still works (200)', reg.status === 200 && (await J(reg)).ok !== false);
  const verified = await J(await cs.dispatchFetch('http://w/account/verify', { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: await (async () => { let best = null; for (const x of (await ckv.list({ prefix: 'mailauth:' })).keys) { const row = JSON.parse(await ckv.get(x.name)); if (row && row.kind === 'verify' && row.to === 'csrf@example.com' && (!best || row.at >= best.at)) best = row; } return best ? best.token : ''; })() }) }));
  t('C13 register -> verify flow completes (account usable)', verified.ok === true);
  const login = await J(await cs.dispatchFetch('http://w/account/login', { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'csrf@example.com', password: PW }) }));
  t('C14 login after register still works', login.ok === true && !!login.session);
  t('C15 /account/forgot from the site origin still works (200)', (await post('/account/forgot', { body: routes['/account/forgot'] })).status === 200);
  t('C16 /account/forgot with no Origin header still works (200)', (await post('/account/forgot', { origin: null, body: routes['/account/forgot'] })).status === 200);
  t('C17 login route is not affected by the guard (text/plain login still reaches the handler, 401)', (await post('/account/login', { type: 'text/plain', body: JSON.stringify({ email: 'csrf@example.com', password: 'wrong password q' }) })).status === 401);
  const bare = (origin) => cs.dispatchFetch('http://w/account/new', { method: 'POST', headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': '192.0.2.251' } });
  { const r18 = await bare(O); t('C18 bodiless /account/new with no Content-Type from the site origin works (legacy/bare call)', r18.status === 200, String(r18.status)); }
  t('C19 bodiless /account/new with no Content-Type from a foreign origin is refused (403)', (await bare('https://evil.example')).status === 403);
  await cs.dispose();
}
// ---------- D. DEF-2 ordering, Retry-After on account 429s, DEF-1 null body ----------
{
  const dm = mk({});
  const dkv = await dm.getKVNamespace('PAYMENTS');
  const go = (p, { ip, auth, body, method } = {}) => dm.dispatchFetch('http://w' + p, { method: method || (body !== undefined ? 'POST' : 'GET'), body, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(auth ? { Authorization: 'Bearer ' + auth } : {}) } });
  await go('/account/register', { ip: '198.18.0.1', body: JSON.stringify({ email: 'nat@example.com', password: PW }) });
  let tok = ''; for (const k of (await dkv.list({ prefix: 'mailauth:' })).keys) { const row = JSON.parse(await dkv.get(k.name)); if (row.kind === 'verify' && row.to === 'nat@example.com') tok = row.token; }
  await go('/account/verify', { ip: '198.18.0.2', body: JSON.stringify({ token: tok }) });
  const sess = (await J(await go('/account/login', { ip: '198.18.0.3', body: JSON.stringify({ email: 'nat@example.com', password: PW }) }))).session;
  const nat = '198.18.1.1'; const bogus = 'v2s.' + 'a'.repeat(24) + '.' + 'b'.repeat(43);
  const bad = []; for (let i = 0; i < 9; i++) bad.push((await go('/account/me', { ip: nat, auth: bogus })).status);
  t('D1 bogus tokens from one IP: 8x401 then 429 (still counted and blocked)', bad.slice(0, 8).every(c => c === 401) && bad[8] === 429, bad.join(','));
  const good = await go('/account/me', { ip: nat, auth: sess });
  t('D2 DEF-2: a genuine session on the same IP still works while the bucket is exhausted (200)', good.status === 200, String(good.status));
  const again = await go('/account/me', { ip: nat, auth: bogus });
  t('D3 a bad token right after the genuine one is still refused (429) with Retry-After', again.status === 429 && Number(again.headers.get('Retry-After')) >= 1);
  const alt = []; for (let i = 0; i < 4; i++) { alt.push((await go('/account/me', { ip: nat, auth: sess })).status); alt.push((await go('/account/me', { ip: nat, auth: bogus })).status); }
  t('D4 interleaving valid and bad: valid stays 200, bad stays 429 (no probing gain)', alt.join(',') === '200,429,200,429,200,429,200,429', alt.join(','));
  const hard = '198.18.2.1'; let last = 0; for (let i = 0; i < 61; i++) last = (await go('/account/me', { ip: hard, auth: bogus })).status;
  const afterHard = await go('/account/me', { ip: hard, auth: sess });
  t('D5 hard ceiling: after 60 bad tokens/min the IP is refused before any lookup, even for a valid token (bounded KV cost)', last === 429 && afterHard.status === 429 && Number(afterHard.headers.get('Retry-After')) >= 1, last + '/' + afterHard.status);
  // Retry-After on every account 429
  const burstTo = async (p, n, mkBody, ip) => { let r; for (let i = 0; i < n; i++) r = await go(p, { ip, body: mkBody(i) }); return r; };
  const cases = [
    ['/account/register', 6, i => JSON.stringify({ email: 'ra' + i + '@example.com', password: PW })],
    ['/account/login', 9, i => JSON.stringify({ email: 'ra-login' + i + '@example.com', password: 'wrong password ' + i })],
    ['/account/forgot', 6, i => JSON.stringify({ email: 'ra-forgot' + i + '@example.com' })],
    ['/account/reset', 9, () => JSON.stringify({ token: 'x', password: PW })],
    ['/account/verify', 9, () => JSON.stringify({ token: 'x' })],
    ['/account/new', 6, () => '{}'],
  ];
  let ipn = 10;
  for (const [p, nReq, mkBody] of cases) {
    const r = await burstTo(p, nReq, mkBody, '198.18.3.' + (ipn++));
    const ra = Number(r.headers.get('Retry-After'));
    t(`D6 ${p}: 429 carries Retry-After (${ra}s)`, r.status === 429 && ra >= 1 && ra <= 86400, r.status + ' ' + ra);
  }
  { let r; for (let i = 0; i < 21; i++) r = await go('/account/oauth/google/start', { ip: '198.18.4.1' });
    t('D6 /account/oauth/*: 429 carries Retry-After', r.status === 429 && Number(r.headers.get('Retry-After')) >= 1, String(r.status)); }
  { let r; for (let i = 0; i < 11; i++) r = await go('/account/link', { ip: '198.18.4.2', auth: sess, body: '{}' });
    t('D6 /account/link: 429 carries Retry-After', r.status === 429 && Number(r.headers.get('Retry-After')) >= 1, String(r.status)); }
  for (const p of ['/account/login', '/account/register', '/account/forgot', '/account/reset', '/account/verify']) {
    const r = await go(p, { ip: '198.18.5.' + (ipn++), body: 'null' });
    t(`D7 DEF-1 ${p}: JSON null body is a generic 400 (not 500)`, r.status === 400 && (await r.text()) === JSON.stringify({ ok: false, error: 'Bad request.' }), String(r.status));
  }
  t('D8 DEF-1 /account/claim (signed in): JSON null body is 400', (await go('/account/claim', { ip: '198.18.6.1', auth: sess, body: 'null' })).status === 400);
  await dm.dispose();
}
console.log(`\n${res.filter(Boolean).length}/${res.length} passed`);
process.exit(res.every(Boolean) ? 0 : 1);
