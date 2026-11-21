// Email accounts, sessions, and claiming a bearer-key account. Local Miniflare only.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const O = 'https://signedchange-app.surge.sh';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const mf = new Miniflare({
  scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'],
  durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', MAIL_TRANSPORT: 'fake' },
});
const J = async r => { try { return await r.json(); } catch { return {}; } };
const req = (p, o = {}) => mf.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', ...(o.headers || {}) } });
const S = token => ({ Authorization: 'Bearer ' + token });
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Claimed valve wording', price: '10.00', currency: 'USD', date: '2026-11-21', title: 'Claim' };
const kv = await mf.getKVNamespace('PAYMENTS');
async function tokenFor(kind) {
  const listed = await kv.list({ prefix: 'mailauth:' });
  let best = null;
  for (const key of listed.keys) {
    const row = JSON.parse(await kv.get(key.name));
    if (row && row.kind === kind && (!best || row.at >= best.at)) best = row;
  }
  return best ? best.token : '';
}

const reg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'correct horse battery' }) }));
const token = await tokenFor('verify');
t('1 register does not return a token and does not claim delivery', reg.ok === true && reg.emailed === false && !JSON.stringify(reg).includes(token) && token.length > 20);
const again = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'another password here' }) }));
t('1 a repeat registration looks the same', again.ok === true && again.emailed === false && again.delivery === reg.delivery);
const early = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'correct horse battery' }) }));
t('2 login before confirmation does not open a session', early.ok === false && early.error === 'email-unverified' && !early.session);
const badVerify = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: 'not-a-code' }) });
t('2 a bad confirmation code is rejected (' + badVerify.status + ')', badVerify.status === 400);
const verified = await J(await req('/account/verify', { method: 'POST', body: JSON.stringify({ token }) }));
const replay = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token }) });
t('2 confirmation works once (' + replay.status + ')', verified.ok === true && replay.status === 400);
const wrong = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'wrong password xx' }) }));
const missing = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong password xx' }) }));
t('3 wrong and unknown logins share one error', wrong.error === 'Email or password was not accepted.' && missing.error === wrong.error && !JSON.stringify(wrong).includes('owner@example.com'));
const logged = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'correct horse battery' }) }));
const me = await J(await req('/account/me', { headers: S(logged.session) }));
t('3 a session opens the account', logged.ok === true && logged.session && me.ok === true && me.email === 'owner@example.com' && me.emailVerified === true && me.hasPassword === true && !JSON.stringify(me).includes('ph'));
const sessions = await J(await req('/account/sessions', { headers: S(logged.session) }));
t('4 the session list names this device and no secret', sessions.ok === true && sessions.sessions.length === 1 && sessions.sessions[0].current === true && !JSON.stringify(sessions).includes(logged.session));
const old = await J(await req('/account/new', { method: 'POST' }));
const draft = await J(await req('/doc/draft', { method: 'POST', headers: { Authorization: `Bearer ${old.id}.${old.key}` }, body: JSON.stringify({ v: 3, template: 'custom', fields }) }));
const sent = await J(await req('/doc/send', { method: 'POST', headers: { Authorization: `Bearer ${old.id}.${old.key}` }, body: JSON.stringify({ v: 3, template: 'custom', d: draft.id, baseHash: draft.hash, fields, creatorSig: png }) }));
const link = new URL(String(sent.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const opened = await J(await req('/doc/get?d=' + link.searchParams.get('d') + '&t=' + link.searchParams.get('t')));
t('5 an invited signer still needs no account', sent.ok === true && opened.ok === true && opened.fields.desc === fields.desc);
const badClaim = await req('/account/claim', { method: 'POST', headers: S(logged.session), body: JSON.stringify({ legacy: old.id + '.not-the-key-not-the-key-not-the-key' }) });
const still = await J(await req('/doc/get?d=' + link.searchParams.get('d') + '&t=' + link.searchParams.get('t')));
t('5 a wrong key changes nothing (' + badClaim.status + ')', badClaim.status === 401 && still.fields && still.fields.desc === fields.desc);
const claimed = await J(await req('/account/claim', { method: 'POST', headers: S(logged.session), body: JSON.stringify({ legacy: `${old.id}.${old.key}` }) }));
const after = await J(await req('/account/me', { headers: S(logged.session) }));
const oldKey = await req('/account/me', { headers: { Authorization: `Bearer ${old.id}.${old.key}` } });
const owned = (after.docs || []).some(d => d.id === draft.id);
t('6 claim keeps the old account id and the document', claimed.ok === true && claimed.id === old.id && after.docs && owned && oldKey.status === 401);
const second = await req('/account/claim', { method: 'POST', headers: S(logged.session), body: JSON.stringify({ legacy: `${old.id}.${old.key}` }) });
const stillOwned = await J(await req('/doc/get?d=' + link.searchParams.get('d') + '&t=' + link.searchParams.get('t')));
t('6 a second claim does not move or break the agreement (' + second.status + ')', (second.status === 401 || second.status === 200) && stillOwned.fields && stillOwned.fields.desc === fields.desc && stillOwned.hash === opened.hash);
const other = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'other@example.com', password: 'correct horse battery' }) }));
const otherToken = await tokenFor('verify');
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: otherToken }) });
const otherLogin = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'other@example.com', password: 'correct horse battery' }) }));
const conflict = await req('/account/claim', { method: 'POST', headers: S(otherLogin.session), body: JSON.stringify({ legacy: `${old.id}.${old.key}` }) });
t('7 a different verified email cannot take the claimed account (' + conflict.status + ')', conflict.status === 401 && other.ok === true);
const forgot = await J(await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com' }) }));
const resetToken = await tokenFor('reset');
t('8 forgot does not echo the address or claim delivery', forgot.ok === true && forgot.emailed === false && !JSON.stringify(forgot).includes('owner@example.com') && resetToken.length > 20);
const reset = await J(await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: resetToken, password: 'a brand new password' }) }));
const oldSession = await req('/account/me', { headers: S(logged.session) });
const fresh = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'a brand new password' }) }));
t('8 reset revokes the old session and allows the new password', reset.ok === true && oldSession.status === 401 && fresh.ok === true);
const list = await J(await req('/account/sessions', { headers: S(fresh.session) }));
const extra = list.sessions.find(s => !s.current) || list.sessions[0];
const revoked = await req('/account/session/revoke', { method: 'POST', headers: S(fresh.session), body: JSON.stringify({ id: extra.id }) });
const afterRevoke = await req('/account/me', { headers: S(fresh.session) });
t('9 revoking the current session signs it out (' + revoked.status + ')', revoked.status === 200 && afterRevoke.status === 401);
await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
