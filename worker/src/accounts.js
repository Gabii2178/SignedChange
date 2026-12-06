// Email/password accounts, sessions, and claiming an existing bearer-key account.
// Raw verification and reset tokens are never stored and never returned on HTTP.
// MAIL_TRANSPORT=fake keeps the token only in the test KV record. Leave it unset on the preview.
import { emailOk } from './mail.js';
import { sendMail, mailTransport } from './email-adapter.js';
import { renderTemplate } from './email-templates.js';
import { sha256hex, rand, docsUsed, spendOnce } from './docs.js';

const enc = new TextEncoder();
// Hosted Cloudflare Workers has long capped WebCrypto PBKDF2 at 100,000 iterations
// (cloudflare/workerd#1346; production still reported as capped in 2026). Local
// workerd may allow more. New hashes stay at this cap so they verify on the hosted
// runtime. Records store `alg` and `iter` so a later increase can still check and
// upgrade older hashes on login.
export const HASH_ALG = 'pbkdf2-sha256';
export const PBKDF2_ITERATIONS = 100000;
export const PBKDF2_HOSTED_CAP = 100000;
const ITER = PBKDF2_ITERATIONS;
const VERIFY_MS = 24 * 3600 * 1000;
const RESET_MS = 3600 * 1000;
const SESSION_MS = 14 * 86400 * 1000;
// Phase 1 (SEC-03): sliding renewal never extends a session past this absolute age.
export const SESSION_MAX_AGE_MS = 90 * 86400 * 1000;
// Phase 1 (SEC-02): at most this many live sessions per account. The index is what logout-all,
// password reset and the session list walk, so a session must never fall out of it while still valid.
export const SESSION_INDEX_MAX = 20;
const GENERIC = 'Email or password was not accepted.';
const FORGOT = 'If an account can be reset, the next step is email. Email delivery is not configured on this preview.';
const REGISTERED = 'The account step was accepted. Email delivery is not configured on this preview. Nothing was sent.';

const b64 = bytes => btoa(String.fromCharCode(...bytes));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const json = (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: h });

export async function hashPassword(password, salt, iterations = ITER) {
  const iter = Number(iterations);
  if (!Number.isInteger(iter) || iter < 1) throw new TypeError('invalid PBKDF2 iteration count');
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  return b64(new Uint8Array(bits));
}
function storedIterations(stored) {
  if (stored && stored.iter != null) {
    const iter = Number(stored.iter);
    if (Number.isInteger(iter) && iter >= 1 && iter <= PBKDF2_HOSTED_CAP) return iter;
    return 0;
  }
  return ITER; // records written before the version field
}
function hashNeedsUpgrade(stored) {
  return stored.alg !== HASH_ALG || stored.iter !== ITER;
}
async function writePassword(acct, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  acct.salt = b64(salt);
  acct.ph = await hashPassword(password, salt, ITER);
  acct.alg = HASH_ALG;
  acct.iter = ITER;
}
// Phase 1 (SEC-05): a fixed dummy record so unknown emails cost the same PBKDF2 work as known ones.
const DUMMY = { salt: 'AAAAAAAAAAAAAAAAAAAAAA==', ph: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=' };
async function passwordOk(password, stored) {
  if (!stored || !stored.ph || !stored.salt) { await hashPassword(String(password || ''), unb64(DUMMY.salt), ITER); return false; }
  const iter = storedIterations(stored);
  if (!iter) { await hashPassword(String(password || ''), unb64(DUMMY.salt), ITER); return false; }
  const got = await hashPassword(password, unb64(stored.salt), iter);
  const a = unb64(got), b = unb64(stored.ph);
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}
async function emailKey(email) { return 'em:' + await sha256hex('email-v1:' + email); }
function normEmail(value) { return String(value || '').trim().toLowerCase(); }
function passwordShape(value) {
  const s = String(value || '');
  return s.length >= 10 && s.length <= 200;
}
// detail (optional) is a small object of non-secret facts (provider name, booleans). Never
// put an email, password, token, provider subject or IP in it.
export async function audit(env, acct, action, detail) {
  const at = new Date().toISOString();
  const row = detail && typeof detail === 'object' ? { ...detail, action, at } : { action, at };
  await env.PAYMENTS.put(`aud:${acct}:${at}`, JSON.stringify(row), { expirationTtl: 365 * 86400 });
}
function testHost(req) {
  try {
    const host = new URL(req.url).hostname;
    return host === 'w' || host === '127.0.0.1' || host === 'localhost';
  } catch { return false; }
}
function deploymentName(env) {
  return String((env && (env.ENVIRONMENT || env.SC_ENV)) || '').trim().toLowerCase();
}
export function fakeMailAllowed(env, req) {
  if (!env || env.MAIL_TRANSPORT !== 'fake' || !req || !testHost(req)) return false;
  const name = deploymentName(env);
  return name !== 'preview' && name !== 'production' && name !== 'prod';
}
function mailMode(env, req) { return mailTransport(env, req); }
function appLink(env, kind, token) {
  const origin = String((env && env.SITE_ORIGIN) || '').replace(/\/$/, '');
  if (!origin) return '';
  return origin + '/app.html#' + kind + '=' + encodeURIComponent(token);
}
function mailText(env, kind, token) {
  const link = appLink(env, kind, token);
  if (kind === 'verify') return 'Confirm your SignedChange email.\n\n' + (link ? 'Open this link:\n' + link + '\n\n' : '') + 'This link expires in 24 hours and works once.\n';
  return 'Reset your SignedChange password.\n\n' + (link ? 'Open this link:\n' + link + '\n\n' : '') + 'This link expires in 1 hour and works once. Choosing a new password signs out other sessions.\n';
}
async function deliver(env, req, { to, token, kind, acct, lang }) {
  const id = kind === 'verify' ? 'account.verify' : 'account.reset';
  const r = renderTemplate(id, { token }, env, { lang: lang === 'fr' ? 'fr' : 'en' });
  if (!r.ok) return { ok: false, transport: 'none', error: r.error };
  return sendMail(env, { to, subject: r.subject, html: r.html, text: r.text, kind: id,
    idempotencyKey: id + ':' + await sha256hex(id + ':' + token),
    fakeKey: 'mailauth:' + await sha256hex('mailauth:' + token),
    fakeRecord: { kind, acct, token, text: r.text } }, { req });
}
function publicMail(mode, noneMessage, readyMessage) {
  if (mode === 'fake') return { ok: true, delivery: 'fake', emailed: false, message: 'A test mail service recorded the message. That is not proof the email arrived.' };
  if (mode === 'none') return { ok: true, delivery: 'not-configured', emailed: false, message: noneMessage };
  return { ok: true, delivery: 'pending', emailed: false, message: readyMessage };
}
const CHECK_MAIL = 'If this address can receive mail, check your inbox for the next step.';
// Cap confirm/reset mail per address (Phase B carry-forward). Public responses stay the same when the cap is hit.
export const MAIL_PER_EMAIL_MAX = 5;
export const MAIL_PER_EMAIL_MS = 3600 * 1000;
async function takeMailSlot(env, email) {
  const key = 'rl:mail:' + await sha256hex('mail-cap-v1:' + email);
  const now = Date.now();
  const row = await env.PAYMENTS.get(key, 'json');
  if (!row || !Number.isFinite(row.t) || now - row.t >= MAIL_PER_EMAIL_MS) {
    await env.PAYMENTS.put(key, JSON.stringify({ n: 1, t: now }), { expirationTtl: Math.ceil(MAIL_PER_EMAIL_MS / 1000) });
    return true;
  }
  if (row.n >= MAIL_PER_EMAIL_MAX) return false;
  row.n += 1;
  await env.PAYMENTS.put(key, JSON.stringify(row), { expirationTtl: Math.ceil((MAIL_PER_EMAIL_MS - (now - row.t)) / 1000) || 60 });
  return true;
}
async function issueToken(env, prefix, acct, ms) {
  const token = rand(32);
  const hash = await sha256hex(prefix + token);
  const ixKey = prefix + 'ix:' + acct;
  const prev = await env.PAYMENTS.get(ixKey);
  if (prev) await env.PAYMENTS.delete(prefix + prev);
  await env.PAYMENTS.put(prefix + hash, JSON.stringify({ acct, exp: Date.now() + ms }), { expirationTtl: Math.ceil(ms / 1000) });
  await env.PAYMENTS.put(ixKey, hash, { expirationTtl: Math.ceil(ms / 1000) });
  return { token, hash };
}


// DEF-1: req.json() succeeds for `null`, arrays, and numbers; reading fields then throws
// and SEC-08 turns it into a 500. Invalid JSON still takes each handler's existing path.
async function readJsonBody(req) {
  try { return { body: await req.json(), parsed: true }; }
  catch { return { body: undefined, parsed: false }; }
}
function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export async function register(req, env, h) {
  const parsed = await readJsonBody(req);
  if (!parsed.parsed) return json(publicMail(mailMode(env, req), REGISTERED, CHECK_MAIL), 200, h);
  if (!isPlainObject(parsed.body)) return json({ ok: false, error: 'Bad request.' }, 400, h);
  const b = parsed.body;
  const email = normEmail(b.email);
  if (!emailOk(email) || !passwordShape(b.password)) return json({ ok: false, error: 'Use an email address and a password of at least 10 characters.' }, 400, h);
  const key = await emailKey(email);
  const existing = await env.PAYMENTS.get(key);
  const mode = mailMode(env, req);
  if (existing) return json(publicMail(mode, REGISTERED, CHECK_MAIL), 200, h);
  const id = rand(18);
  const rec = { email, emailVerified: false, created: new Date().toISOString(), pro: null };
  await writePassword(rec, b.password);
  await env.PAYMENTS.put('acct:' + id, JSON.stringify(rec));
  await env.PAYMENTS.put(key, id);
  if (await takeMailSlot(env, email)) {
    const issued = await issueToken(env, 'ver:', id, VERIFY_MS);
    await deliver(env, req, { to: email, subject: 'Confirm your SignedChange email', text: mailText(env, 'verify', issued.token), token: issued.token, kind: 'verify', acct: id, lang: b && b.lang });
  }
  await audit(env, id, 'register');
  return json(publicMail(mode, REGISTERED, CHECK_MAIL), 200, h);
}

export async function login(req, env, h) {
  const parsed = await readJsonBody(req);
  if (!parsed.parsed) return json({ ok: false, error: GENERIC }, 401, h);
  if (!isPlainObject(parsed.body)) return json({ ok: false, error: 'Bad request.' }, 400, h);
  const b = parsed.body;
  const email = normEmail(b.email);
  const fail = json({ ok: false, error: GENERIC }, 401, h);
  if (!emailOk(email) || !passwordShape(b.password)) return fail;
  const id = await env.PAYMENTS.get(await emailKey(email));
  const acct = id && await env.PAYMENTS.get('acct:' + id, 'json');
  if (!(await passwordOk(b.password, acct || null)) || !acct) return fail;
  if (!acct.emailVerified) {
    // Same public body as a wrong password so a correct password cannot be used to
    // distinguish an unverified account (Phase B enumeration finding). Resend still runs.
    if (await takeMailSlot(env, email)) {
      const issued = await issueToken(env, 'ver:', id, VERIFY_MS);
      await deliver(env, req, { to: email, subject: 'Confirm your SignedChange email', text: mailText(env, 'verify', issued.token), token: issued.token, kind: 'verify', acct: id, lang: b && b.lang });
    }
    return fail;
  }
  if (hashNeedsUpgrade(acct)) {
    await writePassword(acct, b.password);
    await env.PAYMENTS.put('acct:' + id, JSON.stringify(acct));
  }
  const session = await createSession(env, id, req);
  await audit(env, id, 'login');
  return json({ ok: true, session: session.token, expires: new Date(session.exp).toISOString() }, 200, h);
}

export async function createSession(env, acct, req) {
  const id = rand(18), secret = rand(32);
  const exp = Date.now() + SESSION_MS;
  const rec = { acct, sh: await sha256hex('sess-v1:' + secret), exp, created: new Date().toISOString(), ua: String(req.headers.get('User-Agent') || '').slice(0, 160) };
  await env.PAYMENTS.put('sess:' + id, JSON.stringify(rec), { expirationTtl: Math.ceil(SESSION_MS / 1000) });
  await addToSessionIndex(env, acct, id);
  return { token: `v2s.${id}.${secret}`, exp, id };
}

function uniqueSessionIds(ids) {
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

// SEC-26: re-read and merge so a parallel login is less likely to drop this id from sessix.
// A residual last-write race remains on KV; revokeAll also bumps acct.sva so a dropped
// session still dies on password reset (see readSession).
async function addToSessionIndex(env, acct, id) {
  const ixKey = 'sessix:' + acct;
  const ix = uniqueSessionIds((await env.PAYMENTS.get(ixKey, 'json')) || []);
  if (!ix.includes(id)) ix.push(id);
  await env.PAYMENTS.put(ixKey, JSON.stringify(await trimSessionIndex(env, ix)));
  const again = uniqueSessionIds((await env.PAYMENTS.get(ixKey, 'json')) || []);
  if (!again.includes(id)) {
    again.push(id);
    await env.PAYMENTS.put(ixKey, JSON.stringify(await trimSessionIndex(env, again)));
  }
}

// SEC-02: keep the newest SESSION_INDEX_MAX ids and revoke every session that falls out of the index,
// so no live session is left that logout, reset or the session list can no longer see.
async function trimSessionIndex(env, ix) {
  const ids = uniqueSessionIds(ix);
  if (ids.length <= SESSION_INDEX_MAX) return ids;
  const evicted = ids.slice(0, ids.length - SESSION_INDEX_MAX);
  for (const old of evicted) {
    const rec = await env.PAYMENTS.get('sess:' + old, 'json');
    await markSessionRevoked(env, old, rec, 'evicted');
  }
  return ids.slice(-SESSION_INDEX_MAX);
}

// SEC-25: revocation lives in a key that sliding renewal never writes, so a stale
// read-modify-write of sess:<id> cannot clear revoked:true.
const SESS_REV_TTL = Math.ceil(SESSION_MAX_AGE_MS / 1000);
export async function markSessionRevoked(env, sessionId, rec, reason) {
  if (!sessionId) return;
  await env.PAYMENTS.put('sessrev:' + sessionId, '1', { expirationTtl: SESS_REV_TTL });
  if (rec) {
    rec.revoked = true;
    if (reason) rec.revokedReason = reason;
    await env.PAYMENTS.put('sess:' + sessionId, JSON.stringify(rec), { expirationTtl: 86400 });
  }
}
async function sessionRevoked(env, sessionId, rec) {
  if (rec && rec.revoked) return true;
  return !!(await env.PAYMENTS.get('sessrev:' + sessionId));
}

// SEC-30: strip a password so an attacker-set credential cannot survive an OAuth auto-link.
export function clearPasswordFields(acct) {
  if (!acct) return;
  delete acct.ph;
  delete acct.salt;
  delete acct.alg;
  delete acct.iter;
}
function sessionTooOld(rec, now) {
  const born = Date.parse(rec.created || '');
  return !Number.isFinite(born) || now - born >= SESSION_MAX_AGE_MS;
}

export async function readSession(env, req) {
  const m = /^Bearer v2s\.([\w-]{20,40})\.([\w-]{40,80})$/.exec(req.headers.get('Authorization') || '');
  if (!m) return null;
  let rec = await env.PAYMENTS.get('sess:' + m[1], 'json');
  if (!rec || await sessionRevoked(env, m[1], rec) || rec.exp <= Date.now() || sessionTooOld(rec, Date.now())) return null;
  const sh = await sha256hex('sess-v1:' + m[2]);
  if (sh.length !== rec.sh.length) return null;
  let r = 0;
  for (let i = 0; i < sh.length; i++) r |= sh.charCodeAt(i) ^ rec.sh.charCodeAt(i);
  if (r !== 0) return null;
  if (rec.exp - Date.now() < 7 * 86400 * 1000) {
    // SEC-25: re-read and refuse to write if the session was revoked since the first read.
    const fresh = await env.PAYMENTS.get('sess:' + m[1], 'json');
    if (!fresh || await sessionRevoked(env, m[1], fresh) || fresh.exp <= Date.now() || sessionTooOld(fresh, Date.now())) return null;
    const exp = Math.min(Date.now() + SESSION_MS, Date.parse(fresh.created) + SESSION_MAX_AGE_MS);
    const next = { ...fresh, exp };
    if (next.revoked) return null;
    await env.PAYMENTS.put('sess:' + m[1], JSON.stringify(next), { expirationTtl: Math.ceil(SESSION_MS / 1000) });
    rec = next;
  }
  const acct = await env.PAYMENTS.get('acct:' + rec.acct, 'json');
  if (!acct || acct.retiredInto) return null;
  // SEC-26: sessions dropped from sessix still die after password reset / revokeAll.
  const born = Date.parse(rec.created || '');
  if (acct.sva && Number.isFinite(born) && born <= acct.sva) return null;
  return { id: rec.acct, created: acct.created, pro: acct.pro || null, session: m[1] };
}

export async function verify(req, env, h) {
  const parsed = await readJsonBody(req);
  if (!parsed.parsed || !isPlainObject(parsed.body)) return json({ ok: false, error: 'That confirmation code was not accepted.' }, 400, h);
  const b = parsed.body;
  const hash = await sha256hex('ver:' + String(b.token || ''));
  const row = await env.PAYMENTS.get('ver:' + hash, 'json');
  if (!row || row.exp < Date.now()) return json({ ok: false, error: 'That confirmation code was not accepted.' }, 400, h);
  // SEC-14 (closure): spend the token atomically before using it, then delete the KV row.
  if (!await spendOnce(env, 'ver:' + hash)) return json({ ok: false, error: 'That confirmation code was not accepted.' }, 400, h);
  await env.PAYMENTS.delete('ver:' + hash);
  const acct = await env.PAYMENTS.get('acct:' + row.acct, 'json');
  if (!acct) return json({ ok: false, error: 'That confirmation code was not accepted.' }, 400, h);
  acct.emailVerified = true;
  await env.PAYMENTS.put('acct:' + row.acct, JSON.stringify(acct));
  await audit(env, row.acct, 'verify');
  return json({ ok: true }, 200, h);
}

export async function forgot(req, env, h) {
  const parsed = await readJsonBody(req);
  if (!parsed.parsed) return json(publicMail(mailMode(env, req), FORGOT, CHECK_MAIL), 200, h);
  if (!isPlainObject(parsed.body)) return json({ ok: false, error: 'Bad request.' }, 400, h);
  const b = parsed.body;
  const email = normEmail(b.email);
  const id = emailOk(email) ? await env.PAYMENTS.get(await emailKey(email)) : null;
  const acct = id && await env.PAYMENTS.get('acct:' + id, 'json');
  const mode = mailMode(env, req);
  if (acct && acct.ph && await takeMailSlot(env, email)) {
    const issued = await issueToken(env, 'rst:', id, RESET_MS);
    await deliver(env, req, { to: email, subject: 'Reset your SignedChange password', text: mailText(env, 'reset', issued.token), token: issued.token, kind: 'reset', acct: id, lang: b && b.lang });
    await audit(env, id, 'forgot');
  }
  return json(publicMail(mode, FORGOT, CHECK_MAIL), 200, h);
}

export async function reset(req, env, h) {
  const parsed = await readJsonBody(req);
  if (!parsed.parsed || !isPlainObject(parsed.body)) return json({ ok: false, error: 'That reset code was not accepted.' }, 400, h);
  const b = parsed.body;
  if (!passwordShape(b.password)) return json({ ok: false, error: 'Use a password of at least 10 characters.' }, 400, h);
  const hash = await sha256hex('rst:' + String(b.token || ''));
  const row = await env.PAYMENTS.get('rst:' + hash, 'json');
  if (!row || row.exp < Date.now()) return json({ ok: false, error: 'That reset code was not accepted.' }, 400, h);
  // SEC-14 (closure): spend the token atomically before the password changes, then delete the KV row.
  if (!await spendOnce(env, 'rst:' + hash)) return json({ ok: false, error: 'That reset code was not accepted.' }, 400, h);
  await env.PAYMENTS.delete('rst:' + hash);
  const acct = await env.PAYMENTS.get('acct:' + row.acct, 'json');
  if (!acct) return json({ ok: false, error: 'That reset code was not accepted.' }, 400, h);
  await writePassword(acct, b.password);
  acct.emailVerified = true;
  await env.PAYMENTS.put('acct:' + row.acct, JSON.stringify(acct));
  await revokeAll(env, row.acct);
  await audit(env, row.acct, 'reset');
  return json({ ok: true }, 200, h);
}

export async function revokeAll(env, acct) {
  const row = await env.PAYMENTS.get('acct:' + acct, 'json');
  if (row) {
    row.sva = Date.now();
    await env.PAYMENTS.put('acct:' + acct, JSON.stringify(row));
  }
  const ids = (await env.PAYMENTS.get('sessix:' + acct, 'json')) || [];
  for (const id of ids) {
    const rec = await env.PAYMENTS.get('sess:' + id, 'json');
    await markSessionRevoked(env, id, rec);
  }
}

export async function logout(req, env, h, sessionId) {
  if (sessionId) {
    const rec = await env.PAYMENTS.get('sess:' + sessionId, 'json');
    await markSessionRevoked(env, sessionId, rec);
    if (rec) await audit(env, rec.acct, 'logout');
  }
  return json({ ok: true }, 200, h);
}

export async function sessions(env, h, acct) {
  const ids = (await env.PAYMENTS.get('sessix:' + acct.id, 'json')) || [];
  const out = [];
  for (const id of ids) {
    const rec = await env.PAYMENTS.get('sess:' + id, 'json');
    if (!rec || rec.revoked || rec.exp <= Date.now() || sessionTooOld(rec, Date.now())) continue;
    out.push({ id, created: rec.created, expires: new Date(rec.exp).toISOString(), ua: rec.ua || '', current: id === acct.session });
  }
  return json({ ok: true, sessions: out }, 200, h);
}

export async function revokeSession(req, env, h, acct) {
  let b; try { b = await req.json(); } catch { return json({ ok: false, error: 'Bad request.' }, 400, h); }
  const ids = (await env.PAYMENTS.get('sessix:' + acct.id, 'json')) || [];
  if (!ids.includes(b.id)) return json({ ok: false, error: 'Not found.' }, 404, h);
  const rec = await env.PAYMENTS.get('sess:' + b.id, 'json');
  await markSessionRevoked(env, b.id, rec);
  await audit(env, acct.id, 'revoke-session');
  return json({ ok: true }, 200, h);
}

async function legacyOk(env, legacy) {
  const m = /^([\w-]{20,40})\.([\w-]{40,80})$/.exec(String(legacy || ''));
  if (!m) return null;
  const acct = await env.PAYMENTS.get('acct:' + m[1], 'json');
  if (!acct || !acct.kh) return { id: m[1], acct, match: false };
  const h = await sha256hex('acct-v1:' + m[2]);
  if (h.length !== acct.kh.length) return { id: m[1], acct, match: false };
  let r = 0;
  for (let i = 0; i < h.length; i++) r |= h.charCodeAt(i) ^ acct.kh.charCodeAt(i);
  return { id: m[1], acct, match: r === 0 };
}

// Used only to REFUSE a claim (SEC-06), so every doubt counts as "owns data".
// Closure (DEF-1 / F4 / MIG-03): an expired adoc: row no longer hides documents, because the
// durable used:<id> counter on the GIFT_LOCK DO is also checked. If that counter cannot be
// read, the claim is refused (fail closed). This never changes doc.acct or any signing link.
async function ownsData(env, id, acct) {
  if (acct && acct.pro) return true;
  const listed = await env.PAYMENTS.list({ prefix: 'adoc:' + id + ':', limit: 1 });
  if (listed && listed.keys && listed.keys.length) return true;
  try { return (await docsUsed(env, id)) > 0; } catch { return true; }
}

export async function claim(req, env, h, session) {
  if (!session || !session.session) return json({ ok: false, error: 'Log in with a verified email before claiming a key.' }, 401, h);
  const current = await env.PAYMENTS.get('acct:' + session.id, 'json');
  if (!current || !current.emailVerified || !current.email) return json({ ok: false, error: 'Confirm your email before claiming a key.' }, 403, h);
  const parsed = await readJsonBody(req);
  if (!parsed.parsed || !isPlainObject(parsed.body)) return json({ ok: false, error: 'That key was not accepted.' }, 400, h);
  const b = parsed.body;
  const legacy = await legacyOk(env, b.legacy);
  if (!legacy || !legacy.match) return json({ ok: false, error: 'That key was not accepted.' }, 401, h);
  const old = legacy.acct;
  if (old.emailVerified && old.email && old.email !== current.email) return json({ ok: false, error: 'That key is already linked to a different verified email. Nothing was moved.' }, 409, h);
  if (legacy.id === session.id && old.emailVerified) return json({ ok: true, already: true, id: legacy.id }, 200, h);
  if (old.email === current.email && old.emailVerified && old.ph && !old.kh) return json({ ok: true, already: true, id: legacy.id }, 200, h);
  // Phase 1 (SEC-06): claiming retires the signed-in account into the legacy one. If the signed-in account
  // already owns documents or a Pro entitlement, retiring it would strand them, so refuse and change nothing.
  if (legacy.id !== session.id && await ownsData(env, session.id, current)) return json({ ok: false, error: 'claim-would-strand', message: 'This signed-in account already has its own documents or Pro access, so the key was not merged. Nothing was moved.' }, 409, h);
  // MIG-01 interim: a provider-only account (no password hash) cannot claim a key.
  // Claim copies only email/password fields and deletes kh, leaving the provider mapping
  // on the retired account, so the owner would have no remaining login. Copying the
  // provider link is owner decision D1 and is not done here. Nothing is moved; kh stays.
  if (legacy.id !== session.id && !current.ph) return json({ ok: false, error: 'claim-oauth-only', message: 'A sign-in-only account cannot claim an existing key yet. Nothing was moved. The key still works.' }, 409, h);
  old.email = current.email;
  old.emailVerified = true;
  old.ph = current.ph;
  old.salt = current.salt;
  if (current.alg) old.alg = current.alg;
  if (current.iter) old.iter = current.iter;
  old.migratedAt = new Date().toISOString();
  delete old.kh;
  await env.PAYMENTS.put('acct:' + legacy.id, JSON.stringify(old));
  await env.PAYMENTS.put(await emailKey(current.email), legacy.id);
  if (legacy.id !== session.id) {
    current.retiredInto = legacy.id;
    delete current.email;
    delete current.kh;
    await env.PAYMENTS.put('acct:' + session.id, JSON.stringify(current));
    const rec = await env.PAYMENTS.get('sess:' + session.session, 'json');
    if (rec) {
      rec.acct = legacy.id;
      await env.PAYMENTS.put('sess:' + session.session, JSON.stringify(rec));
      const from = ((await env.PAYMENTS.get('sessix:' + session.id, 'json')) || []).filter(id => id !== session.session);
      await env.PAYMENTS.put('sessix:' + session.id, JSON.stringify(from));
      await addToSessionIndex(env, legacy.id, session.session);
    }
  }
  await audit(env, legacy.id, 'claim');
  return json({ ok: true, id: legacy.id }, 200, h);
}

