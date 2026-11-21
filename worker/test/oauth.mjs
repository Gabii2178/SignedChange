// OAuth callback checks with a local signing key. No provider is contacted.
import { Miniflare } from 'miniflare';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
const enc = new TextEncoder();
const b64 = bytes => Buffer.from(bytes).toString('base64url');
async function jwt(claims) {
  const head = b64(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const body = b64(enc.encode(JSON.stringify(claims)));
  const data = head + '.' + body;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(data));
  return data + '.' + b64(new Uint8Array(sig));
}
function mf(extra = {}) {
  return new Miniflare({
    scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'],
    durableObjects: { GIFT_LOCK: 'GiftLock' },
    bindings: { SITE_ORIGIN: 'https://signedchange-app.surge.sh', RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', MAIL_TRANSPORT: 'fake', ...extra },
  });
}
const J = async r => { try { return await r.json(); } catch { return {}; } };
const live = mf();
const pending = await J(await live.dispatchFetch('http://w/account/oauth/providers'));
t('1 providers are configuration pending without credentials', pending.ok === true && pending.providers.google === 'configuration-pending' && pending.providers.apple === 'configuration-pending' && pending.providers.microsoft === 'configuration-pending' && !JSON.stringify(pending).includes('secret'));
const blocked = await J(await live.dispatchFetch('http://w/account/oauth/google/start'));
t('1 start does not redirect when configuration is pending', blocked.error === 'configuration-pending' && blocked.provider === 'google');
await live.dispose();

const app = mf({ OAUTH_FIXTURE: 'test-only', OAUTH_FIXTURE_JWK: JSON.stringify(jwk) });
const req = (p, o = {}) => app.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { 'Content-Type': 'application/json', ...(o.headers || {}) } });
async function begin(provider = 'google') {
  const started = await J(await req('/account/oauth/' + provider + '/start'));
  return started;
}
async function finish(provider, started, claims, headers) {
  const token = await jwt({ iss: 'https://fixture.signedchange.test/' + provider, aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, nonce: started.nonce, sub: 'sub-1', email_verified: false, ...claims });
  return J(await req('/account/oauth/' + provider + '/callback', { method: 'POST', headers, body: JSON.stringify({ state: started.state, id_token: token }) }));
}
const started = await begin();
const signedIn = await finish('google', started, { email: 'oauth@example.com', email_verified: true, sub: 'google-user' });
const me = await J(await req('/account/me', { headers: { Authorization: 'Bearer ' + signedIn.session } }));
t('2 a valid fixture token opens a session', signedIn.ok === true && signedIn.created === true && me.ok === true && me.email === 'oauth@example.com' && me.emailVerified === true);
const replay = await finish('google', started, { email: 'oauth@example.com', email_verified: true, sub: 'google-user' });
t('2 a state cannot be reused (' + (replay.ok === false) + ')', replay.ok === false);

const bad = await begin();
const forged = await jwt({ iss: 'https://fixture.signedchange.test/google', aud: 'test-client', exp: Math.floor(Date.now() / 1000) + 600, nonce: bad.nonce, sub: 'x', email_verified: true });
const sigAt = forged.lastIndexOf('.') + 5;
const flipped = forged.slice(0, sigAt) + (forged[sigAt] === 'a' ? 'b' : 'a') + forged.slice(sigAt + 1);
const badSig = await J(await req('/account/oauth/google/callback', { method: 'POST', body: JSON.stringify({ state: bad.state, id_token: flipped }) }));
t('3 a bad signature is rejected', badSig.ok === false);

const aud = await begin('apple');
const badAud = await finish('apple', aud, { aud: 'other-client', sub: 'apple-user', email_verified: true });
t('3 a wrong audience is rejected', badAud.ok === false);
const iss = await begin('microsoft');
const badIss = await finish('microsoft', iss, { iss: 'https://example.invalid/microsoft', sub: 'ms-user', email_verified: true });
t('3 a wrong issuer is rejected', badIss.ok === false);
const nonce = await begin();
const badNonce = await finish('google', nonce, { nonce: 'wrong-nonce', sub: 'nonce-user', email_verified: true });
t('3 a wrong nonce is rejected', badNonce.ok === false);

const reg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'plain@example.com', password: 'correct horse battery' }) }));
const unverified = await begin();
const notMerged = await finish('google', unverified, { email: 'plain@example.com', email_verified: false, sub: 'unverified-sub' });
const me2 = await J(await req('/account/me', { headers: { Authorization: 'Bearer ' + notMerged.session } }));
t('4 an unverified provider email does not take the password account', reg.ok === true && notMerged.ok === true && me2.email !== 'plain@example.com' && me2.hasPassword !== true);
const kv = await app.getKVNamespace('PAYMENTS');
const holder = await kv.get('em:' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('email-v1:plain@example.com')))].map(b => b.toString(16).padStart(2, '0')).join(''));
t('4 the unverified password account still owns that email', !!holder);

const listed = await kv.list({ prefix: 'mailauth:' });
let code = '';
for (const key of listed.keys) { const row = JSON.parse(await kv.get(key.name)); if (row && row.kind === 'verify' && row.to === 'plain@example.com') code = row.token; }
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: code }) });
const link = await begin();
const linked = await finish('google', link, { email: 'plain@example.com', email_verified: true, sub: 'verified-sub' });
const me3 = await J(await req('/account/me', { headers: { Authorization: 'Bearer ' + linked.session } }));
t('5 a verified provider email links to the verified password account', linked.ok === true && linked.linked === true && me3.email === 'plain@example.com' && me3.hasPassword === true);
const other = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'second@example.com', password: 'correct horse battery' }) }));
let code2 = '';
const listed2 = await kv.list({ prefix: 'mailauth:' });
for (const key of listed2.keys) { const row = JSON.parse(await kv.get(key.name)); if (row && row.kind === 'verify' && row.to === 'second@example.com') code2 = row.token; }
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: code2 }) });
const second = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'second@example.com', password: 'correct horse battery' }) }));
const clashStart = await begin();
const clash = await finish('google', clashStart, { email: 'second@example.com', email_verified: true, sub: 'verified-sub' }, { Authorization: 'Bearer ' + second.session });
t('5 a provider already linked to another account is refused (' + (clash.ok === false) + ')', other.ok === true && clash.ok === false && clash.error && clash.error.includes('Nothing was moved'));
await app.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
