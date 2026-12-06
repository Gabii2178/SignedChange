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
const earlyWrong = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'wrong password xx' }) }));
t('2 login before confirmation does not open a session and matches a wrong password', early.ok === false && early.error === 'Email or password was not accepted.' && !early.session && JSON.stringify(early) === JSON.stringify(earlyWrong));
const resentToken = await tokenFor('verify', 'owner@example.com');
const staleVerify = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token }) });
t('2 unverified login resends confirmation and retires the previous link', resentToken.length > 20 && resentToken !== token && staleVerify.status === 400);
const badVerify = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: 'not-a-code' }) });
t('2 a bad confirmation code is rejected (' + badVerify.status + ')', badVerify.status === 400);
const verified = await J(await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: resentToken }) }));
const replay = await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: resentToken }) });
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

async function pbkdf2(password, saltB64) {
  const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

const shortPw = await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'shortpw@example.com', password: 'short' }) });
const shortBody = await shortPw.json();
t('14 a password shorter than 10 characters is rejected', shortPw.status === 400 && shortBody.ok === false && !(await kv.get('em:' + await sha256hex('email-v1:shortpw@example.com'))));

const caseReg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'Case.Mix@Example.COM', password: 'correct horse battery' }) }));
const caseToken = await tokenFor('verify', 'case.mix@example.com');
t('14 confirmation tokens are 32-byte secrets', caseReg.ok === true && caseToken.length >= 43);
const caseVerify = await J(await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: caseToken }) }));
const caseLogin = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'CASE.MIX@EXAMPLE.COM', password: 'correct horse battery' }) }));
const caseMe = await J(await req('/account/me', { headers: S(caseLogin.session) }));
const caseId = await kv.get('em:' + await sha256hex('email-v1:case.mix@example.com'));
const caseAcct = JSON.parse(await kv.get('acct:' + caseId));
const caseSalt = Uint8Array.from(atob(caseAcct.salt), c => c.charCodeAt(0));
const caseHash = Uint8Array.from(atob(caseAcct.ph), c => c.charCodeAt(0));
t('14 registration stores a lower-case email and login is case-insensitive', caseVerify.ok === true && caseLogin.ok === true && caseMe.email === 'case.mix@example.com' && caseMe.emailVerified === true);
t('14 stored password is PBKDF2-SHA-256, 100000 iterations, 16-byte salt, 32-byte hash', caseSalt.length === 16 && caseHash.length === 32 && caseAcct.alg === 'pbkdf2-sha256' && caseAcct.iter === 100000 && await pbkdf2('correct horse battery', caseAcct.salt) === caseAcct.ph && await pbkdf2('wrong password xx', caseAcct.salt) !== caseAcct.ph);

const firstForgot = await J(await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'CASE.MIX@EXAMPLE.COM' }) }));
const firstReset = await tokenFor('reset', 'case.mix@example.com');
const secondForgot = await J(await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'case.mix@example.com' }) }));
const secondReset = await tokenFor('reset', 'case.mix@example.com');
const staleResetUse = await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: firstReset, password: 'replaced password' }) });
const liveResetUse = await J(await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: secondReset, password: 'replaced password' }) }));
const afterResetLogin = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'case.mix@example.com', password: 'replaced password' }) }));
t('14 a new reset link retires the previous one', firstForgot.ok === true && secondForgot.ok === true && firstReset !== secondReset && staleResetUse.status === 400 && liveResetUse.ok === true && afterResetLogin.ok === true);

const sessA = afterResetLogin;
const sessB = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'case.mix@example.com', password: 'replaced password' }) }));
const listed = await J(await req('/account/sessions', { headers: S(sessB.session) }));
const otherSess = (listed.sessions || []).find(s => !s.current);
const revokeOther = await req('/account/session/revoke', { method: 'POST', headers: S(sessB.session), body: JSON.stringify({ id: otherSess && otherSess.id }) });
const aAfter = await req('/account/me', { headers: S(sessA.session) });
const bAfter = await req('/account/me', { headers: S(sessB.session) });
t('14 revoking another session leaves this one signed in', listed.sessions.length === 2 && revokeOther.status === 200 && aAfter.status === 401 && bAfter.status === 200);

const limIp = '198.51.100.77';
let limited;
for (let i = 0; i < 9; i++) limited = await req('/account/login', { ip: limIp, method: 'POST', body: JSON.stringify({ email: 'nobody-rate@example.com', password: 'wrong password xx' }) });
t('15 login is rate limited after eight attempts from one address', limited.status === 429);

const noResend = await req('/account/resend', { method: 'POST', headers: S(sessB.session), body: JSON.stringify({ email: 'case.mix@example.com' }) });
t('15 there is no dedicated resend route; resend is the unverified login path', noResend.status === 404);

// SEC-12: a record without alg/iter still verifies at 100,000 and is upgraded on login.
const legReg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'legacy.hash@example.com', password: 'correct horse battery' }) }));
const legToken = await tokenFor('verify', 'legacy.hash@example.com');
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: legToken }) });
const legId = await kv.get('em:' + await sha256hex('email-v1:legacy.hash@example.com'));
const beforeUpgrade = JSON.parse(await kv.get('acct:' + legId));
const savedPh = beforeUpgrade.ph, savedSalt = beforeUpgrade.salt;
delete beforeUpgrade.alg;
delete beforeUpgrade.iter;
await kv.put('acct:' + legId, JSON.stringify(beforeUpgrade));
const legLogin = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'legacy.hash@example.com', password: 'correct horse battery' }) }));
const afterUpgrade = JSON.parse(await kv.get('acct:' + legId));
t('16 a legacy hash without alg/iter still verifies and is upgraded on login', legReg.ok === true && legLogin.ok === true && afterUpgrade.alg === 'pbkdf2-sha256' && afterUpgrade.iter === 100000 && afterUpgrade.salt !== savedSalt && await pbkdf2('correct horse battery', afterUpgrade.salt) === afterUpgrade.ph && savedPh !== afterUpgrade.ph);

const capEmail = 'mailcap@example.com';
const capReg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: capEmail, password: 'correct horse battery' }) }));
let capMails = 1; // registration
for (let i = 0; i < 4; i++) {
  const r = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: capEmail, password: 'correct horse battery' }) }));
  if (r.ok !== false || r.error !== 'Email or password was not accepted.') throw new Error('cap login shape changed');
  capMails++; // we will recount from KV below
}
async function countMail(kind, to) {
  const listed = await kv.list({ prefix: 'mailauth:' });
  let n = 0;
  for (const key of listed.keys) {
    const row = JSON.parse(await kv.get(key.name));
    if (row && row.kind === kind && row.to === to) n++;
  }
  return n;
}
const capCount = await countMail('verify', capEmail);
const sixth = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: capEmail, password: 'correct horse battery' }) }));
const capCountAfter = await countMail('verify', capEmail);
const capToken = await tokenFor('verify', capEmail);
t('16 confirm/reset mail is capped at five per email per hour', capReg.ok === true && capCount === 5 && sixth.ok === false && sixth.error === 'Email or password was not accepted.' && capCountAfter === 5 && capToken.length > 20);


// MIG-01: a Google-only (provider, no password hash) account must not claim a bearer key.
// Seeded in the same shapes oauth.js and accounts.js write (see migration claim-repro.mjs).
function r64(n) { const b = new Uint8Array(n); crypto.getRandomValues(b); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''); }
const migLegacy = await J(await req('/account/new', { method: 'POST' }));
const migKey = migLegacy.id + '.' + migLegacy.key;
const migDraft = await J(await req('/doc/draft', { method: 'POST', headers: S(migKey), body: JSON.stringify({ v: 3, template: 'custom', fields }) }));
const migSent = await J(await req('/doc/send', { method: 'POST', headers: S(migKey), body: JSON.stringify({ v: 3, template: 'custom', d: migDraft.id, baseHash: migDraft.hash, fields, creatorSig: png }) }));
const migEmail = 'oauthonly.mig01@example.com', migSub = 'google-sub-mig01';
const migOid = r64(18);
await kv.put('acct:' + migOid, JSON.stringify({ created: new Date().toISOString(), pro: null, emailVerified: true, oauth: { google: migSub }, email: migEmail }));
await kv.put('em:' + await sha256hex('email-v1:' + migEmail), migOid);
await kv.put('oauth:google:' + migSub, migOid);
const migSid = r64(18), migSec = r64(32);
await kv.put('sess:' + migSid, JSON.stringify({ acct: migOid, sh: await sha256hex('sess-v1:' + migSec), exp: Date.now() + 14 * 86400e3, created: new Date().toISOString(), ua: 'mig01' }));
await kv.put('sessix:' + migOid, JSON.stringify([migSid]));
const migSess = 'v2s.' + migSid + '.' + migSec;
const khBefore = JSON.parse(await kv.get('acct:' + migLegacy.id));
const migClaim = await req('/account/claim', { method: 'POST', headers: S(migSess), body: JSON.stringify({ legacy: migKey }) });
const migClaimBody = await migClaim.json();
const Lafter = JSON.parse(await kv.get('acct:' + migLegacy.id));
const Rafter = JSON.parse(await kv.get('acct:' + migOid));
const mapAfter = await kv.get('oauth:google:' + migSub);
const keyStill = await req('/account/me', { headers: S(migKey) });
const sessStill = await J(await req('/account/me', { headers: S(migSess) }));
const docStill = JSON.parse(await kv.get('doc:' + migDraft.id));
t('17 MIG-01 an OAuth-only account cannot claim a key (409, nothing moved)', migSent.ok === true && migClaim.status === 409 && migClaimBody.error === 'claim-oauth-only' && Lafter.kh === khBefore.kh && !Lafter.email && !Lafter.oauth && !Lafter.retiredInto && !Rafter.retiredInto && mapAfter === migOid && keyStill.status === 200 && sessStill.ok === true && sessStill.email === migEmail && sessStill.hasPassword === false && docStill.acct === migLegacy.id);


// SEC-25: a session revoked between the first read and the sliding-renewal write stays revoked.
// sessrev:<id> is a key renewal never writes, so even a stale overwrite of sess:<id> cannot revive it.
const sec25reg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'sec25@example.com', password: 'correct horse battery' }) }));
const sec25tok = await tokenFor('verify', 'sec25@example.com');
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: sec25tok }) });
const sec25login = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'sec25@example.com', password: 'correct horse battery' }) }));
const sec25sid = (sec25login.session || '').split('.')[1];
const sec25rec = JSON.parse(await kv.get('sess:' + sec25sid));
sec25rec.exp = Date.now() + 2 * 86400 * 1000; // inside the 7-day renewal window
await kv.put('sess:' + sec25sid, JSON.stringify(sec25rec));
const sec25bye = await req('/account/logout', { method: 'POST', headers: S(sec25login.session) });
const afterLogout = JSON.parse(await kv.get('sess:' + sec25sid));
// Simulate a stale renewal that rewrote the record without revoked:true.
const staleWrite = { ...sec25rec, exp: Date.now() + 14 * 86400 * 1000 };
delete staleWrite.revoked;
delete staleWrite.revokedReason;
await kv.put('sess:' + sec25sid, JSON.stringify(staleWrite));
const sec25me = await req('/account/me', { headers: S(sec25login.session) });
const afterRace = JSON.parse(await kv.get('sess:' + sec25sid));
t('18 SEC-25 a session revoked between read and renew stays revoked', sec25reg.ok === true && sec25bye.status === 200 && afterLogout.revoked === true && !!(await kv.get('sessrev:' + sec25sid)) && sec25me.status === 401 && afterRace.revoked !== true);

// SEC-26: a session dropped from sessix (parallel-login last write) still dies on password reset via acct.sva.
const sec26reg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'sec26@example.com', password: 'correct horse battery' }) }));
const sec26tok = await tokenFor('verify', 'sec26@example.com');
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: sec26tok }) });
const sec26a = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'sec26@example.com', password: 'correct horse battery' }) }));
const sec26b = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'sec26@example.com', password: 'correct horse battery' }) }));
const dropId = (sec26a.session || '').split('.')[1];
const keepId = (sec26b.session || '').split('.')[1];
const sec26acct = JSON.parse(await kv.get('sess:' + dropId)).acct;
const ixBefore = JSON.parse((await kv.get('sessix:' + sec26acct)) || '[]');
await kv.put('sessix:' + sec26acct, JSON.stringify((ixBefore || []).filter(id => id !== dropId)));
const sec26forgot = await J(await req('/account/forgot', { method: 'POST', body: JSON.stringify({ email: 'sec26@example.com' }) }));
const sec26resetTok = await tokenFor('reset', 'sec26@example.com');
const sec26reset = await J(await req('/account/reset', { method: 'POST', body: JSON.stringify({ token: sec26resetTok, password: 'a brand new password' }) }));
const dropAfter = await req('/account/me', { headers: S(sec26a.session) });
const keepAfter = await req('/account/me', { headers: S(sec26b.session) });
const sec26fresh = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'sec26@example.com', password: 'a brand new password' }) }));
t('18 SEC-26 a session dropped from the index still dies on password reset', sec26reg.ok === true && sec26a.ok === true && sec26b.ok === true && dropId && keepId && dropId !== keepId && sec26reset.ok === true && dropAfter.status === 401 && keepAfter.status === 401 && sec26fresh.ok === true);


// DEF-1: login, register, forgot, reset, verify and claim must 400 on a non-object JSON body
// (null, array, number) instead of throwing into the SEC-08 500 catch-all.
const def1bodies = ['null', '[]', '1', 'true', '"x"'];
const def1routes = ['/account/login', '/account/register', '/account/forgot', '/account/reset', '/account/verify'];
let def1ok = true, def1ip = 0;
for (const path of def1routes) {
  for (const body of def1bodies) {
    const r = await req(path, { method: 'POST', body, ip: '198.51.99.' + (++def1ip) });
    if (r.status !== 400) { def1ok = false; console.log('DEF-1 unexpected', path, body, r.status); }
  }
}
const def1reg = await J(await req('/account/register', { method: 'POST', body: JSON.stringify({ email: 'def1@example.com', password: 'correct horse battery' }) }));
const def1tok = await tokenFor('verify', 'def1@example.com');
await req('/account/verify', { method: 'POST', body: JSON.stringify({ token: def1tok }) });
const def1login = await J(await req('/account/login', { method: 'POST', body: JSON.stringify({ email: 'def1@example.com', password: 'correct horse battery' }) }));
let def1claimOk = true;
for (const body of def1bodies) {
  const r = await req('/account/claim', { method: 'POST', headers: S(def1login.session), body, ip: '198.51.99.' + (++def1ip) });
  if (r.status !== 400) { def1claimOk = false; console.log('DEF-1 claim unexpected', body, r.status); }
}
t('19 DEF-1 non-object JSON bodies are 400 on login, register, forgot, reset, verify and claim', def1reg.ok === true && def1login.ok === true && def1ok && def1claimOk);

// 20 SEC-27 (integrated from Gatekeeper's FLAGGED-docs-js-test-proposal.mjs): docs.js auth() must refuse a bearer
// key whose account record is retiredInto another account, even when an older record still carries kh (F-05 shape).
const sec27ip = n => '198.51.98.' + n;
const sec27live = await J(await req('/account/new', { method: 'POST', ip: sec27ip(1) }));
const sec27old = await J(await req('/account/new', { method: 'POST', ip: sec27ip(2) }));
const sec27rec = JSON.parse(await kv.get('acct:' + sec27old.id));
const sec27oldMeBefore = await req('/account/me', { headers: S(sec27old.id + '.' + sec27old.key), ip: sec27ip(3) });
sec27rec.retiredInto = sec27live.id;
await kv.put('acct:' + sec27old.id, JSON.stringify(sec27rec));
const sec27me = await req('/account/me', { headers: S(sec27old.id + '.' + sec27old.key), ip: sec27ip(4) });
const sec27draft = await req('/doc/draft', { method: 'POST', headers: S(sec27old.id + '.' + sec27old.key), ip: sec27ip(5), body: JSON.stringify({ v: 3, template: 'custom', fields }) });
const sec27liveMe = await req('/account/me', { headers: S(sec27live.id + '.' + sec27live.key), ip: sec27ip(6) });
t('20 SEC-27 a retired account key no longer authenticates (me ' + sec27me.status + ', draft ' + sec27draft.status + ')', sec27live.ok === true && sec27old.ok === true && !!sec27rec.kh && sec27oldMeBefore.status === 200 && sec27me.status === 401 && sec27draft.status === 401 && sec27liveMe.status === 200);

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
