// OAuth authorization-code checks against a local token and JWKS server.
// No live Google, Apple, or Microsoft account is contacted.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { issuerOk } from '../src/oauth-claims.mjs';

const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const enc = new TextEncoder();
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Claimed valve wording', price: '10.00', currency: 'USD', date: '2026-11-21', title: 'Claim' };
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const exported = await crypto.subtle.exportKey('jwk', pair.publicKey);
const publicJwk = { kty: 'RSA', n: exported.n, e: exported.e, alg: 'RS256', kid: 'test-kid', use: 'sig' };
const b64 = bytes => Buffer.from(bytes).toString('base64url');
async function jwt(claims, header = {}) {
  const head = b64(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'test-kid', ...header })));
  const body = b64(enc.encode(JSON.stringify(claims)));
  const data = head + '.' + body;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(data));
  return data + '.' + b64(new Uint8Array(sig));
}
const codes = new Map();
const exchanges = [];
let jwksPlan = 'ok';
const server = http.createServer((rq, rs) => {
  const u = new URL(rq.url, 'http://127.0.0.1');
  if (rq.method === 'GET' && u.pathname.startsWith('/jwks/')) {
    if (jwksPlan === 'down') { rs.writeHead(500); rs.end('jwks-internal-detail'); return; }
    if (jwksPlan === 'empty-once') { jwksPlan = 'ok'; rs.writeHead(200, { 'content-type': 'application/json' }); rs.end(JSON.stringify({ keys: [] })); return; }
    rs.writeHead(200, { 'content-type': 'application/json' });
    rs.end(JSON.stringify({ keys: [publicJwk] }));
    return;
  }
  if (rq.method === 'POST' && u.pathname.startsWith('/token/')) {
    const chunks = [];
    rq.on('data', c => chunks.push(c));
    rq.on('end', () => {
      const form = new URLSearchParams(Buffer.concat(chunks).toString());
      exchanges.push({
        provider: u.pathname.split('/').pop(),
        redirect: form.get('redirect_uri') || '',
        verifier: form.get('code_verifier') || '',
        grant: form.get('grant_type') || '',
        secret: form.get('client_secret') || '',
      });
      const issued = codes.get(form.get('code') || '');
      if (!issued) {
        rs.writeHead(400, { 'content-type': 'application/json' });
        rs.end(JSON.stringify({ error: 'invalid_grant', error_description: 'secret-provider-detail', access_token: 'provider-access-token', id_token: 'forged-id-token' }));
        return;
      }
      codes.delete(form.get('code') || '');
      rs.writeHead(200, { 'content-type': 'application/json' });
      rs.end(JSON.stringify({ id_token: issued, access_token: 'provider-access-token', token_type: 'Bearer' }));
    });
    return;
  }
  rs.writeHead(404); rs.end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const O = 'https://signedchange-app.surge.sh';
function mf(extra = {}) {
  return new Miniflare({
    scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'],
    durableObjects: { GIFT_LOCK: 'GiftLock' },
    bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', MAIL_TRANSPORT: 'fake', ...extra },
  });
}
const J = async r => { const text = await r.text(); let body = {}; try { body = JSON.parse(text); } catch { body = {}; } return { status: r.status, body, text, location: r.headers.get('Location') || '' }; };
let ipn = 0;
function mfReq(app, p, o = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.' + (40 + Math.floor(ipn++ / 25)), ...(o.headers || {}) };
  return app.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers });
}

const live = mf();
const pending = await J(await live.dispatchFetch('http://w/account/oauth/providers'));
t('1 providers are configuration pending without credentials', pending.body.ok === true && pending.body.providers.google === 'configuration-pending' && pending.body.providers.apple === 'configuration-pending' && pending.body.providers.microsoft === 'configuration-pending' && !pending.text.includes('secret'));
const blocked = await J(await live.dispatchFetch('http://w/account/oauth/google/start'));
t('1 start does not redirect when configuration is pending', blocked.body.error === 'configuration-pending' && blocked.body.provider === 'google' && blocked.status === 200);
await live.dispose();

const blockedPreview = mf({ ENVIRONMENT: 'preview', OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base });
const previewProviders = await J(await blockedPreview.dispatchFetch('http://w/account/oauth/providers'));
const previewStart = await J(await blockedPreview.dispatchFetch('http://w/account/oauth/google/start'));
t('1 fixture flags do nothing in preview', previewProviders.body.providers.google === 'configuration-pending' && previewProviders.body.providers.apple === 'configuration-pending' && previewProviders.body.providers.microsoft === 'configuration-pending' && previewStart.body.error === 'configuration-pending' && !previewStart.text.includes('nonce'));
await blockedPreview.dispose();
const blockedProd = mf({ ENVIRONMENT: 'production', OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base });
const prodProviders = await J(await blockedProd.dispatchFetch('http://w/account/oauth/providers'));
t('1 fixture flags do nothing in production', prodProviders.body.providers.google === 'configuration-pending' && !prodProviders.text.includes('fixture'));
await blockedProd.dispose();

const credPreview = mf({
  SITE_ORIGIN: 'https://signedchange.com', ENVIRONMENT: 'preview', OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base,
  GOOGLE_CLIENT_ID: 'preview-client', GOOGLE_CLIENT_SECRET: 'preview-secret-not-real',
});
const beforeReal = exchanges.length;
const ready = await J(await credPreview.dispatchFetch('https://signedchange.com/account/oauth/providers'));
const startedReal = await J(await credPreview.dispatchFetch('https://signedchange.com/account/oauth/google/start', { redirect: 'manual' }));
const evilStart = await J(await credPreview.dispatchFetch('https://evil.example/account/oauth/google/start'));
const badTenant = mf({ ENVIRONMENT: 'production', MICROSOFT_CLIENT_ID: 'ms-client', MICROSOFT_CLIENT_SECRET: 'ms-secret-value', MICROSOFT_TENANT: 'https://evil.example' });
const badTenantBody = await J(await badTenant.dispatchFetch('http://w/account/oauth/providers'));
const badTenantStart = await J(await badTenant.dispatchFetch('http://w/account/oauth/microsoft/start'));
t('1 a preview host uses the real authorize URL and not the fixture', ready.body.providers.google === 'ready' && ready.body.providers.apple === 'configuration-pending' && startedReal.status === 302 && startedReal.location.startsWith('https://accounts.google.com/o/oauth2/v2/auth?') && startedReal.location.includes('client_id=preview-client') && startedReal.location.includes('code_challenge=') && !startedReal.location.includes('preview-secret-not-real') && !startedReal.text.includes('nonce') && exchanges.length === beforeReal);
t('1 a foreign origin cannot choose the redirect URI', evilStart.status === 401 && !evilStart.text.includes('accounts.google.com') && !evilStart.text.includes('preview-secret-not-real'));
t('1 an arbitrary Microsoft tenant is not a provider', badTenantBody.body.providers.microsoft === 'configuration-pending' && badTenantStart.body.error === 'configuration-pending' && !badTenantStart.text.includes('ms-secret-value') && !badTenantStart.text.includes('evil.example'));
await credPreview.dispose();
await badTenant.dispose();

t('1 Microsoft common rejects an arbitrary issuer', issuerOk({ MICROSOFT_TENANT: 'common' }, 'microsoft', { iss: 'https://evil.example', tid: '11111111-1111-1111-1111-111111111111', ver: '2.0' }, false) === false);
t('1 Microsoft common rejects the common issuer', issuerOk({ MICROSOFT_TENANT: 'common' }, 'microsoft', { iss: 'https://login.microsoftonline.com/common/v2.0', tid: '11111111-1111-1111-1111-111111111111', ver: '2.0' }, false) === false);
t('1 Microsoft accepts only the matching tenant issuer', issuerOk({ MICROSOFT_TENANT: '22222222-2222-2222-2222-222222222222' }, 'microsoft', { iss: 'https://login.microsoftonline.com/22222222-2222-2222-2222-222222222222/v2.0', tid: '22222222-2222-2222-2222-222222222222', ver: '2.0' }, false) === true && issuerOk({ MICROSOFT_TENANT: '22222222-2222-2222-2222-222222222222' }, 'microsoft', { iss: 'https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0', tid: '11111111-1111-1111-1111-111111111111', ver: '2.0' }, false) === false);
t('1 Microsoft organizations rejects the personal tenant', issuerOk({ MICROSOFT_TENANT: 'organizations' }, 'microsoft', { iss: 'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0', tid: '9188040d-6c67-4c5b-b112-36a304b66dad', ver: '2.0' }, false) === false);
t('1 Microsoft consumers accepts only the personal tenant', issuerOk({ MICROSOFT_TENANT: 'consumers' }, 'microsoft', { iss: 'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0', tid: '9188040d-6c67-4c5b-b112-36a304b66dad', ver: '2.0' }, false) === true && issuerOk({ MICROSOFT_TENANT: 'consumers' }, 'microsoft', { iss: 'https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0', tid: '11111111-1111-1111-1111-111111111111', ver: '2.0' }, false) === false);
t('1 Google and Apple issuers are exact', issuerOk({}, 'google', { iss: 'https://accounts.google.com' }, false) === true && issuerOk({}, 'google', { iss: 'https://evil.example' }, false) === false && issuerOk({}, 'apple', { iss: 'https://appleid.apple.com' }, false) === true && issuerOk({}, 'apple', { iss: 'https://appleid.apple.com.evil.example' }, false) === false);

const app = mf({ OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base });
const req = (p, o = {}) => mfReq(app, p, o);
const kv = await app.getKVNamespace('PAYMENTS');
async function sha256hex(s) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function begin(provider = 'google', headers) {
  return J(await req('/account/oauth/' + provider + '/start', { headers }));
}
function claimsFor(provider, started, claims) {
  return {
    iss: 'https://fixture.signedchange.test/' + provider,
    aud: 'test-client',
    exp: Math.floor(Date.now() / 1000) + 600,
    iat: Math.floor(Date.now() / 1000),
    nonce: started.body.nonce,
    sub: 'sub-1',
    email_verified: false,
    ...(provider === 'microsoft' ? { tid: '11111111-1111-1111-1111-111111111111', ver: '2.0' } : {}),
    ...claims,
  };
}
async function finish(provider, started, claims, headers, opts = {}) {
  const token = opts.token || await jwt(claimsFor(provider, started, claims), opts.header || {});
  const code = opts.code === undefined ? ('c' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)) : opts.code;
  if (opts.register !== false && code) codes.set(code, token);
  const payload = { state: opts.state === undefined ? started.body.state : opts.state, ...(code ? { code } : {}), ...(opts.clientToken ? { id_token: opts.clientToken } : {}) };
  const response = await J(await req('/account/oauth/' + provider + '/callback', { method: 'POST', headers, body: JSON.stringify(payload) }));
  return { ...response, token };
}
const S = token => ({ Authorization: 'Bearer ' + token });

const offHost = await J(await app.dispatchFetch('https://signedchange.com/account/oauth/providers'));
t('1 fixture does not activate on a public host', offHost.body.providers.google === 'configuration-pending' && !offHost.text.includes('fixture'));

const started = await begin();
t('2 start returns a test state and not a verifier', started.body.ok === true && started.body.fixture === true && started.body.state && started.body.nonce && started.body.redirectUri === 'http://w/account/oauth/google/callback' && !started.text.includes('verifier') && !started.text.includes('client_secret'));
const signedIn = await finish('google', started, { email: 'oauth@example.com', email_verified: true, sub: 'google-user' });
const me = await J(await req('/account/me', { headers: S(signedIn.body.session) }));
const exchanged = exchanges[exchanges.length - 1];
t('2 a valid code opens a session', signedIn.body.ok === true && signedIn.body.created === true && me.body.ok === true && me.body.email === 'oauth@example.com' && me.body.emailVerified === true && !signedIn.text.includes('provider-access-token') && !signedIn.text.includes(signedIn.token) && !signedIn.text.includes('oauth@example.com'));
t('2 the code is exchanged with the stored redirect and PKCE', exchanged.provider === 'google' && exchanged.redirect === 'http://w/account/oauth/google/callback' && exchanged.grant === 'authorization_code' && exchanged.verifier.length >= 43 && exchanged.secret === '');
const replay = await finish('google', started, { email: 'oauth@example.com', email_verified: true, sub: 'google-user' }, undefined, { code: 'replay-code' });
t('2 a state cannot be reused', replay.body.ok === false && replay.status === 401);

const noCode = await begin();
const ignored = await finish('google', noCode, { email: 'ignored@example.com', email_verified: true, sub: 'ignored-sub' }, undefined, { code: '', register: false, clientToken: await jwt(claimsFor('google', noCode, { email: 'ignored@example.com', email_verified: true, sub: 'ignored-sub' })) });
t('2 a browser-supplied id token is ignored', ignored.body.ok === false && !ignored.text.includes('ignored@example.com') && !ignored.text.includes(ignored.token));

const badCode = await begin();
const invalid = await finish('google', badCode, { sub: 'unused' }, undefined, { code: 'missing-code', register: false });
t('3 an invalid authorization code is rejected', invalid.status === 401 && !invalid.text.includes('invalid_grant') && !invalid.text.includes('secret-provider-detail') && !invalid.text.includes('provider-access-token') && !invalid.text.includes('forged-id-token'));

const bad = await begin();
const forged = await jwt(claimsFor('google', bad, { email_verified: true, sub: 'forged-sub' }));
const sigAt = forged.lastIndexOf('.') + 5;
const flipped = forged.slice(0, sigAt) + (forged[sigAt] === 'a' ? 'b' : 'a') + forged.slice(sigAt + 1);
const badSig = await finish('google', bad, {}, undefined, { token: flipped });
t('3 a bad signature is rejected', badSig.body.ok === false);

const kid = await begin();
const badKid = await finish('google', kid, { sub: 'kid-user', email_verified: true }, undefined, { header: { kid: 'missing-kid' } });
t('3 an unknown signing key is rejected', badKid.body.ok === false);
const alg = await begin();
const badAlg = await finish('google', alg, { sub: 'alg-user', email_verified: true }, undefined, { header: { alg: 'none' } });
t('3 a forbidden algorithm is rejected', badAlg.body.ok === false);
const hs = await begin();
const badHs = await finish('google', hs, { sub: 'hs-user', email_verified: true }, undefined, { header: { alg: 'HS256' } });
t('3 an HMAC algorithm is rejected', badHs.body.ok === false);

const aud = await begin('apple');
const badAud = await finish('apple', aud, { aud: 'other-client', sub: 'apple-user', email_verified: true });
t('3 a wrong audience is rejected', badAud.body.ok === false);
const iss = await begin('microsoft');
const badIss = await finish('microsoft', iss, { iss: 'https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111/v2.0', sub: 'ms-user', email_verified: true });
t('3 a wrong issuer is rejected', badIss.body.ok === false);
const nonce = await begin();
const badNonce = await finish('google', nonce, { nonce: 'wrong-nonce', sub: 'nonce-user', email_verified: true });
t('3 a wrong nonce is rejected', badNonce.body.ok === false);
const expired = await begin();
const badExp = await finish('google', expired, { exp: Math.floor(Date.now() / 1000) - 120, sub: 'expired-user', email_verified: true });
t('3 an expired token is rejected', badExp.body.ok === false);
const early = await begin();
const badNbf = await finish('google', early, { nbf: Math.floor(Date.now() / 1000) + 300, sub: 'early-user', email_verified: true });
t('3 a not-yet-valid token is rejected', badNbf.body.ok === false);
const azp = await begin();
const badAzp = await finish('google', azp, { azp: 'other-client', sub: 'azp-user', email_verified: true });
t('3 a wrong Google authorized party is rejected', badAzp.body.ok === false);

const wrongProvider = await begin('google');
const crossed = await finish('microsoft', wrongProvider, { sub: 'crossed-user', email_verified: true });
t('4 a state from another provider is rejected', crossed.body.ok === false);
const stale = await begin();
const staleKey = 'oauthst:' + await sha256hex('state:' + stale.body.state);
const staleRow = JSON.parse(await kv.get(staleKey));
staleRow.exp = Date.now() - 1000;
await kv.put(staleKey, JSON.stringify(staleRow));
const beforeStale = exchanges.length;
const staleResult = await finish('google', stale, { sub: 'stale-user', email_verified: true });
t('4 an expired state is rejected before token exchange', staleResult.body.ok === false && exchanges.length === beforeStale);
const foreign = await begin();
const foreignKey = 'oauthst:' + await sha256hex('state:' + foreign.body.state);
const foreignRow = JSON.parse(await kv.get(foreignKey));
foreignRow.origin = 'https://evil.example';
await kv.put(foreignKey, JSON.stringify(foreignRow));
const foreignResult = await finish('google', foreign, { sub: 'foreign-user', email_verified: true });
t('4 a state bound to another origin is rejected', foreignResult.body.ok === false);
const redirected = await begin();
const redirectKey = 'oauthst:' + await sha256hex('state:' + redirected.body.state);
const redirectRow = JSON.parse(await kv.get(redirectKey));
redirectRow.redirect = 'https://evil.example/account/oauth/google/callback';
await kv.put(redirectKey, JSON.stringify(redirectRow));
const beforeRedirect = exchanges.length;
const redirectResult = await finish('google', redirected, { sub: 'redirect-user', email_verified: true });
t('4 a substituted redirect URI is rejected before token exchange', redirectResult.body.ok === false && exchanges.length === beforeRedirect);
const malformed = await finish('google', await begin(), { sub: 'malformed' }, undefined, { state: 'not-a-state' });
t('4 a malformed state is rejected', malformed.body.ok === false);

const reg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'plain@example.com', password: 'correct horse battery' }) }));
const unverified = await begin();
const notMerged = await finish('google', unverified, { email: 'plain@example.com', email_verified: false, sub: 'unverified-sub' });
const me2 = await J(await req('/account/me', { headers: S(notMerged.body.session) }));
const holder = await kv.get('em:' + await sha256hex('email-v1:plain@example.com'));
t('5 an unverified provider email does not take the password account', reg.body.ok === true && notMerged.body.ok === true && me2.body.email !== 'plain@example.com' && me2.body.hasPassword !== true && !!holder);

const pre = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'preacct@example.com', password: 'attacker password here' }) }));
const preStart = await begin();
const preLinked = await finish('google', preStart, { email: 'preacct@example.com', email_verified: true, sub: 'preacct-sub' });
const preMe = await J(await req('/account/me', { headers: S(preLinked.body.session) }));
const prePw = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'preacct@example.com', password: 'attacker password here' }) }));
t('5 SEC-30 Google takes over an unverified password account and drops the attacker password', pre.body.ok === true && preLinked.body.ok === true && preLinked.body.linked === true && preMe.body.ok === true && preMe.body.email === 'preacct@example.com' && preMe.body.hasPassword === false && prePw.body.ok === false);

const listed = await kv.list({ prefix: 'mailauth:' });
let code = '';
for (const key of listed.keys) { const row = JSON.parse(await kv.get(key.name)); if (row && row.kind === 'verify' && row.to === 'plain@example.com') code = row.token; }
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: code }) });
const passwordLogin = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'plain@example.com', password: 'correct horse battery' }) }));
const draft = await J(await req('/doc/draft', { method: 'POST', headers: S(passwordLogin.body.session), body: JSON.stringify({ v: 3, template: 'custom', fields }) }));
const link = await begin();
const linked = await finish('google', link, { email: 'plain@example.com', email_verified: 'true', sub: 'verified-sub' });
const me3 = await J(await req('/account/me', { headers: S(linked.body.session) }));
const stillThere = (me3.body.docs || []).some(d => d.id === draft.body.id);
t('5 a verified provider email links to the verified password account', linked.body.ok === true && linked.body.linked === true && linked.body.created === false && me3.body.email === 'plain@example.com' && me3.body.hasPassword === false && stillThere);
const afterLinkPassword = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'plain@example.com', password: 'correct horse battery' }) }));
const oldPwSession = await req('/account/me', { headers: S(passwordLogin.body.session) });
t('5 SEC-30 a cold Google link invalidates the password and existing sessions', afterLinkPassword.body.ok === false && oldPwSession.status === 401 && me3.body.ok === true);

const acctId = holder;
const beforePro = JSON.parse(await kv.get('acct:' + acctId));
beforePro.pro = { type: 'life', ref: 'KEEP' };
await kv.put('acct:' + acctId, JSON.stringify(beforePro));
const other = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'second@example.com', password: 'correct horse battery' }) }));
let code2 = '';
const listed2 = await kv.list({ prefix: 'mailauth:' });
for (const key of listed2.keys) { const row = JSON.parse(await kv.get(key.name)); if (row && row.kind === 'verify' && row.to === 'second@example.com') code2 = row.token; }
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: code2 }) });
const second = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'second@example.com', password: 'correct horse battery' }) }));
const secondDraft = await J(await req('/doc/draft', { method: 'POST', headers: S(second.body.session), body: JSON.stringify({ v: 3, template: 'custom', fields: { ...fields, title: 'Second', desc: 'Second private wording' } }) }));
const clashStart = await begin('google', S(second.body.session));
const clash = await finish('google', clashStart, { email: 'second@example.com', email_verified: true, sub: 'verified-sub' }, S(second.body.session));
const ownerAfter = JSON.parse(await kv.get('acct:' + acctId));
const secondAfter = await J(await req('/account/me', { headers: S(second.body.session) }));
const ownerStill = await J(await req('/account/me', { headers: S(linked.body.session) }));
const subOwner = await kv.get('oauth:google:verified-sub');
const hidden = await req('/doc/draft?d=' + encodeURIComponent(draft.body.id), { headers: S(second.body.session) });
t('5 a provider already linked to another account is refused', other.body.ok === true && clash.status === 409 && clash.body.ok === false && clash.body.error.includes('Nothing was moved') && subOwner === acctId && ownerAfter.pro && ownerAfter.pro.ref === 'KEEP' && (ownerStill.body.docs || []).some(d => d.id === draft.body.id) && (secondAfter.body.docs || []).some(d => d.id === secondDraft.body.id) && !(secondAfter.body.docs || []).some(d => d.id === draft.body.id));
t('5 the other account cannot read the document', hidden.status === 404);

const authed = await begin('apple', S(second.body.session));
const authedLink = await finish('apple', authed, { email: 'plain@example.com', email_verified: true, sub: 'apple-on-second' }, S(second.body.session));
const secondMe = await J(await req('/account/me', { headers: S(authedLink.body.session) }));
const plainStill = await kv.get('em:' + await sha256hex('email-v1:plain@example.com'));
t('6 an authenticated account can link a new provider without taking another email', authedLink.body.ok === true && authedLink.body.linked === true && secondMe.body.email === 'second@example.com' && (secondMe.body.docs || []).some(d => d.id === secondDraft.body.id) && plainStill === acctId && !(secondMe.body.docs || []).some(d => d.id === draft.body.id));

const legacy = await J(await req('/account/new', { method: 'POST' }));
const legacyDraft = await J(await req('/doc/draft', { method: 'POST', headers: { Authorization: 'Bearer ' + legacy.body.id + '.' + legacy.body.key }, body: JSON.stringify({ v: 3, template: 'custom', fields: { ...fields, title: 'Legacy', desc: 'Legacy private wording' } }) }));
const legacyStart = await begin('microsoft', { Authorization: 'Bearer ' + legacy.body.id + '.' + legacy.body.key });
const legacyLink = await finish('microsoft', legacyStart, { email_verified: false, sub: 'ms-legacy' });
const legacyMe = await J(await req('/account/me', { headers: S(legacyLink.body.session) }));
const legacyKey = await J(await req('/account/me', { headers: { Authorization: 'Bearer ' + legacy.body.id + '.' + legacy.body.key } }));
t('6 linking keeps the bearer-key account and its document', legacyLink.body.ok === true && legacyLink.body.linked === true && (legacyMe.body.docs || []).some(d => d.id === legacyDraft.body.id) && legacyKey.body.ok === true && (legacyKey.body.docs || []).some(d => d.id === legacyDraft.body.id));

const org = mf({ OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base, MICROSOFT_TENANT: 'organizations' });
const orgStart = await J(await mfReq(org, '/account/oauth/microsoft/start'));
const orgBad = await (async () => {
  const token = await jwt(claimsFor('microsoft', orgStart, { tid: '9188040d-6c67-4c5b-b112-36a304b66dad', sub: 'msa-user', email_verified: true }));
  const codeValue = 'org-bad';
  codes.set(codeValue, token);
  return J(await mfReq(org, '/account/oauth/microsoft/callback', { method: 'POST', body: JSON.stringify({ state: orgStart.body.state, code: codeValue }) }));
})();
const orgGoodStart = await J(await mfReq(org, '/account/oauth/microsoft/start'));
const orgGoodToken = await jwt(claimsFor('microsoft', orgGoodStart, { tid: '33333333-3333-3333-3333-333333333333', sub: 'work-user', email_verified: true, email: 'work@example.com' }));
codes.set('org-good', orgGoodToken);
const orgGood = await J(await mfReq(org, '/account/oauth/microsoft/callback', { method: 'POST', body: JSON.stringify({ state: orgGoodStart.body.state, code: 'org-good' }) }));
t('7 Microsoft organizations rejects the personal tenant and accepts a work tenant', orgBad.body.ok === false && orgGood.body.ok === true && orgGood.body.created === true);
await org.dispose();

const exact = mf({ OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base, MICROSOFT_TENANT: '22222222-2222-2222-2222-222222222222' });
const exactStart = await J(await mfReq(exact, '/account/oauth/microsoft/start'));
const exactToken = await jwt(claimsFor('microsoft', exactStart, { tid: '11111111-1111-1111-1111-111111111111', sub: 'wrong-tenant', email_verified: true }));
codes.set('exact-bad', exactToken);
const exactBad = await J(await mfReq(exact, '/account/oauth/microsoft/callback', { method: 'POST', body: JSON.stringify({ state: exactStart.body.state, code: 'exact-bad' }) }));
t('7 a configured Microsoft tenant rejects a different tid', exactBad.body.ok === false);
await exact.dispose();

jwksPlan = 'down';
const down = mf({ OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base });
const downStart = await J(await mfReq(down, '/account/oauth/google/start'));
const downToken = await jwt(claimsFor('google', downStart, { sub: 'down-user', email_verified: true, email: 'down@example.com' }));
codes.set('down-code', downToken);
const downResult = await J(await mfReq(down, '/account/oauth/google/callback', { method: 'POST', body: JSON.stringify({ state: downStart.body.state, code: 'down-code' }) }));
t('8 a JWKS lookup failure is rejected', downResult.body.ok === false && !downResult.text.includes('jwks-internal-detail') && !downResult.text.includes('down@example.com'));
await down.dispose();
jwksPlan = 'empty-once';
const rotate = mf({ OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base });
const rotateStart = await J(await mfReq(rotate, '/account/oauth/google/start'));
const rotateToken = await jwt(claimsFor('google', rotateStart, { sub: 'rotate-user', email_verified: true, email: 'rotate@example.com' }));
codes.set('rotate-code', rotateToken);
const rotateResult = await J(await mfReq(rotate, '/account/oauth/google/callback', { method: 'POST', body: JSON.stringify({ state: rotateStart.body.state, code: 'rotate-code' }) }));
const rotateMe = await J(await mfReq(rotate, '/account/me', { headers: S(rotateResult.body.session) }));
t('8 a signing key found on refetch is accepted', rotateResult.body.ok === true && rotateMe.body.email === 'rotate@example.com');
await rotate.dispose();
jwksPlan = 'ok';

const browser = await begin();
const browserToken = await jwt(claimsFor('google', browser, { sub: 'browser-user', email_verified: true, email: 'browser@example.com' }));
codes.set('browser-code', browserToken);
const page = await J(await app.dispatchFetch('http://w/account/oauth/google/callback?code=browser-code&state=' + encodeURIComponent(browser.body.state), { headers: { 'CF-Connecting-IP': '203.0.113.80' } }));
const sessionMatch = /data-session="(v2s\.[\w-]+\.[\w-]+)"/.exec(page.text);
const browserMe = sessionMatch ? await J(await req('/account/me', { headers: S(sessionMatch[1]) })) : { body: {} };
t('9 a browser callback stores only the session', page.status === 200 && page.text.includes('<script src="/account/oauth/done.js"></script>') && !/<script>[^<]/.test(page.text) && !!sessionMatch && browserMe.body.email === 'browser@example.com' && !page.text.includes('provider-access-token') && !page.text.includes(browserToken) && !page.text.includes('browser@example.com'));

// S2-F1: the one-time hand-off value given at start comes back on the completion page (and only there).
const hnV = 'Zx9Qw3Er5Ty7Ui1Op2As';
const hnBegin = await J(await req('/account/oauth/google/start?n=' + hnV));
const hnTok = await jwt(claimsFor('google', hnBegin, { sub: 'handoff-user', email_verified: true, email: 'handoff@example.com' }));
codes.set('handoff-code', hnTok);
const hnPage = await J(await app.dispatchFetch('http://w/account/oauth/google/callback?code=handoff-code&state=' + encodeURIComponent(hnBegin.body.state), { headers: { 'CF-Connecting-IP': '203.0.113.81' } }));
t('9 the completion page carries the start request\'s hand-off value and nothing else new', hnPage.status === 200 && hnPage.text.includes('data-handoff="' + hnV + '"') && !page.text.includes(hnV) && /data-handoff=""/.test(page.text));

const formStart = await begin('apple');
const formToken = await jwt(claimsFor('apple', formStart, { sub: 'form-user', email_verified: 'true', email: 'form@example.com' }));
codes.set('form-code', formToken);
const form = await J(await app.dispatchFetch('http://w/account/oauth/apple/callback', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '203.0.113.81' }, body: 'code=form-code&state=' + encodeURIComponent(formStart.body.state) + '&user=hidden-apple-user' }));
t('9 an Apple form callback does not echo the provider body', form.status === 200 && /data-session="v2s\./.test(form.text) && !form.text.includes('hidden-apple-user') && !form.text.includes(formToken) && !form.text.includes('provider-access-token'));

const appleKey = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pkcs8 = await crypto.subtle.exportKey('pkcs8', appleKey.privateKey);
const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(pkcs8).toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
const appleApp = mf({
  OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_BASE: base,
  APPLE_CLIENT_ID: 'com.signedchange.test', APPLE_TEAM_ID: 'TEAMID1234', APPLE_KEY_ID: 'KEYID12345', APPLE_PRIVATE_KEY: pem,
});
const appleStart = await J(await mfReq(appleApp, '/account/oauth/apple/start'));
const appleToken = await jwt(claimsFor('apple', appleStart, { sub: 'apple-secret-user', email_verified: true, email: 'apple@example.com' }));
codes.set('apple-secret', appleToken);
const beforeApple = exchanges.length;
const appleResult = await J(await mfReq(appleApp, '/account/oauth/apple/callback', { method: 'POST', body: JSON.stringify({ state: appleStart.body.state, code: 'apple-secret' }) }));
const appleExchange = exchanges[beforeApple];
let appleSecretOk = false;
if (appleExchange && appleExchange.secret.split('.').length === 3) {
  const [h, p, s] = appleExchange.secret.split('.');
  const head = JSON.parse(Buffer.from(h, 'base64url').toString());
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  const sig = Buffer.from(s, 'base64url');
  appleSecretOk = head.alg === 'ES256' && head.kid === 'KEYID12345' && payload.iss === 'TEAMID1234' && payload.sub === 'com.signedchange.test' && payload.aud === 'https://appleid.apple.com' && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, appleKey.publicKey, sig, enc.encode(h + '.' + p));
}
t('10 Apple client authentication is a signed client-secret JWT', appleResult.body.ok === true && appleSecretOk && !appleResult.text.includes(appleExchange.secret) && !appleResult.text.includes(pem.slice(30, 60)));
await appleApp.dispose();

await app.dispose();
await new Promise(resolve => server.close(resolve));
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
