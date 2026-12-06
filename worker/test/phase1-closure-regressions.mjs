// Phase 1 closure regression tests (integrator, 6 Dec 2026). One block per closure code fix:
//   AUD  cold Google auto-link / password clear is written to the customer audit trail (oauth.js linkIdentity)
//   OWN  ownsData also reads the durable used:<id> counter, so an expired adoc: row cannot let a claim strand documents (DEF-1/F4/MIG-03)
//   NEW  the 5-per-day /account/new cap is keyed on the IPv6 /64, IPv4 unchanged (RL 4.1)
//   NAF  docs.js noteAuthFailure buckets IPv6 by /64 and no longer clears every bucket on overflow (RL 4.2)
//   TOK  verification and reset tokens are spent atomically before use (SEC-14)
//   L3   OAuth start and callback share one origin predicate (start no longer accepts any *.workers.dev host)
//   ERA  eraseDoc pages through the adoc: index, so a busy account's older document loses its index row (DEF-7)
// Written to FAIL against ee8607f and PASS on the closure candidate. To see the "before" result build ee8607f's
// worker and run with SC_WORKER_SCRIPT=<path to that dist/worker.js> (the NAF block bundles ../src/docs.js, so it
// reflects whatever source tree it runs in). Local Miniflare + loopback OAuth fixture; no network, no secrets, fake mail.
import http from 'node:http';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { Miniflare } from 'miniflare';

const SCRIPT = process.env.SC_WORKER_SCRIPT || 'dist/worker.js';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const enc = new TextEncoder();
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

// ---- loopback OAuth fixture (same shape as phase1-claim-oauth-regressions.mjs) ----
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const ex = await crypto.subtle.exportKey('jwk', pair.publicKey);
const jwk = { kty: 'RSA', n: ex.n, e: ex.e, alg: 'RS256', kid: 'k', use: 'sig' };
const b64 = b => Buffer.from(b).toString('base64url');
async function jwt(c) { const d = b64(enc.encode(JSON.stringify({ alg: 'RS256', kid: 'k' }))) + '.' + b64(enc.encode(JSON.stringify(c))); return d + '.' + b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(d)))); }
const codes = new Map();
const srv = http.createServer((rq, rs) => {
  const u = new URL(rq.url, 'http://127.0.0.1');
  if (u.pathname.startsWith('/jwks/')) { rs.writeHead(200, { 'content-type': 'application/json' }); rs.end(JSON.stringify({ keys: [jwk] })); return; }
  const ch = []; rq.on('data', c => ch.push(c));
  rq.on('end', () => { const f = new URLSearchParams(Buffer.concat(ch).toString()); const tok = codes.get(f.get('code')); rs.writeHead(tok ? 200 : 400, { 'content-type': 'application/json' }); rs.end(JSON.stringify(tok ? { id_token: tok } : { error: 'x' })); });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const fixtureBase = 'http://127.0.0.1:' + srv.address().port;
const O = 'https://signedchange-app.surge.sh';
const BASE = { SITE_ORIGIN: O, RECEIVER_EMAIL: 'r@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'closure', MAIL_TRANSPORT: 'fake' };
const mk = (extra = {}) => new Miniflare({ scriptPath: SCRIPT, modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, bindings: { ...BASE, ...extra } });
const J = async r => { const text = await r.text(); let body = {}; try { body = JSON.parse(text); } catch { body = {}; } return { status: r.status, body, text }; };
const B = tok => ({ Authorization: 'Bearer ' + tok });
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Closure wording', price: '10.00', currency: 'USD', date: '2026-11-21', title: 'Closure' };

function harness(app) {
  let ipn = 0;
  const req = (p, o = {}) => app.dispatchFetch((o.origin || 'http://w') + p, { method: o.method || 'GET', body: o.body, redirect: 'manual', headers: { 'Content-Type': 'application/json', Origin: O, 'CF-Connecting-IP': o.ip || ('198.18.' + Math.floor(++ipn / 250) + '.' + (ipn % 250 + 1)), ...(o.headers || {}) } }).then(J);
  return { req };
}
async function mailToken(kv, kind, to) {
  let best = null;
  for (const k of (await kv.list({ prefix: 'mailauth:' })).keys) { const row = JSON.parse(await kv.get(k.name)); if (row && row.kind === kind && row.to === to && (!best || row.at >= best.at)) best = row; }
  return best ? best.token : '';
}
async function passwordAccount(req, kv, email, password) {
  await req('/account/register', { method: 'POST', body: JSON.stringify({ email, password }) });
  await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: await mailToken(kv, 'verify', email) }) });
  const login = await req('/account/login', { method: 'POST', body: JSON.stringify({ email, password }) });
  return login.body.session || '';
}
async function auditRows(kv, acct) {
  const out = [];
  for (const k of (await kv.list({ prefix: 'aud:' + acct + ':' })).keys) out.push(JSON.parse(await kv.get(k.name)));
  return out;
}

const fx = mk({ OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: fixtureBase });
const fkv = await fx.getKVNamespace('PAYMENTS');
const F = harness(fx);
async function google(sub, email, headers = {}) {
  const st = await F.req('/account/oauth/google/start', { headers });
  const code = 'c' + Math.random().toString(36).slice(2);
  codes.set(code, await jwt({ iss: 'https://fixture.signedchange.test/google', aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), nonce: st.body.nonce, sub, email, email_verified: true }));
  return F.req('/account/oauth/google/callback', { method: 'POST', body: JSON.stringify({ state: st.body.state, code }), headers });
}

// ---- AUD: cold auto-link that clears a password is audited on the holder ----
{
  const email = 'aud-cold@example.com';
  const sess = await passwordAccount(F.req, fkv, email, 'correct horse battery 1');
  const holder = await fkv.get('em:' + await hex('email-v1:' + email));
  const g = await google('aud-sub-1', email);
  const rows = await auditRows(fkv, holder);
  const row = rows.find(r => r.action === 'oauth-autolink');
  t('AUD setup: verified password account, cold Google sign-in to the same email succeeds (' + g.status + ')', !!sess && g.status === 200 && !!g.body.session);
  t('AUD the cold auto-link is in the customer audit trail with passwordCleared and sessionsRevoked', !!row && row.provider === 'google' && row.cold === true && row.passwordCleared === true && row.sessionsRevoked === true);
  t('AUD the audit row carries no email, provider subject or token', !!row && !JSON.stringify(row).includes(email) && !JSON.stringify(row).includes('aud-sub-1') && !JSON.stringify(row).includes(g.body.session || 'x'));
  // Signed-in linking (keeps the password) is audited too, as a non-cold link.
  const email2 = 'aud-link@example.com';
  const s2 = await passwordAccount(F.req, fkv, email2, 'correct horse battery 2');
  const id2 = await fkv.get('em:' + await hex('email-v1:' + email2));
  const l2 = await google('aud-sub-2', email2, B(s2));
  const r2 = (await auditRows(fkv, id2)).find(r => r.action === 'oauth-link');
  t('AUD a signed-in Google link is audited as oauth-link (cold false) (' + l2.status + ')', l2.status === 200 && !!r2 && r2.cold === false && r2.provider === 'google');
}

// ---- OWN: an expired adoc: row must not let a claim strand the signed-in account's documents ----
{
  const app = mk(); const kv = await app.getKVNamespace('PAYMENTS'); const { req } = harness(app);
  const email = 'own@example.com';
  const sess = await passwordAccount(req, kv, email, 'correct horse battery 3');
  const made = await req('/doc/create', { method: 'POST', headers: B(sess), body: JSON.stringify({ v: 3, template: 'custom', fields, creatorSig: png, mode: 'remote' }) });
  const link = new URL(String(made.body.signUrl || 'http://x/#d=&t=').replace('#', '?'));
  const docId = link.searchParams.get('d'); const signTok = link.searchParams.get('t');
  // Simulate the adoc: index row expiring while doc: is still live (DOC_TTL vs adoc TTL drift, DEF-5).
  const adoc = (await kv.list({ prefix: 'adoc:' })).keys;
  for (const k of adoc) await kv.delete(k.name);
  const legacy = await req('/account/new', { method: 'POST', body: '{}' });
  const key = legacy.body.id + '.' + legacy.body.key;
  const claim = await req('/account/claim', { method: 'POST', headers: B(sess), body: JSON.stringify({ legacy: key }) });
  t('OWN setup: the signed-in account made a remote document, its adoc: row was removed (' + made.status + ', ' + adoc.length + ' rows)', made.status === 200 && !!docId && adoc.length >= 1);
  t('OWN the claim is refused as claim-would-strand even though adoc: is gone (' + claim.status + ' ' + (claim.body.error || '') + ')', claim.status === 409 && claim.body.error === 'claim-would-strand');
  const stillMe = await req('/account/me', { headers: B(sess) });
  const keyMe = await req('/account/me', { headers: B(key) });
  t('OWN the owner is not locked out: the session and the legacy key both still work (' + stillMe.status + '/' + keyMe.status + ')', stillMe.status === 200 && keyMe.status === 200);
  const signing = await req('/doc/get?d=' + docId + '&t=' + signTok);
  t('OWN the signing link still opens the document (' + signing.status + ')', signing.status === 200 && signing.body.ok === true && signing.body.fields && signing.body.fields.desc === 'Closure wording');
  // Control: an account that never made a document can still claim (the new check is not a blanket refusal).
  const s2 = await passwordAccount(req, kv, 'own-clean@example.com', 'correct horse battery 4');
  const l2 = await req('/account/new', { method: 'POST', body: '{}' });
  const c2 = await req('/account/claim', { method: 'POST', headers: B(s2), body: JSON.stringify({ legacy: l2.body.id + '.' + l2.body.key }) });
  t('OWN control: an account with no documents still claims a key (' + c2.status + ')', c2.status === 200 && c2.body.id === l2.body.id);
  await app.dispose();
}

// ---- NEW: 5/day new-account cap per IPv6 /64 (IPv4 behaviour unchanged) ----
{
  const app = mk(); const { req } = harness(app);
  const v6 = [];
  for (let i = 1; i <= 7; i++) v6.push((await req('/account/new', { method: 'POST', body: '{}', ip: '2001:db8:aa:bb::' + i.toString(16) })).status);
  t('NEW 7 addresses in one IPv6 /64: first 5 succeed, then 429 (' + v6.join(',') + ')', v6.slice(0, 5).every(s => s === 200) && v6.slice(5).every(s => s === 429));
  const other = await req('/account/new', { method: 'POST', body: '{}', ip: '2001:db8:aa:cc::1' });
  t('NEW a different /64 is not affected (' + other.status + ')', other.status === 200);
  const v4 = [];
  for (let i = 1; i <= 6; i++) v4.push((await req('/account/new', { method: 'POST', body: '{}', ip: '192.0.2.77' })).status);
  const v4b = await req('/account/new', { method: 'POST', body: '{}', ip: '192.0.2.78' });
  t('NEW IPv4 unchanged: one address gets 5 then 429, a neighbour address is separate (' + v4.join(',') + '/' + v4b.status + ')', v4.slice(0, 5).every(s => s === 200) && v4[5] === 429 && v4b.status === 200);
  await app.dispose();
}

// ---- NAF: docs.js noteAuthFailure (imports the source tree it runs in) ----
{
  const tmp = mkdtempSync(join(tmpdir(), 'sc-closure-'));
  buildSync({ entryPoints: [fileURLToPath(new URL('../src/docs.js', import.meta.url))], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'docs.bundle.mjs'), logLevel: 'error' });
  const D = await import(pathToFileURL(join(tmp, 'docs.bundle.mjs')).href);
  rmSync(tmp, { recursive: true, force: true });
  const r = [];
  for (let i = 1; i <= 9; i++) r.push(D.noteAuthFailure('2001:db8:1:2::' + i.toString(16)));
  t('NAF 9 failures from 9 addresses in one /64: the 9th is refused (' + r.map(Number).join('') + ')', r.slice(0, 8).every(x => x === false) && r[8] === true);
  for (let i = 1; i <= 9; i++) D.noteAuthFailure('192.0.2.200');
  for (let i = 0; i < 5200; i++) D.noteAuthFailure('10.' + (i >> 16 & 255) + '.' + (i >> 8 & 255) + '.' + (i & 255));
  // The old Map cleared every bucket on the first hit of an existing key after the flood, so check two calls.
  const afterFlood = [D.noteAuthFailure('192.0.2.200'), D.noteAuthFailure('192.0.2.200')];
  t('NAF a flood of 5200 fresh keys does not reset a blocked bucket (' + afterFlood.map(Number).join('') + ')', afterFlood[0] === true && afterFlood[1] === true);
  t('NAF an unrelated IPv4 address still starts at zero', D.noteAuthFailure('192.0.2.201') === false);
}

// ---- TOK: reset / verify tokens are single-use under a parallel race ----
{
  const app = mk(); const kv = await app.getKVNamespace('PAYMENTS'); const { req } = harness(app);
  const email = 'tok@example.com';
  await passwordAccount(req, kv, email, 'correct horse battery 5');
  await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email }) });
  const rt = await mailToken(kv, 'reset', email);
  const outs = await Promise.all(['parallel password AAAA1', 'parallel password BBBB2', 'parallel password CCCC3'].map(password => req('/account/reset', { method: 'POST', body: JSON.stringify({ token: rt, password }) })));
  const okCount = outs.filter(o => o.status === 200).length;
  t('TOK setup: a reset token was issued', rt.length > 20);
  t('TOK three parallel resets with one token: exactly one succeeds (' + outs.map(o => o.status).join(',') + ')', okCount === 1);
  const winner = ['parallel password AAAA1', 'parallel password BBBB2', 'parallel password CCCC3'][outs.findIndex(o => o.status === 200)];
  const login = winner ? await req('/account/login', { method: 'POST', body: JSON.stringify({ email, password: winner }) }) : { status: 0 };
  t('TOK the winning password is the one that works (' + login.status + ')', login.status === 200);
  const replay = await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: rt, password: 'replayed password 9999' }) });
  t('TOK a later replay of the spent token is refused (' + replay.status + ')', replay.status === 400);
  // verify: a parallel double use is counted once (no second audit row).
  const e2 = 'tok-verify@example.com';
  await req('/account/register', { method: 'POST', body: JSON.stringify({ email: e2, password: 'correct horse battery 6' }) });
  const vt = await mailToken(kv, 'verify', e2);
  const vs = await Promise.all([1, 2, 3].map(() => req('/account/verify', { method: 'POST', body: JSON.stringify({ token: vt }) })));
  t('TOK three parallel verifies with one token: exactly one succeeds (' + vs.map(o => o.status).join(',') + ')', vs.filter(o => o.status === 200).length === 1);
  const fresh = await passwordAccount(req, kv, 'tok-normal@example.com', 'correct horse battery 7');
  t('TOK normal register, verify and login still work', !!fresh);
  await app.dispose();
}

// ---- TOK (KV window model): a token row still visible after delete (hosted KV caches reads up to ~60 s) ----
// Local Miniflare KV is strongly consistent, so the black-box race above passes even at ee8607f. This block bundles
// src/accounts.js and runs reset/verify against an in-memory KV whose token rows stay readable after delete,
// which is what a second colo can see on hosted KV. Only the atomic GIFT_LOCK spend stops the second use.
{
  const tmp = mkdtempSync(join(tmpdir(), 'sc-closure-acc-'));
  buildSync({ entryPoints: [fileURLToPath(new URL('../src/accounts.js', import.meta.url))], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'accounts.bundle.mjs'), logLevel: 'error' });
  const A = await import(pathToFileURL(join(tmp, 'accounts.bundle.mjs')).href);
  rmSync(tmp, { recursive: true, force: true });
  const m = new Map(); const ghost = new Map();
  const kvStale = {
    async get(k, type) { const v = m.has(k) ? m.get(k) : ghost.get(k); if (v == null) return null; return type === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { if (/^(rst|ver):/.test(k) && m.has(k)) ghost.set(k, m.get(k)); m.delete(k); },
    async list() { return { keys: [], list_complete: true }; },
  };
  const counts = new Map();
  const lockMock = { idFromName: n => n, get: n => ({ fetch: async (_u, init) => { const b = JSON.parse(init.body); const c = counts.get(n) || 0; if (b.op === 'use') { if (b.limit != null && c >= b.limit) return Response.json({ ok: false, n: c }); counts.set(n, c + 1); return Response.json({ ok: true, n: c + 1 }); } if (b.op === 'get') return Response.json({ ok: true, n: c }); return Response.json({ ok: true }); } }) };
  const env = { PAYMENTS: kvStale, GIFT_LOCK: lockMock };
  const rq = body => ({ headers: { get: () => null }, json: async () => body });
  await kvStale.put('acct:acctT', JSON.stringify({ email: 't@example.com', emailVerified: true, created: new Date().toISOString() }));
  const rtok = 'q'.repeat(43);
  await kvStale.put('rst:' + await hex('rst:' + rtok), JSON.stringify({ acct: 'acctT', exp: Date.now() + 3600e3 }));
  const first = await A.reset(rq({ token: rtok, password: 'first password 1111' }), env, {});
  const second = await A.reset(rq({ token: rtok, password: 'second password 2222' }), env, {});
  t('TOK (KV window) a reset token still readable after delete works once only (' + first.status + ',' + second.status + ')', first.status === 200 && second.status === 400);
  const vtok = 'v'.repeat(43);
  await kvStale.put('ver:' + await hex('ver:' + vtok), JSON.stringify({ acct: 'acctT', exp: Date.now() + 3600e3 }));
  const v1 = await A.verify(rq({ token: vtok }), env, {}); const v2 = await A.verify(rq({ token: vtok }), env, {});
  t('TOK (KV window) a verify token still readable after delete works once only (' + v1.status + ',' + v2.status + ')', v1.status === 200 && v2.status === 400);
  const envDown = { PAYMENTS: kvStale, GIFT_LOCK: { idFromName: n => n, get: () => ({ fetch: async () => { throw new Error('down'); } }) } };
  const rtok2 = 'z'.repeat(43);
  await kvStale.put('rst:' + await hex('rst:' + rtok2), JSON.stringify({ acct: 'acctT', exp: Date.now() + 3600e3 }));
  const down = await A.reset(rq({ token: rtok2, password: 'third password 3333' }), envDown, {});
  t('TOK if the lock is unreachable the token is refused, not used (fail closed) (' + down.status + ')', down.status === 400);
}

// ---- ERA: deleting an older document of an account with more than 1000 index rows removes its adoc: row ----
{
  const app = mk(); const kv = await app.getKVNamespace('PAYMENTS'); const { req } = harness(app);
  const acct = await req('/account/new', { method: 'POST', body: '{}' });
  const key = acct.body.id + '.' + acct.body.key;
  const draft = await req('/doc/draft', { method: 'POST', headers: B(key), body: JSON.stringify({ fields, template: 'custom' }) });
  const id = draft.body.id;
  // 1001 newer index rows sort before the real one (keys are newest first), pushing it past the first list() page.
  await Promise.all(Array.from({ length: 1001 }, (_, i) => kv.put('adoc:' + acct.body.id + ':0000000000' + String(i).padStart(6, '0') + ':filler' + i, '1')));
  const del = await req('/doc/cancel', { method: 'POST', headers: B(key), body: JSON.stringify({ d: id, action: 'delete' }) });
  let left = 0, cursor;
  do { const l = await kv.list({ prefix: 'adoc:' + acct.body.id + ':', cursor }); left += l.keys.filter(k => k.name.endsWith(':' + id)).length; cursor = l.list_complete ? undefined : l.cursor; } while (cursor);
  t('ERA setup: draft saved and deleted by its owner (' + draft.status + ', ' + del.status + ')', draft.status === 200 && !!id && del.status === 200);
  t('ERA the deleted document has no adoc: row left behind past the first 1000 keys (' + left + ' left)', left === 0);
  await app.dispose();
}

// ---- L3: start and callback use the same origin predicate ----
{
  const workerOrigin = 'https://signedchange-unlock.signedchange.workers.dev';
  const cfg = { SITE_ORIGIN: 'https://signedchange.com', ENVIRONMENT: 'preview', GOOGLE_CLIENT_ID: 'preview-client', GOOGLE_CLIENT_SECRET: 'preview-secret-not-real' };
  const ret = encodeURIComponent('https://signedchange.com/app.html#account');
  const noList = mk(cfg); const nkv = await noList.getKVNamespace('PAYMENTS');
  const r1 = await harness(noList).req('/account/oauth/google/start?return=' + ret, { origin: workerOrigin });
  const rows1 = (await nkv.list({ prefix: 'oauthst:' })).keys.length;
  t('L3 without OAUTH_ALLOWED_ORIGINS, start on a workers.dev origin fails closed before Google (' + r1.status + ', ' + rows1 + ' state rows)', r1.status === 401 && rows1 === 0);
  const other = await harness(noList).req('/account/oauth/google/start?return=' + ret, { origin: 'https://attacker-zone.someone.workers.dev' });
  t('L3 an arbitrary *.workers.dev host can no longer choose the redirect_uri (' + other.status + ')', other.status === 401);
  await noList.dispose();
  const listed = mk({ ...cfg, OAUTH_ALLOWED_ORIGINS: workerOrigin });
  const r2 = await listed.dispatchFetch(workerOrigin + '/account/oauth/google/start?return=' + ret, { redirect: 'manual', headers: { 'CF-Connecting-IP': '198.51.100.90' } });
  t('L3 with the Worker origin listed, start still 302s to Google (' + r2.status + ')', r2.status === 302 && (r2.headers.get('Location') || '').startsWith('https://accounts.google.com/'));
  await listed.dispose();
}

await fx.dispose();
srv.close();
const pass = res.filter(Boolean).length;
console.log(`phase1-closure-regressions: ${pass}/${res.length} passed`);
process.exit(pass === res.length ? 0 : 1);
