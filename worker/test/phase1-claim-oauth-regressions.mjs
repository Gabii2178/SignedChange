// Phase 1 regression tests for SC Scout findings SEC-24 (claim lock-out), SEC-30 (pre-account takeover),
// SEC-27 (retired key still authenticates) and SEC-28 (cross-site simple POST). Source: scratch/proof-http.mjs (SC Scout).
// WRITTEN TO PASS ONCE THE BUGS ARE FIXED. Against f4f1231 they FAILED (that is the evidence the bugs existed).
// Assertions are outcome-based so more than one valid fix passes (e.g. refuse the claim OR move the credentials).
// Local Miniflare + a loopback OAuth fixture on 127.0.0.1 (no network, no secrets, MAIL_TRANSPORT=fake, no real mail).
// Registered in scripts/test-all.mjs (worker group) at Phase 1 integration, once the fixes landed.
import http from 'node:http';
import { Miniflare } from 'miniflare';

const enc = new TextEncoder();
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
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
const base = 'http://127.0.0.1:' + srv.address().port;
const O = 'https://signedchange-app.surge.sh';
const app = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'r@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'regress', MAIL_TRANSPORT: 'fake', OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base } });
const kv = await app.getKVNamespace('PAYMENTS');
let ipn = 0;
const J = async r => { const text = await r.text(); let body = {}; try { body = JSON.parse(text); } catch { body = {}; } return { status: r.status, body, text, acao: r.headers.get('Access-Control-Allow-Origin') }; };
const req = (p, o = {}) => app.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { 'Content-Type': 'application/json', Origin: O, 'CF-Connecting-IP': '198.51.100.' + (1 + (ipn++ % 250)), ...(o.headers || {}) } }).then(J);
const B = tok => ({ Authorization: 'Bearer ' + tok });
async function google(sub, email, headers = {}) {
  const st = await req('/account/oauth/google/start', { headers });
  const code = 'c' + Math.random().toString(36).slice(2);
  codes.set(code, await jwt({ iss: 'https://fixture.signedchange.test/google', aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), nonce: st.body.nonce, sub, email, email_verified: true }));
  return req('/account/oauth/google/callback', { method: 'POST', body: JSON.stringify({ state: st.body.state, code }), headers });
}
const mailCount = async () => (await kv.list({ prefix: 'mailauth:' })).keys.length;
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'x', price: '10.00', currency: 'USD', date: '2026-11-21', title: 'T' };
const draftOf = key => req('/doc/draft', { method: 'POST', headers: B(key), body: JSON.stringify({ fields, template: 'custom' }) });

// ---- SEC-24: claiming a legacy key from an OAuth-only account must never strand the legacy account's documents ----
{
  const legacy = await req('/account/new', { method: 'POST', body: '{}' });
  const key = legacy.body.id + '.' + legacy.body.key;
  const draft = await draftOf(key);
  const g1 = await google('gsub-1', 'owner1@example.com');
  const claim = await req('/account/claim', { method: 'POST', headers: B(g1.body.session), body: JSON.stringify({ legacy: key }) });
  await req('/account/logout', { method: 'POST', headers: B(g1.body.session) });
  // After logout the owner must still be able to reach the document by some credential: the old key, or the same Google sign-in.
  const viaKey = await req('/account/me', { headers: B(key) });
  const again = await google('gsub-1', 'owner1@example.com');
  const viaGoogle = again.body.session ? await req('/account/me', { headers: B(again.body.session) }) : { status: again.status, body: {} };
  const keyDocs = viaKey.status === 200 ? (viaKey.body.docs || []).length : 0;
  const googleDocs = viaGoogle.status === 200 ? (viaGoogle.body.docs || []).length : 0;
  t('SEC-24 setup: legacy account with one draft, OAuth-only account signed in (draft ' + draft.status + ', google ' + g1.status + ')', draft.status === 200 && g1.status === 200 && !!g1.body.session);
  t('SEC-24 after claim + logout the legacy document is still reachable by the old key or by the same Google sign-in (claim ' + claim.status + ', key ' + viaKey.status + '/' + keyDocs + ' docs, google ' + again.status + '/' + googleDocs + ' docs)', keyDocs === 1 || googleDocs === 1);
  const before = await mailCount();
  await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'owner1@example.com' }) });
  const stranded = !(keyDocs === 1 || googleDocs === 1);
  t('SEC-24 the owner is never left with no way in at all (no key, no Google, and no reset mail either)', !(stranded && (await mailCount()) === before));
}

// ---- SEC-30: an attacker-registered password account must not be silently linked to the victim's OAuth sign-in ----
{
  await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'target@example.com', password: 'attacker-password-9' }) });
  let vtok = '';
  for (const k of (await kv.list({ prefix: 'mailauth:' })).keys) { const row = JSON.parse(await kv.get(k.name)); if (row && row.kind === 'verify' && row.to === 'target@example.com') vtok = row.token; }
  const clicked = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: vtok }) }); // the victim clicks the mail they received
  const victim = await google('gsub-victim', 'target@example.com');
  const vdraft = await draftOf(victim.body.session);
  const atk = await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'target@example.com', password: 'attacker-password-9' }) });
  const atkMe = atk.body.session ? await req('/account/me', { headers: B(atk.body.session) }) : { status: atk.status, body: {} };
  const atkDocs = atkMe.status === 200 ? (atkMe.body.docs || []).length : 0;
  t('SEC-30 setup: victim confirmed the mail, signed in with Google and created a draft (' + clicked.status + '/' + victim.status + '/' + vdraft.status + ')', clicked.status === 200 && victim.status === 200 && vdraft.status === 200);
  t('SEC-30 the attacker\'s earlier password cannot open the victim\'s documents after the victim signs in with Google (attacker login ' + atk.status + ', sees ' + atkDocs + ' docs)', atkDocs === 0);
}

// ---- SEC-27: a retired account's legacy key must stop authenticating ----
// Integration note (Phase 1 integrator): the original setup retired L1 by claiming L2 from an OAuth session on L1.
// After Gatekeeper's MIG-01 interim, a provider-only (no password) session cannot claim, so that claim now answers
// 409 claim-oauth-only and retires nothing. The block now checks both outcomes: (a) the old path is refused and L1's
// key keeps working (nothing stranded); (b) a retired record that still carries kh (the pre-fix F-05 shape, seeded
// directly in local Miniflare KV) no longer authenticates through docs.js auth().
{
  const l1 = await req('/account/new', { method: 'POST', body: '{}' });
  const l1key = l1.body.id + '.' + l1.body.key;
  const g2 = await google('gsub-2', 'owner2@example.com', B(l1key)); // Google linked onto legacy account L1
  const l2 = await req('/account/new', { method: 'POST', body: '{}' });
  const claim2 = await req('/account/claim', { method: 'POST', headers: B(g2.body.session), body: JSON.stringify({ legacy: l2.body.id + '.' + l2.body.key }) });
  const l1rec = JSON.parse(await kv.get('acct:' + l1.body.id));
  const l1me = await req('/account/me', { headers: B(l1key) });
  t('SEC-27 setup (a): a provider-only claim is refused and retires nothing; L1 key still works (claim ' + claim2.status + ' ' + (claim2.body.error || '') + ', retiredInto ' + !!l1rec.retiredInto + ', me ' + l1me.status + ')', claim2.status === 409 && claim2.body.error === 'claim-oauth-only' && !l1rec.retiredInto && !!l1rec.kh && l1me.status === 200);
  const r1 = await req('/account/new', { method: 'POST', body: '{}' });
  const r1key = r1.body.id + '.' + r1.body.key;
  const r1rec = JSON.parse(await kv.get('acct:' + r1.body.id));
  r1rec.retiredInto = l1.body.id; // pre-fix retired record that kept kh
  await kv.put('acct:' + r1.body.id, JSON.stringify(r1rec));
  const me = await req('/account/me', { headers: B(r1key) });
  const create = await draftOf(r1key);
  t('SEC-27 the retired account\'s key answers 401 on /account/me and /doc/draft (' + me.status + '/' + create.status + ')', !!r1rec.kh && me.status === 401 && create.status === 401);
}

// ---- SEC-28: a cross-site simple request (foreign Origin, text/plain) must not trigger state changes ----
{
  const evil = { Origin: 'https://evil.example', 'Content-Type': 'text/plain' };
  await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'victim@example.com', password: 'attacker-password-1' }) });
  const m0 = await mailCount();
  const forgot = await req('/account/forgot', { method: 'POST', headers: evil, body: JSON.stringify({ email: 'victim@example.com' }) });
  const m1 = await mailCount();
  const before = (await kv.list({ prefix: 'acct:' })).keys.length;
  const made = await req('/account/new', { method: 'POST', headers: evil, body: '{}' });
  const after = (await kv.list({ prefix: 'acct:' })).keys.length;
  t('SEC-28 foreign-Origin text/plain POST to /account/forgot is refused (4xx) and sends no mail (' + forgot.status + ', mail records +' + (m1 - m0) + ')', forgot.status >= 400 && forgot.status < 500 && m1 === m0);
  t('SEC-28 foreign-Origin text/plain POST to /account/new is refused (4xx) and creates no account (' + made.status + ', accounts +' + (after - before) + ')', made.status >= 400 && made.status < 500 && after === before);
  const okForgot = await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'victim@example.com' }) });
  const okNew = await req('/account/new', { method: 'POST', body: '{}' });
  t('SEC-28 control: the real site origin with application/json still works (' + okForgot.status + '/' + okNew.status + ')', okForgot.status === 200 && okNew.status === 200);
}

await app.dispose(); srv.close();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
