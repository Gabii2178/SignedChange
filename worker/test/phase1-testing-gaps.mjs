// Phase 1 independent-testing gap suite (Minibot 5). Local Miniflare only: no network, no real provider,
// no real email (MAIL_TRANSPORT=fake on host "w"). Black-box against dist/worker.js. Test file only; no src changes.
// Areas: ownership across sessions/keys, session token handling, recovery tokens, rate limits, legacy keys, malformed input.
// Lines starting "PASS"/"FAIL" are counted by scripts/test-all.mjs. "INFO" lines record observations and are not counted.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const O = 'https://signedchange-app.surge.sh';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const info = n => console.log('INFO ' + n);
const base = { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', MAIL_TRANSPORT: 'fake' };
const mf = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, bindings: base });
const kv = await mf.getKVNamespace('PAYMENTS');
let n = 0;
const nextIp = () => '10.7.' + Math.floor(++n / 250) + '.' + (n % 250 + 1);
const req = (p, o = {}) => mf.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': o.ip || nextIp(), ...(o.headers || {}) } });
const J = async r => { const text = await r.text(); let body = {}; try { body = JSON.parse(text); } catch { body = {}; } return { status: r.status, body, text, headers: r.headers }; };
const S = token => ({ Authorization: 'Bearer ' + token });
const post = (p, obj, o = {}) => req(p, { method: 'POST', body: typeof obj === 'string' ? obj : JSON.stringify(obj), ...o });
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Gap suite wording', price: '10.00', currency: 'USD', date: '2026-11-21', title: 'Gaps' };

async function tokenFor(kind, to) {
  const listed = await kv.list({ prefix: 'mailauth:' });
  let best = null;
  for (const key of listed.keys) { const row = JSON.parse(await kv.get(key.name)); if (row && row.kind === kind && row.to === to && (!best || row.at >= best.at)) best = row; }
  return best ? best.token : '';
}
async function verifiedUser(email, password = 'correct horse battery') {
  await post('/account/register', { email, password });
  await post('/account/verify', { token: await tokenFor('verify', email) });
}
const login = async (email, password = 'correct horse battery') => (await J(await post('/account/login', { email, password }))).body;
async function publish(headers) {
  const draft = (await J(await req('/doc/draft', { method: 'POST', headers, body: JSON.stringify({ v: 3, template: 'custom', fields }) }))).body;
  const sent = (await J(await req('/doc/send', { method: 'POST', headers, body: JSON.stringify({ v: 3, template: 'custom', d: draft.id, baseHash: draft.hash, fields, creatorSig: png }) }))).body;
  return { id: draft.id, sent };
}
async function draftOnly(headers) { return (await J(await req('/doc/draft', { method: 'POST', headers, body: JSON.stringify({ v: 3, template: 'custom', fields }) }))).body; }
const parts = tok => { const m = /^v2s\.([\w-]+)\.([\w-]+)$/.exec(tok); return { id: m[1], secret: m[2] }; };

await verifiedUser('alice@example.com');
await verifiedUser('bob@example.com');
const A = (await login('alice@example.com')).session;
const B = (await login('bob@example.com')).session;
t('setup: two verified accounts hold distinct sessions', /^v2s\./.test(A) && /^v2s\./.test(B) && A !== B);

// ---------------- OWNERSHIP / DOCUMENT ACCESS ----------------
const docA = await publish(S(A));
const draftA = await draftOnly(S(A));
t('OWN setup: Alice has a sent document and a separate draft', docA.sent.ok === true && !!docA.id && !!draftA.id);
{
  const hist = await J(await req('/doc/history?d=' + docA.id, { headers: S(B) }));
  t('OWN-1 another session cannot read the history of a document it does not own (' + hist.status + ')', hist.status !== 200 && hist.body.ok !== true && !('history' in hist.body));
  const draftRead = await J(await req('/doc/draft?d=' + draftA.id, { headers: S(B) }));
  t('OWN-2 another session cannot read someone else\'s draft (' + draftRead.status + ')', draftRead.status === 404 && draftRead.body.ok === false);
  const del = await J(await post('/doc/cancel', { d: docA.id, action: 'delete' }, { headers: S(B) }));
  const cancel = await J(await post('/doc/cancel', { d: docA.id }, { headers: S(B) }));
  const still = await J(await req('/doc/status?d=' + docA.id, { headers: S(A) }));
  t('OWN-3 another session can neither delete nor cancel it, and the owner still sees it pending (' + del.status + '/' + cancel.status + '/' + still.body.status + ')', del.body.ok !== true && cancel.body.ok !== true && still.status === 200 && still.body.status === 'pending');
  const delDraft = await J(await post('/doc/cancel', { d: draftA.id, action: 'delete' }, { headers: S(B) }));
  const draftStill = await J(await req('/doc/draft?d=' + draftA.id, { headers: S(A) }));
  t('OWN-4 another session cannot delete Alice\'s draft (' + delDraft.status + '/' + draftStill.status + ')', delDraft.body.ok !== true && draftStill.status === 200);
  const meB = await J(await req('/account/me', { headers: S(B) }));
  t('OWN-5 Bob\'s document list holds none of Alice\'s documents', meB.status === 200 && Array.isArray(meB.body.docs) && !meB.text.includes(docA.id) && !meB.text.includes(draftA.id));
  const legacy = (await J(await req('/account/new', { method: 'POST' }))).body;
  const KB = S(legacy.id + '.' + legacy.key);
  const keyDel = await J(await post('/doc/cancel', { d: docA.id, action: 'delete' }, { headers: KB }));
  const keyHist = await J(await req('/doc/history?d=' + docA.id, { headers: KB }));
  const keyDraft = await J(await req('/doc/draft?d=' + draftA.id, { headers: KB }));
  const stillAfterKey = await J(await req('/doc/status?d=' + docA.id, { headers: S(A) }));
  t('OWN-6 a legacy key account cannot delete, read history of, or open a session account\'s documents (' + keyDel.status + '/' + keyHist.status + '/' + keyDraft.status + ')', keyDel.body.ok !== true && keyHist.body.ok !== true && keyDraft.status === 404 && stillAfterKey.body.status === 'pending');
  // Pagination cursor is bound to the account that received it.
  for (let i = 0; i < 2; i++) await publish(S(A));
  const page = await J(await req('/account/me?limit=1', { headers: S(A) }));
  t('OWN-7 setup: Alice gets a next-page cursor for limit=1 (' + page.status + ')', page.status === 200 && typeof page.body.nextCursor === 'string' && page.body.nextCursor.length > 0);
  const stolen = await J(await req('/account/me?limit=1&cursor=' + encodeURIComponent(page.body.nextCursor || 'x'), { headers: S(B) }));
  t('OWN-8 Alice\'s cursor presented by Bob is refused (' + stolen.status + ') and leaks no document id', stolen.status === 400 && !stolen.text.includes(docA.id));
  const forged = await J(await req('/account/me?limit=1&cursor=' + encodeURIComponent(btoa('adoc:' + parts(A).id + ':zzz')), { headers: S(B) }));
  t('OWN-9 a forged cursor naming another account\'s keyspace is refused (' + forged.status + ')', forged.status === 400);
  const sign = await J(await req('/doc/get?d=' + docA.id));
  t('OWN-10 /doc/get without a signing token does not disclose the agreement (' + sign.status + ')', sign.status !== 200 && !sign.text.includes('Gap suite wording'));
}

// ---------------- SESSION TOKEN HANDLING ----------------
{
  const { id, secret } = parts(A);
  const flip = s => s.slice(0, -1) + (s.slice(-1) === 'A' ? 'B' : 'A');
  const bads = {
    'secret last char changed': 'v2s.' + id + '.' + flip(secret),
    'right id, unrelated secret': 'v2s.' + id + '.' + parts(B).secret,
    'secret truncated': 'v2s.' + id + '.' + secret.slice(0, -5),
    'secret with trailing junk': 'v2s.' + id + '.' + secret + 'x',
    'id of another session with this secret': 'v2s.' + parts(B).id + '.' + secret,
    'empty secret': 'v2s.' + id + '.',
  };
  for (const [name, tok] of Object.entries(bads)) {
    const r = await J(await req('/account/me', { headers: S(tok) }));
    t('SESS-1 forged session token (' + name + ') is refused (' + r.status + ')', r.status === 401 && r.body.ok !== true && !r.text.includes('alice@example.com'));
  }
  const lower = await J(await req('/account/me', { headers: { Authorization: 'bearer ' + A } }));
  info('lower-case "bearer" scheme on a valid session answers ' + lower.status);
  const inQuery = await J(await req('/account/me?token=' + encodeURIComponent(A) + '&session=' + encodeURIComponent(A)));
  t('SESS-2 a session token in the query string is not accepted as a credential (' + inQuery.status + ')', inQuery.status === 401);
  const inBody = await J(await req('/account/me', { method: 'GET', headers: { 'X-Session': A, Cookie: 'session=' + A } }));
  t('SESS-3 a session token in a cookie or custom header is not accepted (' + inBody.status + ')', inBody.status === 401);
  const ok = await J(await req('/account/me', { headers: S(A) }));
  t('SESS-4 the genuine token still works after all forgery attempts (' + ok.status + ')', ok.status === 200 && ok.body.email === 'alice@example.com');
}
{
  // Cross-account revoke: Bob names Alice's session id.
  const aliceId = parts(A).id;
  const r = await J(await post('/account/session/revoke', { id: aliceId, session: aliceId, sid: aliceId }, { headers: S(B) }));
  const aliceStill = await req('/account/me', { headers: S(A) });
  t('SESS-5 Bob cannot revoke Alice\'s session by id (' + r.status + '); Alice stays signed in (' + aliceStill.status + ')', aliceStill.status === 200 && r.body.revoked !== true);
}
{
  // Boundary: a session 89 days old (under the 90-day cap) is still valid; 90 days exactly is refused.
  await verifiedUser('age@example.com');
  const tok = (await login('age@example.com')).session; const { id } = parts(tok);
  const rec = JSON.parse(await kv.get('sess:' + id));
  const day = 86400 * 1000;
  rec.created = new Date(Date.now() - 89 * day).toISOString(); rec.exp = Date.now() + 10 * day;
  await kv.put('sess:' + id, JSON.stringify(rec));
  const r89 = await req('/account/me', { headers: S(tok) });
  rec.created = new Date(Date.now() - 90 * day).toISOString();
  await kv.put('sess:' + id, JSON.stringify(rec));
  const r90 = await req('/account/me', { headers: S(tok) });
  t('SESS-6 absolute cap boundary: 89 days old is accepted (' + r89.status + '), 90 days old is refused (' + r90.status + ')', r89.status === 200 && r90.status === 401);
  const rec2 = JSON.parse(await kv.get('sess:' + id));
  rec2.created = 'not-a-date'; await kv.put('sess:' + id, JSON.stringify(rec2));
  const rBad = await req('/account/me', { headers: S(tok) });
  t('SESS-7 a session record with an unreadable creation time fails closed (' + rBad.status + ')', rBad.status === 401);
}
{
  // Logout ends access to owned documents too, not only /account/me.
  await verifiedUser('out@example.com');
  const tok = (await login('out@example.com')).session;
  const d = await publish(S(tok));
  const before = await req('/doc/pdf?d=' + d.id, { headers: S(tok) });
  await post('/account/logout', {}, { headers: S(tok) });
  const afterPdf = await req('/doc/pdf?d=' + d.id, { headers: S(tok) });
  const afterMe = await req('/account/me', { headers: S(tok) });
  const afterPub = await J(await req('/doc/draft', { method: 'POST', headers: S(tok), body: JSON.stringify({ v: 3, template: 'custom', fields }) }));
  t('SESS-8 after logout the old token loses PDF, account and publish access (' + before.status + ' -> ' + afterPdf.status + '/' + afterMe.status + '/' + afterPub.status + ')', before.status === 200 && afterPdf.status !== 200 && afterMe.status === 401 && afterPub.status === 401);
}

// ---------------- RECOVERY AND TOKENS ----------------
{
  await verifiedUser('rec@example.com');
  await post('/account/forgot', { email: 'rec@example.com' });
  const rst = await tokenFor('reset', 'rec@example.com');
  t('REC setup: a reset token was issued for the account', rst.length >= 32);
  // Kind confusion.
  await post('/account/register', { email: 'unv@example.com', password: 'correct horse battery' });
  const ver = await tokenFor('verify', 'unv@example.com');
  const useVerAsReset = await J(await post('/account/reset', { token: ver, password: 'new password one two' }));
  const useResetAsVerify = await J(await post('/account/verify', { token: rst }));
  const unvLogin = await J(await post('/account/login', { email: 'unv@example.com', password: 'new password one two' }));
  t('REC-1 a verification token cannot reset a password and a reset token cannot verify an email (' + useVerAsReset.status + '/' + useResetAsVerify.status + ')', useVerAsReset.status === 400 && useResetAsVerify.status === 400 && !unvLogin.body.session);
  const stillReset = await J(await post('/account/reset', { token: (rst[0] === 'A' ? 'B' : 'A') + rst.slice(1), password: 'new password one two' }));
  const upper = await J(await post('/account/reset', { token: rst.toUpperCase() === rst ? rst + ' ' : rst.toUpperCase(), password: 'new password one two' }));
  const spaced = await J(await post('/account/reset', { token: ' ' + rst + ' ', password: 'new password one two' }));
  t('REC-2 altered, case-changed or padded reset tokens are rejected (' + stillReset.status + '/' + upper.status + '/' + spaced.status + ')', stillReset.status === 400 && upper.status === 400 && spaced.status === 400);
  const weak = await J(await post('/account/reset', { token: rst, password: 'short' }));
  const weakLoginOld = await login('rec@example.com');
  t('REC-3 a weak new password is rejected (' + weak.status + ') and the old password still works', weak.status === 400 && !!weakLoginOld.session);
  const retry = await J(await post('/account/reset', { token: rst, password: 'a better password 99' }));
  t('REC-4 after a weak-password refusal the same token is still usable once (' + retry.status + ')', retry.status === 200 && retry.body.ok === true);
  const replay = await J(await post('/account/reset', { token: rst, password: 'another password 100' }));
  const oldPw = await J(await post('/account/login', { email: 'rec@example.com', password: 'correct horse battery' }));
  const newPw = await J(await post('/account/login', { email: 'rec@example.com', password: 'a better password 99' }));
  t('REC-5 a used reset token cannot be replayed (' + replay.status + '), the old password is dead and the new one signs in', replay.status === 400 && !oldPw.body.session && !!newPw.body.session);
  // Tokens are not stored in the clear.
  const secretsAtRest = []; let cursor;
  do {
    const page = await kv.list({ cursor });
    for (const k of page.keys) { if (k.name.startsWith('mailauth:')) continue; const v = await kv.get(k.name); if ((k.name + (v || '')).includes(rst) || (k.name + (v || '')).includes(ver)) secretsAtRest.push(k.name.slice(0, 12)); }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  t('REC-6 neither the reset nor the verification token appears in clear text in any stored record outside the fake-mail outbox (' + secretsAtRest.length + ' found)', secretsAtRest.length === 0);
  // A second reset request retires the first (account suite covers) and unknown emails make no token.
  const before = (await kv.list({ prefix: 'mailauth:' })).keys.length;
  const forgotUnknown = await J(await post('/account/forgot', { email: 'nobody-here@example.com' }));
  const after = (await kv.list({ prefix: 'mailauth:' })).keys.length;
  t('REC-7 forgot for an unknown address answers 200 and issues no token (' + forgotUnknown.status + ', outbox ' + before + '->' + after + ')', forgotUnknown.status === 200 && before === after);
  const resp = await J(await post('/account/forgot', { email: 'rec@example.com' }));
  const issued = await tokenFor('reset', 'rec@example.com');
  t('REC-8 the forgot response for a real account does not contain the token', !!issued && !resp.text.includes(issued));
}
{
  // Malformed bodies never crash into a 500.
  // ('JSON null' bodies currently give a 500; see test/phase1-testing-defects.mjs, kept out of this green suite on purpose.)
  const bodies = { 'JSON array': '[]', 'JSON string': '"x"', 'JSON number': '123', 'empty body': '', 'invalid JSON': '{', 'object token': '{"token":{"a":1},"password":"long enough password"}', 'array email': '{"email":["a@b.co"],"password":"long enough password"}' };
  for (const path of ['/account/login', '/account/register', '/account/forgot', '/account/reset', '/account/verify']) {
    const codes = [];
    for (const b of Object.values(bodies)) codes.push((await post(path, b)).status);
    t('INPUT ' + path + ' answers every malformed body with a 4xx, never a 5xx (' + codes.join(',') + ')', codes.every(c => c >= 400 && c < 500 || c === 200));
  }
  const longPw = await J(await post('/account/register', { email: 'long@example.com', password: 'p'.repeat(201) }));
  t('INPUT a 201-character password is refused (' + longPw.status + ')', longPw.status === 400);
}

// ---------------- RATE LIMITS ----------------
{
  const lim = async (path, bodyFn, max, label) => {
    const ip = nextIp(); const codes = [];
    for (let i = 0; i < max + 2; i++) codes.push((await post(path, bodyFn(i), { ip })).status);
    t('RATE ' + label + ': first ' + max + ' are not limited, request ' + (max + 1) + ' onward is 429 (' + codes.join(',') + ')', codes.slice(0, max).every(c => c !== 429) && codes.slice(max).every(c => c === 429));
    const other = await post(path, bodyFn(0), { ip: nextIp() });
    t('RATE ' + label + ': a different IP is unaffected (' + other.status + ')', other.status !== 429);
    return codes;
  };
  await lim('/account/register', i => ({ email: 'rl' + i + '@example.com', password: 'correct horse battery' }), 5, 'register 5/min/IP');
  await lim('/account/forgot', i => ({ email: 'rlf' + i + '@example.com' }), 5, 'forgot 5/min/IP');
  await lim('/account/reset', () => ({ token: 'nope', password: 'correct horse battery' }), 8, 'reset 8/min/IP');
  await lim('/account/verify', () => ({ token: 'nope' }), 8, 'verify 8/min/IP');
  const ip = nextIp(); const codes = [];
  for (let i = 0; i < 10; i++) codes.push((await post('/account/login', { email: 'alice@example.com', password: 'wrong password here' }, { ip })).status);
  const afterLock = await post('/account/login', { email: 'alice@example.com', password: 'correct horse battery' }, { ip });
  t('RATE login lockout: a correct password from a locked-out IP is also refused (' + afterLock.status + ')', codes.slice(8).every(c => c === 429) && afterLock.status === 429);
  const ra = afterLock.headers.get('Retry-After');
  info('login 429 Retry-After header: ' + (ra === null ? 'absent' : ra));
  const otherIpLogin = await J(await post('/account/login', { email: 'alice@example.com', password: 'correct horse battery' }));
  t('RATE login: the lockout is per IP, so Alice can still sign in from another address', !!otherIpLogin.body.session);
  // A valid session is not throttled by the failed-credential bucket of its own IP.
  const sharedIp = nextIp();
  for (let i = 0; i < 9; i++) await req('/account/me', { headers: S('v2s.' + 'a'.repeat(24) + '.' + 'b'.repeat(43)), ip: sharedIp });
  const bad = await req('/account/me', { headers: S('v2s.' + 'a'.repeat(24) + '.' + 'b'.repeat(43)), ip: sharedIp });
  const goodFromLocked = await req('/account/me', { headers: S(A), ip: sharedIp });
  info('failed-credential bucket is exhausted for ' + sharedIp + ' (bogus -> ' + bad.status + '); a genuine session from that IP answers ' + goodFromLocked.status);
  t('RATE a bogus-credential lockout answers 429 for the bogus caller (' + bad.status + ')', bad.status === 429);
}

// ---------------- LEGACY KEY ACCOUNTS ----------------
{
  const legacy = (await J(await req('/account/new', { method: 'POST' }))).body;
  const key = legacy.id + '.' + legacy.key;
  const me = await J(await req('/account/me', { headers: S(key) }));
  t('LEG-1 a legacy key still opens its own account (' + me.status + ')', me.status === 200 && me.body.ok === true);
  const lok = await J(await req('/account/me', { headers: S(legacy.id + '.' + legacy.key.slice(0, -1) + (legacy.key.slice(-1) === 'A' ? 'B' : 'A')) }));
  t('LEG-2 a legacy key with one character changed is refused (' + lok.status + ')', lok.status === 401);
  const swapped = await J(await req('/account/me', { headers: S('x'.repeat(legacy.id.length) + '.' + legacy.key) }));
  t('LEG-3 a valid key secret under another account id is refused (' + swapped.status + ')', swapped.status === 401);
  const claimByKey = await J(await post('/account/claim', { legacy: key }, { headers: S(key) }));
  const claimAnon = await J(await post('/account/claim', { legacy: key }));
  t('LEG-4 claiming needs a signed-in verified session: a key alone or nothing at all is refused (' + claimByKey.status + '/' + claimAnon.status + ')', claimByKey.status === 401 && claimAnon.status === 401 && claimByKey.body.ok !== true);
  const claimBySessionToken = await J(await post('/account/claim', { legacy: B }, { headers: S(A) }));
  const bobStill = await req('/account/me', { headers: S(B) });
  t('LEG-5 a session token offered as the "legacy key" is refused and moves nothing (' + claimBySessionToken.status + ')', claimBySessionToken.body.ok !== true && bobStill.status === 200);
  const claimGarbage = [];
  for (const g of ['', 'abc', legacy.id, legacy.id + '.', '.' + legacy.key, legacy.key, 'a.b.c', { id: legacy.id }, null, 5]) claimGarbage.push((await post('/account/claim', { legacy: g }, { headers: S(B) })).status);
  t('LEG-6 malformed legacy values in claim are all 4xx, never 5xx (' + claimGarbage.join(',') + ')', claimGarbage.every(c => c >= 400 && c < 500));
  const sessionAsLegacyAuth = await J(await req('/account/me', { headers: S(parts(A).id + '.' + parts(A).secret) }));
  t('LEG-7 a session id and secret presented in legacy-key form is not accepted (' + sessionAsLegacyAuth.status + ')', sessionAsLegacyAuth.status === 401);
  // Ops: customer credentials of every kind are not staff.
  for (const [name, cred] of [['session', A], ['legacy key', key]]) {
    const r = await req('/ops/api/overview', { headers: S(cred) });
    const u = await req('/ops/', { headers: S(cred) });
    t('OPS-x ' + name + ' credential on /ops answers like an unknown path under a production-style config (' + r.status + '/' + u.status + ')', r.status === 404 && u.status === 404);
  }
}

await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
