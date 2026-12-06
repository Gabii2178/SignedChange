// Phase 1 independent-testing: reproductions of DEFECTS found against f4f1231 (Minibot 5).
// These assertions describe the expected behaviour; they failed on f4f1231. Registered in scripts/test-all.mjs
// (worker group) at Phase 1 integration, once DEF-1/DEF-2 were fixed. Run directly: cd worker && node test/phase1-testing-defects.mjs
// Local Miniflare only (MAIL_TRANSPORT=fake). Exit 1 while any defect is present.
import { Miniflare } from 'miniflare';
const O = 'https://signedchange-app.surge.sh';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const mf = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', MAIL_TRANSPORT: 'fake' } });
const kv = await mf.getKVNamespace('PAYMENTS');
let n = 0;
const nextIp = () => '10.8.' + Math.floor(++n / 250) + '.' + (n % 250 + 1);
const req = (p, o = {}) => mf.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': o.ip || nextIp(), ...(o.headers || {}) } });
const post = (p, body, o = {}) => req(p, { method: 'POST', body, ...o });
const S = token => ({ Authorization: 'Bearer ' + token });

// DEF-1: a JSON body that parses to null (or another non-object) makes the account handlers throw; the SEC-08 catch-all turns it into a 500.
for (const path of ['/account/login', '/account/register', '/account/forgot', '/account/reset', '/account/verify']) {
  const r = await post(path, 'null');
  t('DEF-1 POST ' + path + ' with body "null" is a 4xx, not a 5xx (got ' + r.status + ')', r.status >= 400 && r.status < 500);
}
{
  await post('/account/register', JSON.stringify({ email: 'd1@example.com', password: 'correct horse battery' }));
  const listed = await kv.list({ prefix: 'mailauth:' });
  let token = ''; for (const k of listed.keys) { const row = JSON.parse(await kv.get(k.name)); if (row.kind === 'verify' && row.to === 'd1@example.com') token = row.token; }
  await post('/account/verify', JSON.stringify({ token }));
  const sess = JSON.parse(await (await post('/account/login', JSON.stringify({ email: 'd1@example.com', password: 'correct horse battery' }))).text()).session;
  const r = await post('/account/claim', 'null', { headers: S(sess) });
  t('DEF-1 POST /account/claim (signed in) with body "null" is a 4xx, not a 5xx (got ' + r.status + ')', r.status >= 400 && r.status < 500);

  // DEF-2 (design observation): the per-IP failed-credential bucket is checked BEFORE the caller is resolved, so once someone behind
  // the same IP (office/mobile NAT) has burned it with bogus bearer tokens, a genuine signed-in user on that IP is refused too.
  const shared = nextIp(); const bogus = S('v2s.' + 'a'.repeat(24) + '.' + 'b'.repeat(43));
  for (let i = 0; i < 9; i++) await req('/account/me', { headers: bogus, ip: shared });
  const good = await req('/account/me', { headers: S(sess), ip: shared });
  t('DEF-2 a genuine session from an IP whose failed-credential bucket is exhausted still works (got ' + good.status + ')', good.status === 200);
}
await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
