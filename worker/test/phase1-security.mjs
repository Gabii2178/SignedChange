// Phase 1 security regression tests (SEC-01 .. SEC-08). Local Miniflare only: no network, no real
// provider, no real email (MAIL_TRANSPORT=fake on host "w").
import { Miniflare } from 'miniflare';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { BIND_COOKIE, bindCookieHeader, readBindCookie, sameDigest } from '../src/oauth-bind.mjs';
import { MockAgent } from 'undici';

const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const O = 'https://signedchange-app.surge.sh';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const base = { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', MAIL_TRANSPORT: 'fake' };
const mk = (extra = {}, opts = {}) => new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], ...(opts.noDo ? {} : { durableObjects: { GIFT_LOCK: 'GiftLock' } }), bindings: { ...base, ...extra }, ...(opts.fetchMock ? { fetchMock: opts.fetchMock } : {}) });
const J = async r => { const text = await r.text(); let body = {}; try { body = JSON.parse(text); } catch { body = {}; } return { status: r.status, body, text, headers: r.headers }; };
const mf = mk();
const kv = await mf.getKVNamespace('PAYMENTS');
let n = 0;
const req = (p, o = {}) => mf.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': o.ip || ('10.1.' + Math.floor(++n / 250) + '.' + (n % 250 + 1)), ...(o.headers || {}) } });
const S = token => ({ Authorization: 'Bearer ' + token });
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Phase 1 wording', price: '10.00', currency: 'USD', date: '2026-11-21', title: 'Phase1' };
async function tokenFor(kind, to) {
  const listed = await kv.list({ prefix: 'mailauth:' });
  let best = null;
  for (const key of listed.keys) { const row = JSON.parse(await kv.get(key.name)); if (row && row.kind === kind && row.to === to && (!best || row.at >= best.at)) best = row; }
  return best ? best.token : '';
}
let ipSeq = 0;
const freshIp = () => '192.0.2.' + (1 + (ipSeq++ % 250));
async function verifiedUser(email, password = 'correct horse battery') {
  await req('/account/register', { method: 'POST', body: JSON.stringify({ email, password }), ip: freshIp() });
  await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: await tokenFor('verify', email) }), ip: freshIp() });
}
const login = async (email, password = 'correct horse battery') => (await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email, password }), ip: freshIp() }))).body;
async function publish(headers) {
  const draft = (await J(await req('/doc/draft', { method: 'POST', headers, body: JSON.stringify({ v: 3, template: 'custom', fields }) }))).body;
  const sent = (await J(await req('/doc/send', { method: 'POST', headers, body: JSON.stringify({ v: 3, template: 'custom', d: draft.id, baseHash: draft.hash, fields, creatorSig: png }) }))).body;
  return { id: draft.id, sent };
}

// ---- SEC-01: a signed-in (session) owner can read their own PDF/status; nobody else can ----
await verifiedUser('owner1@example.com');
const s1 = (await login('owner1@example.com')).session;
const doc1 = await publish(S(s1));
const pdf = await req('/doc/pdf?d=' + doc1.id, { headers: S(s1) });
const st = await J(await req('/doc/status?d=' + doc1.id, { headers: S(s1) }));
t('SEC-01 session owner downloads own PDF (' + pdf.status + ')', doc1.sent.ok === true && pdf.status === 200 && (pdf.headers.get('Content-Type') || '').includes('application/pdf'));
t('SEC-01 session owner reads own status (' + st.status + ')', st.status === 200 && st.body.ok === true && st.body.status === 'pending');
await verifiedUser('other1@example.com');
const s2 = (await login('other1@example.com')).session;
const otherPdf = await req('/doc/pdf?d=' + doc1.id, { headers: S(s2) });
const otherSt = await req('/doc/status?d=' + doc1.id, { headers: S(s2) });
const anonPdf = await req('/doc/pdf?d=' + doc1.id);
t('SEC-01 another session and no credential get 404 (' + otherPdf.status + '/' + otherSt.status + '/' + anonPdf.status + ')', otherPdf.status === 404 && otherSt.status === 404 && anonPdf.status === 404);
const ipFixed = '203.0.113.200';
const codes = [];
for (let i = 0; i < 12; i++) codes.push((await req('/doc/status?d=' + doc1.id, { headers: S(s1), ip: ipFixed })).status);
t('SEC-01 repeated valid-session reads are not counted as failed logins (' + [...new Set(codes)].join(',') + ')', codes.every(c => c === 200));
const legacy = (await J(await req('/account/new', { method: 'POST' }))).body;
const doc2 = await publish(S(legacy.id + '.' + legacy.key));
const keyPdf = await req('/doc/pdf?d=' + doc2.id, { headers: S(legacy.id + '.' + legacy.key) });
t('SEC-01 legacy bearer-key owner still downloads own PDF (' + keyPdf.status + ')', keyPdf.status === 200);
const badIp = '203.0.113.201'; const bad = [];
for (let i = 0; i < 10; i++) bad.push((await req('/doc/pdf?d=' + doc2.id, { headers: S(legacy.id + '.' + 'x'.repeat(43)), ip: badIp })).status);
t('SEC-01 a wrong bearer key still hits the auth-failure limit (' + bad.join(',') + ')', bad.slice(0, 8).every(c => c === 404) && bad.slice(8).every(c => c === 429));

// ---- SEC-02: no live session falls out of the session index ----
await verifiedUser('many@example.com');
const toks = [];
for (let i = 0; i < 22; i++) toks.push((await login('many@example.com')).session);
const firstMe = await req('/account/me', { headers: S(toks[0]) });
const secondMe = await req('/account/me', { headers: S(toks[1]) });
const lastMe = await req('/account/me', { headers: S(toks[21]) });
const list = (await J(await req('/account/sessions', { headers: S(toks[21]) }))).body;
t('SEC-02 sessions evicted from the index are revoked (' + firstMe.status + '/' + secondMe.status + '/' + lastMe.status + ')', firstMe.status === 401 && secondMe.status === 401 && lastMe.status === 200);
t('SEC-02 the session list holds at most 20 live sessions (' + (list.sessions || []).length + ')', list.ok === true && list.sessions.length === 20);
await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'many@example.com' }), ip: freshIp() });
await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: await tokenFor('reset', 'many@example.com'), password: 'a brand new password' }), ip: freshIp() });
const after = await Promise.all(toks.map(tk => req('/account/me', { headers: S(tk) }).then(r => r.status)));
t('SEC-02 password reset leaves no session alive (' + [...new Set(after)].join(',') + ')', after.every(c => c === 401));

// ---- SEC-03: absolute session age ----
await verifiedUser('aged@example.com');
const aged = (await login('aged@example.com')).session;
const sid = aged.split('.')[1];
const rec = JSON.parse(await kv.get('sess:' + sid));
await kv.put('sess:' + sid, JSON.stringify({ ...rec, created: new Date(Date.now() - 91 * 86400e3).toISOString(), exp: Date.now() + 10 * 86400e3 }));
const agedMe = await req('/account/me', { headers: S(aged) });
t('SEC-03 a session older than 90 days is refused even if not expired (' + agedMe.status + ')', agedMe.status === 401);
const near = (await login('aged@example.com')).session;
const nid = near.split('.')[1];
const nrec = JSON.parse(await kv.get('sess:' + nid));
const born = Date.now() - 85 * 86400e3;
await kv.put('sess:' + nid, JSON.stringify({ ...nrec, created: new Date(born).toISOString(), exp: Date.now() + 2 * 86400e3 }));
const nearMe = await req('/account/me', { headers: S(near) });
const renewed = JSON.parse(await kv.get('sess:' + nid));
t('SEC-03 sliding renewal is capped at 90 days from creation (' + nearMe.status + ')', nearMe.status === 200 && renewed.exp <= born + 90 * 86400e3 + 1000);

// ---- SEC-05: unknown email costs the same password work as a wrong password ----
// CI-stability fix (closure follow-up): the old check compared 4 un-warmed wall-clock samples, and the first
// "known" sample paid the Worker and Durable Object cold start, so a loaded shared runner could fail it
// (CI run 47702507158: known 147 ms vs unknown 28 ms) although the dummy hash was still running.
// 1. Deterministic proof (primary): count PBKDF2 deriveBits calls made by the real login handler, bundled from
//    src/accounts.js, for a known wrong password and for an unknown email. They must be equal and non-zero.
// 2. Timing (secondary, same threshold): warm up first, interleave the two kinds, compare MEDIANS of 7 samples.
const timeIt = async body => { const t0 = performance.now(); await req('/account/login', { method: 'POST', body: JSON.stringify(body), ip: freshIp() }); return performance.now() - t0; };
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
// The per-email login limit is 10 per 15 min, so a dedicated verified account gets 1 warm-up + 7 samples + 1 body check = 9 attempts.
await verifiedUser('sec05-known@example.com');
await timeIt({ email: 'sec05-known@example.com', password: 'wrong password xx' }); await timeIt({ email: 'warm0@example.com', password: 'wrong password xx' });
const knownT = [], unknownT = [];
for (let i = 0; i < 7; i++) { unknownT.push(await timeIt({ email: 'nobody' + i + '@example.com', password: 'wrong password xx' })); knownT.push(await timeIt({ email: 'sec05-known@example.com', password: 'wrong password xx' })); }
const known = median(knownT), unknown = median(unknownT);
const wrongBody = (await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'sec05-known@example.com', password: 'wrong password xx' }), ip: freshIp() }))).body;
const unknownBody = (await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong password xx' }), ip: freshIp() }))).body;
t('SEC-05 unknown and wrong-password logins share one answer', JSON.stringify(wrongBody) === JSON.stringify(unknownBody));
{
  const tmpDir = mkdtempSync(join(tmpdir(), 'sc-sec05-'));
  buildSync({ entryPoints: [fileURLToPath(new URL('../src/accounts.js', import.meta.url))], bundle: true, format: 'esm', platform: 'node', outfile: join(tmpDir, 'accounts.bundle.mjs'), logLevel: 'error' });
  const A = await import(pathToFileURL(join(tmpDir, 'accounts.bundle.mjs')).href);
  rmSync(tmpDir, { recursive: true, force: true });
  const hx = async v => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const store = new Map();
  const knownEmail = 'known@example.com';
  store.set('em:' + await hx('email-v1:' + knownEmail), 'acctK');
  store.set('acct:acctK', JSON.stringify({ email: knownEmail, emailVerified: true, salt: btoa(String.fromCharCode(...salt)), ph: await A.hashPassword('right password 123', salt, A.PBKDF2_ITERATIONS), alg: A.HASH_ALG, iter: A.PBKDF2_ITERATIONS }));
  const env = { PAYMENTS: { get: async (k, type) => { const v = store.get(k); return v == null ? null : type === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { store.set(k, String(v)); }, delete: async k => { store.delete(k); } } };
  const rq = body => ({ headers: { get: () => null }, json: async () => body });
  const orig = crypto.subtle.deriveBits.bind(crypto.subtle);
  let derive = 0;
  Object.defineProperty(crypto.subtle, 'deriveBits', { configurable: true, writable: true, value: (algo, ...rest) => { if (algo && algo.name === 'PBKDF2') derive++; return orig(algo, ...rest); } });
  try {
    const r1 = await A.login(rq({ email: knownEmail, password: 'wrong password xx' }), env, {});
    const knownCalls = derive; derive = 0;
    const r2 = await A.login(rq({ email: 'nobody-here@example.com', password: 'wrong password xx' }), env, {});
    const unknownCalls = derive;
    t('SEC-05 the unknown-email path runs the same number of PBKDF2 derivations as a known wrong password (' + knownCalls + ' vs ' + unknownCalls + ', both 401: ' + r1.status + '/' + r2.status + ')', knownCalls >= 1 && unknownCalls === knownCalls && r1.status === 401 && r2.status === 401);
  } finally { Object.defineProperty(crypto.subtle, 'deriveBits', { configurable: true, writable: true, value: orig }); }
}
t('SEC-05 unknown-email login does comparable hashing work (median of 7 after warm-up: known ' + Math.round(known) + ' ms, unknown ' + Math.round(unknown) + ' ms)', unknown >= known * 0.5);

// ---- SEC-06: a claim that would strand the signed-in account's own data is refused ----
const legacy2 = (await J(await req('/account/new', { method: 'POST' }))).body;
const legacyDoc = await publish(S(legacy2.id + '.' + legacy2.key));
const ownDoc = (await J(await req('/doc/draft', { method: 'POST', headers: S(s1), body: JSON.stringify({ v: 3, template: 'custom', fields }) }))).body;
const refused = await J(await req('/account/claim', { method: 'POST', headers: S(s1), body: JSON.stringify({ legacy: legacy2.id + '.' + legacy2.key }) }));
const keyStill = await J(await req('/account/me', { headers: S(legacy2.id + '.' + legacy2.key) }));
const sessStill = await J(await req('/account/me', { headers: S(s1) }));
const ownStill = await req('/doc/draft?d=' + ownDoc.id, { headers: S(s1) });
t('SEC-06 claim into an account that owns documents is refused (' + refused.status + ')', refused.status === 409 && refused.body.error === 'claim-would-strand');
t('SEC-06 nothing moved: key, session and both accounts\' documents still work', keyStill.status === 200 && keyStill.body.ok === true && sessStill.status === 200 && ownStill.status === 200 && legacyDoc.sent.ok === true);
await verifiedUser('fresh@example.com');
const sf = (await login('fresh@example.com')).session;
const okClaim = await J(await req('/account/claim', { method: 'POST', headers: S(sf), body: JSON.stringify({ legacy: legacy2.id + '.' + legacy2.key }) }));
const claimedPdf = await req('/doc/pdf?d=' + legacyDoc.id, { headers: S(sf) });
t('SEC-06 claim into a fresh account still works and keeps the legacy id (' + okClaim.status + ')', okClaim.status === 200 && okClaim.body.id === legacy2.id);
t('SEC-06 after claim the session owner can download the legacy PDF (' + claimedPdf.status + ')', claimedPdf.status === 200);

// ---- SEC-04: OAuth state is bound to the starting browser (real-provider path, no network) ----
t('SEC-04 cookie helper sets __Host-, Secure, HttpOnly, SameSite=None, Path=/', /^__Host-sc_oauth=abc; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=None$/.test(bindCookieHeader('abc')) && BIND_COOKIE === '__Host-sc_oauth');
t('SEC-04 cookie parser ignores other cookies and malformed values', readBindCookie('a=1; __Host-sc_oauth=' + 'x'.repeat(32) + '; b=2') === 'x'.repeat(32) && readBindCookie('__Host-sc_oauth=bad value;') === '' && readBindCookie('') === '' && readBindCookie('sc_oauth=' + 'x'.repeat(32)) === '');
t('SEC-04 digest compare is exact', sameDigest('ab', 'ab') && !sameDigest('ab', 'ac') && !sameDigest('ab', 'abc') && !sameDigest('', ''));
function googleTokenMock() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  let hits = 0;
  agent.get('https://oauth2.googleapis.com').intercept({ path: '/token', method: 'POST' }).reply(200, () => {
    hits += 1;
    return { access_token: 'should-not-be-used', id_token: 'should-not-be-used' };
  }).persist();
  return { agent, hits: () => hits };
}
const tokenMock = googleTokenMock();
const real = mk({ SITE_ORIGIN: 'https://signedchange.com', ENVIRONMENT: 'preview', GOOGLE_CLIENT_ID: 'preview-client', GOOGLE_CLIENT_SECRET: 'preview-secret-not-real' }, { fetchMock: tokenMock.agent });
const rkv = await real.getKVNamespace('PAYMENTS');
const started = await real.dispatchFetch('https://signedchange.com/account/oauth/google/start', { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.250' } });
const setCookie = started.headers.get('Set-Cookie') || '';
const loc = started.headers.get('Location') || '';
const state = new URL(loc || 'https://x/').searchParams.get('state') || '';
const bindVal = (/__Host-sc_oauth=([\w-]+)/.exec(setCookie) || [])[1] || '';
const stateKey = 'oauthst:' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('state:' + state)))].map(b => b.toString(16).padStart(2, '0')).join('');
const row = JSON.parse((await rkv.get(stateKey)) || '{}');
t('SEC-04 start sets the binding cookie and stores only its hash', started.status === 302 && loc.startsWith('https://accounts.google.com/') && bindVal.length >= 20 && /Secure; HttpOnly; SameSite=None/.test(setCookie) && typeof row.bind === 'string' && row.bind.length === 64 && !JSON.stringify(row).includes(bindVal) && row.returnTo === 'https://signedchange.com/app.html#account');
const jsonStart = await real.dispatchFetch('https://signedchange.com/account/oauth/google/start', { headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.251' } });
t('SEC-04 the JSON start used by tests and same-origin clients also sets the cookie', jsonStart.status === 200 && /__Host-sc_oauth=[\w-]{20,}/.test(jsonStart.headers.get('Set-Cookie') || ''));
const hitsBeforeNoCookie = tokenMock.hits();
const noCookie = await J(await real.dispatchFetch('https://signedchange.com/account/oauth/google/callback?code=x&state=' + encodeURIComponent(state), { headers: { 'CF-Connecting-IP': '198.51.100.252' } }));
const replayRow = await rkv.get(stateKey);
t('SEC-04 a callback from a different browser (no cookie) is refused and the state is spent (' + noCookie.status + ')', noCookie.status === 401 && !noCookie.text.includes('data-session') && replayRow === null);
t('F3 a missing bind cookie is refused before any token exchange', tokenMock.hits() === hitsBeforeNoCookie);
const s2start = await real.dispatchFetch('https://signedchange.com/account/oauth/google/start', { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.253' } });
const state2 = new URL(s2start.headers.get('Location') || 'https://x/').searchParams.get('state') || '';
const hitsBeforeWrong = tokenMock.hits();
const wrongCookie = await J(await real.dispatchFetch('https://signedchange.com/account/oauth/google/callback?code=x&state=' + encodeURIComponent(state2), { headers: { 'CF-Connecting-IP': '198.51.100.254', Cookie: '__Host-sc_oauth=' + 'y'.repeat(32) } }));
t('SEC-04 a callback with another browser\'s cookie is refused (' + wrongCookie.status + ')', wrongCookie.status === 401 && !wrongCookie.text.includes('data-session'));
t('F3 a mismatched bind cookie is refused before any token exchange', tokenMock.hits() === hitsBeforeWrong);
await real.dispose();

// ---- F1: split-origin start (site vs Worker) and return-URL allow-list ----
const f1mock = googleTokenMock();
// Closure (L3): start and callback share one origin predicate, so a split-origin deployment must list the Worker
// origin in OAUTH_ALLOWED_ORIGINS (the callback already required this). The refusal without it is checked in
// phase1-closure-regressions.mjs (L3).
const workerOrigin = 'https://signedchange-unlock.signedchange.workers.dev';
const split = mk({ SITE_ORIGIN: 'https://signedchange.com', OAUTH_ALLOWED_ORIGINS: workerOrigin, ENVIRONMENT: 'preview', GOOGLE_CLIENT_ID: 'preview-client', GOOGLE_CLIENT_SECRET: 'preview-secret-not-real' }, { fetchMock: f1mock.agent });
const goodReturn = 'https://signedchange.com/app.html#account';
const splitStart = await split.dispatchFetch(workerOrigin + '/account/oauth/google/start?return=' + encodeURIComponent(goodReturn), { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.10' } });
const splitCookie = splitStart.headers.get('Set-Cookie') || '';
const splitLoc = splitStart.headers.get('Location') || '';
t('F1 a top-level GET on the Worker origin sets the bind cookie and 302s to Google', splitStart.status === 302 && /__Host-sc_oauth=[\w-]{20,}/.test(splitCookie) && /Secure; HttpOnly; SameSite=None/.test(splitCookie) && splitLoc.startsWith('https://accounts.google.com/'));
const skv = await split.getKVNamespace('PAYMENTS');
const splitState = new URL(splitLoc || 'https://x/').searchParams.get('state') || '';
const splitKey = 'oauthst:' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('state:' + splitState)))].map(b => b.toString(16).padStart(2, '0')).join('');
const splitRow = JSON.parse((await skv.get(splitKey)) || '{}');
t('F1 the stored state keeps the allow-listed return URL', splitRow.returnTo === goodReturn && splitRow.redirect.startsWith(workerOrigin + '/account/oauth/google/callback'));
const hnVal = 'AbCdEfGhIjKlMnOpQrSt';
const hnStart = await split.dispatchFetch(workerOrigin + '/account/oauth/google/start?return=' + encodeURIComponent(goodReturn) + '&n=' + hnVal, { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.15' } });
const hnState = new URL(hnStart.headers.get('Location') || 'https://x/').searchParams.get('state') || '';
const hnKey = 'oauthst:' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('state:' + hnState)))].map(b => b.toString(16).padStart(2, '0')).join('');
const hnRow = JSON.parse((await skv.get(hnKey)) || '{}');
t('S2-F1 start stores the tab\'s one-time hand-off value in the state row', hnStart.status === 302 && hnRow.hn === hnVal);
const hnBad = await split.dispatchFetch(workerOrigin + '/account/oauth/google/start?return=' + encodeURIComponent(goodReturn) + '&n=' + encodeURIComponent('x"><script>'), { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.16' } });
t('S2-F1 a malformed hand-off value is refused (' + hnBad.status + ')', hnBad.status === 400 && !(hnBad.headers.get('Location') || '').includes('accounts.google.com'));
const openRedir = await J(await split.dispatchFetch(workerOrigin + '/account/oauth/google/start?return=' + encodeURIComponent('https://evil.example/app.html#account'), { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.11' } }));
t('F1 an open-redirect return URL is refused (' + openRedir.status + ')', openRedir.status === 400 && !(openRedir.headers.get('Location') || '').includes('accounts.google.com') && !openRedir.text.includes('accounts.google.com'));
const queryReturn = await J(await split.dispatchFetch(workerOrigin + '/account/oauth/google/start?return=' + encodeURIComponent('https://signedchange.com/app.html?next=https://evil.example'), { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.12' } }));
t('F1 a return URL with a query string is refused', queryReturn.status === 400);
const badPath = await J(await split.dispatchFetch(workerOrigin + '/account/oauth/google/start?return=' + encodeURIComponent('https://signedchange.com/other.html#account'), { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.13' } }));
t('F1 a return path other than /app.html is refused', badPath.status === 400);
const foreign = await J(await split.dispatchFetch('https://evil.example/account/oauth/google/start?return=' + encodeURIComponent(goodReturn), { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.14' } }));
t('F1 a foreign origin cannot choose the redirect URI even with an allow-listed return', foreign.status === 401 && !foreign.text.includes('accounts.google.com'));
await split.dispose();

// ---- SEC-07: OAuth completion works under a script-src 'self' CSP ----
const done = await req('/account/oauth/done.js');
const doneText = await done.text();
t('SEC-07 completion script is same-origin JavaScript with nosniff', done.status === 200 && (done.headers.get('Content-Type') || '').startsWith('text/javascript') && done.headers.get('X-Content-Type-Options') === 'nosniff' && doneText.includes('localStorage.setItem("sc_session"'));
t('SEC-07 completion script accepts only a session-shaped value', doneText.includes('/^v2s\\.[\\w-]+\\.[\\w-]+$/'));
t('F1 completion script uses an allow-listed data-return and a hash session fragment', doneText.includes('data-return') && doneText.includes('dest.hash="session="+s') && doneText.includes('pathname!=="/app.html"'));

t('S2-F1 completion script clears the pending marker on the same-origin path and echoes the hand-off value only on the cross-origin path', doneText.includes('sessionStorage.removeItem("sc_oauth_pending")') && doneText.includes('data-handoff') && doneText.includes('"&n="+n'));

// ---- SEC-08: unexpected exceptions give one generic JSON 500, never a stack or message ----
const broken = mk({}, { noDo: true });
const crash = await J(await broken.dispatchFetch('http://w/account/new', { method: 'POST', headers: { Origin: O, 'CF-Connecting-IP': '198.51.100.9' } }));
t('SEC-08 an internal exception is a generic JSON 500 with CORS (' + crash.status + ')', crash.status === 500 && crash.body.ok === false && crash.body.error === 'Something went wrong on our side. Please try again.' && crash.headers.get('Access-Control-Allow-Origin') === O && !/TypeError|undefined|stack|at /.test(crash.text));
await broken.dispose();

// SEC-12: probe PBKDF2 inside Miniflare/workerd (not Node's WebCrypto). Hosted
// Workers may still cap iterations at 100,000 even when local workerd does not.
const probeMf = new Miniflare({
  modules: true,
  script: `export default { async fetch(req) {
    const n = Number(new URL(req.url).searchParams.get('n'));
    const salt = new Uint8Array(16);
    try {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('probe password'), 'PBKDF2', false, ['deriveBits']);
      await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: n }, key, 256);
      return new Response('ok');
    } catch (e) { return new Response((e && e.name) + ':' + (e && e.message), { status: 500 }); }
  } }`,
});
async function tryIter(n) {
  const r = await probeMf.dispatchFetch('http://w/?n=' + n);
  const body = await r.text();
  return { status: r.status, body };
}
const atCap = await tryIter(100000);
const overCap = await tryIter(100001);
const owasp = await tryIter(600000);
t('SEC-12 workerd PBKDF2-SHA-256 at 100000 iterations succeeds', atCap.status === 200 && atCap.body === 'ok');
t('SEC-12 local workerd above the hosted 100000 cap is recorded (100001=' + overCap.status + ':' + overCap.body + ', 600000=' + owasp.status + ':' + owasp.body + ')', atCap.status === 200);
await probeMf.dispose();

await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
