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
let reqN = 0;
const req = (p, o = {}) => mf.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': o.ip || ('203.0.113.' + (20 + Math.floor(reqN++ / 20))), ...(o.headers || {}) } });
const S = token => ({ Authorization: 'Bearer ' + token });
const fields = { biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Claimed valve wording', price: '10.00', currency: 'USD', date: '2026-11-21', title: 'Claim' };
const kv = await mf.getKVNamespace('PAYMENTS');
async function mailFor(kind, to) {
  const listed = await kv.list({ prefix: 'mailauth:' });
  let best = null;
  for (const key of listed.keys) {
    const row = JSON.parse(await kv.get(key.name));
    if (row && row.kind === kind && (!to || row.to === to) && (!best || row.at >= best.at)) best = row;
  }
  return best;
}
async function tokenFor(kind, to) {
  const row = await mailFor(kind, to);
  return row ? row.token : '';
}
async function sha256hex(s) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
}

const reg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'correct horse battery' }) }));
const token = await tokenFor('verify');
const verifyMail = await mailFor('verify', 'owner@example.com');
t('1 register does not return a token and does not claim delivery', reg.ok === true && reg.emailed === false && !JSON.stringify(reg).includes(token) && token.length > 20);
t('1 the confirmation link opens the existing account page', !!verifyMail && verifyMail.text.includes(O + '/app.html#verify=' + encodeURIComponent(token)) && verifyMail.text.includes('works once'));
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
const resetMail = await mailFor('reset', 'owner@example.com');
const forgotMissing = await J(await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'nobody@example.com' }) }));
t('8 forgot does not echo the address or claim delivery', forgot.ok === true && forgot.emailed === false && !JSON.stringify(forgot).includes('owner@example.com') && resetToken.length > 20 && resetMail && resetMail.text.includes(O + '/app.html#reset=' + encodeURIComponent(resetToken)));
t('8 an unknown address gets the same response and no token', forgotMissing.ok === true && forgotMissing.delivery === forgot.delivery && forgotMissing.emailed === forgot.emailed && forgotMissing.message === forgot.message && !JSON.stringify(forgotMissing).includes('nobody@example.com') && !(await mailFor('reset', 'nobody@example.com')));
const reset = await J(await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: resetToken, password: 'a brand new password' }) }));
const oldSession = await req('/account/me', { headers: S(logged.session) });
const fresh = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'a brand new password' }) }));
t('8 reset revokes the old session and allows the new password', reset.ok === true && oldSession.status === 401 && fresh.ok === true);
const list = await J(await req('/account/sessions', { headers: S(fresh.session) }));
const current = list.sessions.find(s => s.current);
const sessKey = 'sess:' + current.id;
const stored = JSON.parse(await kv.get(sessKey));
stored.exp = Date.now() + 60 * 1000;
await kv.put(sessKey, JSON.stringify(stored));
const renewed = await req('/account/me', { headers: S(fresh.session) });
const extended = JSON.parse(await kv.get(sessKey));
t('9 a session near expiry is renewed', renewed.status === 200 && extended.exp > Date.now() + 8 * 86400 * 1000);
const extra = list.sessions.find(s => !s.current) || list.sessions[0];
const revoked = await req('/account/session/revoke', { method: 'POST', headers: S(fresh.session), body: JSON.stringify({ id: extra.id }) });
const afterRevoke = await req('/account/me', { headers: S(fresh.session) });
t('9 revoking the current session signs it out (' + revoked.status + ')', revoked.status === 200 && afterRevoke.status === 401);
const againLogin = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'a brand new password' }) }));
const bye = await req('/account/logout', { method: 'POST', headers: S(againLogin.session) });
const afterBye = await req('/account/me', { headers: S(againLogin.session) });
t('10 logout revokes that session', againLogin.ok === true && bye.status === 200 && afterBye.status === 401);

const expReg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'expire@example.com', password: 'correct horse battery' }) }));
const expToken = await tokenFor('verify', 'expire@example.com');
const expHash = await sha256hex('ver:' + expToken);
const expRow = JSON.parse(await kv.get('ver:' + expHash));
expRow.exp = Date.now() - 1000;
await kv.put('ver:' + expHash, JSON.stringify(expRow));
const expiredVerify = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: expToken }) });
const expiredText = await expiredVerify.text();
t('11 an expired confirmation link is rejected (' + expiredVerify.status + ')', expReg.ok === true && expiredVerify.status === 400 && !expiredText.includes(expToken));
const replayVerify = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: expToken }) });
t('11 a rejected confirmation link cannot be reused', replayVerify.status === 400);

await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com' }) });
const staleReset = await tokenFor('reset', 'owner@example.com');
const resetHash = await sha256hex('rst:' + staleReset);
const resetRow = JSON.parse(await kv.get('rst:' + resetHash));
resetRow.exp = Date.now() - 1000;
await kv.put('rst:' + resetHash, JSON.stringify(resetRow));
const expiredReset = await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: staleReset, password: 'yet another password' }) });
t('12 an expired reset link is rejected (' + expiredReset.status + ')', expiredReset.status === 400);
await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com' }) });
const liveReset = await tokenFor('reset', 'owner@example.com');
const resetOk = await J(await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: liveReset, password: 'yet another password' }) }));
const resetReplay = await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: liveReset, password: 'a third password xx' }) });
const oldPassword = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'a brand new password' }) }));
const newPassword = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'yet another password' }) }));
t('12 a reset link works once and the previous password stops', resetOk.ok === true && resetReplay.status === 400 && oldPassword.ok === false && newPassword.ok === true);

const off = await mf.dispatchFetch('https://signedchange.com/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: O }, body: JSON.stringify({ email: 'offhost@example.com', password: 'correct horse battery' }) });
const offBody = await off.json();
t('13 fake mail does not run for a non-test host', offBody.ok === true && offBody.emailed === false && offBody.delivery === 'not-configured' && !(await mailFor('verify', 'offhost@example.com')) && !JSON.stringify(offBody).includes('offhost@example.com'));

const preview = new Miniflare({
  scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'],
  durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', MAIL_TRANSPORT: 'fake', ENVIRONMENT: 'preview' },
});
const previewRes = await preview.dispatchFetch('http://w/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'preview@example.com', password: 'correct horse battery' }) });
const previewBody = await previewRes.json();
const previewKv = await preview.getKVNamespace('PAYMENTS');
const previewMail = await previewKv.list({ prefix: 'mailauth:' });
t('13 fake mail cannot activate in preview', previewBody.emailed === false && previewBody.delivery === 'not-configured' && previewMail.keys.length === 0 && !JSON.stringify(previewBody).includes('preview@example.com'));
await preview.dispose();
await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
