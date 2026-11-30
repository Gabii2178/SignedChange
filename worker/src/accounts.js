// Email/password accounts, sessions, and claiming an existing bearer-key account.
// Raw verification and reset tokens are never stored and never returned on HTTP.
// MAIL_TRANSPORT=fake keeps the token only in the test KV record. Leave it unset on the preview.
import { emailOk } from './mail.js';
import { sha256hex, rand } from './docs.js';

const enc = new TextEncoder();
const ITER = 100000;
const VERIFY_MS = 24 * 3600 * 1000;
const RESET_MS = 3600 * 1000;
const SESSION_MS = 14 * 86400 * 1000;
const GENERIC = 'Email or password was not accepted.';
const FORGOT = 'If an account can be reset, the next step is email. Email delivery is not configured on this preview.';
const REGISTERED = 'The account step was accepted. Email delivery is not configured on this preview. Nothing was sent.';

const b64 = bytes => btoa(String.fromCharCode(...bytes));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const json = (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: h });

export async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256);
  return b64(new Uint8Array(bits));
}
async function passwordOk(password, stored) {
  if (!stored || !stored.ph || !stored.salt) return false;
  const got = await hashPassword(password, unb64(stored.salt));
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
async function audit(env, acct, action) {
  const at = new Date().toISOString();
  await env.PAYMENTS.put(`aud:${acct}:${at}`, JSON.stringify({ action, at }), { expirationTtl: 365 * 86400 });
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
function mailMode(env, req) {
  if (fakeMailAllowed(env, req)) return 'fake';
  if (env && env.RESEND_API_KEY) return 'resend';
  if (env && (env.BREVO_API_KEY || env.Brevo_api_key)) return 'brevo';
  return 'none';
}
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
async function deliver(env, req, { to, subject, text, token, kind, acct }) {
  if (fakeMailAllowed(env, req)) {
    await env.PAYMENTS.put('mailauth:' + await sha256hex('mailauth:' + token), JSON.stringify({ to, subject, kind, acct, token, text, at: new Date().toISOString() }), { expirationTtl: 86400 });
    return { ok: true, transport: 'fake' };
  }
  try {
    if (env && env.RESEND_API_KEY) {
      const from = env.MAIL_FROM || 'support@signedchange.com';
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', redirect: 'manual', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text }) });
      if (r.status !== 200 && r.status !== 201) { try { await r.text(); } catch { /* discard provider body */ } return { ok: false, transport: 'resend' }; }
      try { await r.text(); } catch { /* discard */ }
      return { ok: true, transport: 'resend' };
    }
    if (env && (env.BREVO_API_KEY || env.Brevo_api_key)) {
      const from = env.MAIL_FROM || 'support@signedchange.com';
      const r = await fetch(env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email', { method: 'POST', redirect: 'manual', headers: { 'api-key': env.BREVO_API_KEY || env.Brevo_api_key, 'Content-Type': 'application/json' }, body: JSON.stringify({ sender: { name: 'SignedChange', email: from }, to: [{ email: to }], subject, textContent: text }) });
      if (r.status !== 201 && r.status !== 200) { try { await r.text(); } catch { /* discard provider body */ } return { ok: false, transport: 'brevo' }; }
      try { await r.text(); } catch { /* discard */ }
      return { ok: true, transport: 'brevo' };
    }
  } catch { return { ok: false, transport: env && env.RESEND_API_KEY ? 'resend' : 'brevo' }; }
  return { ok: false, transport: 'none' };
}
function publicMail(mode, noneMessage, readyMessage) {
  if (mode === 'fake') return { ok: true, delivery: 'fake', emailed: false, message: 'A test mail service recorded the message. That is not proof the email arrived.' };
  if (mode === 'none') return { ok: true, delivery: 'not-configured', emailed: false, message: noneMessage };
  return { ok: true, delivery: 'pending', emailed: false, message: readyMessage };
}
const CHECK_MAIL = 'If this address can receive mail, check your inbox for the next step.';
async function issueToken(env, prefix, acct, ms) {
  const token = rand(32);
  const hash = await sha256hex(prefix + token);
  await env.PAYMENTS.put(prefix + hash, JSON.stringify({ acct, exp: Date.now() + ms }), { expirationTtl: Math.ceil(ms / 1000) });
  return { token, hash };
}

export async function register(req, env, h) {
  let b; try { b = await req.json(); } catch { return json(publicMail(mailMode(env, req), REGISTERED, CHECK_MAIL), 200, h); }
  const email = normEmail(b.email);
  if (!emailOk(email) || !passwordShape(b.password)) return json({ ok: false, error: 'Use an email address and a password of at least 10 characters.' }, 400, h);
  const key = await emailKey(email);
  const existing = await env.PAYMENTS.get(key);
  const mode = mailMode(env, req);
  if (existing) return json(publicMail(mode, REGISTERED, CHECK_MAIL), 200, h);
  const id = rand(18);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const ph = await hashPassword(b.password, salt);
  await env.PAYMENTS.put('acct:' + id, JSON.stringify({ email, emailVerified: false, salt: b64(salt), ph, created: new Date().toISOString(), pro: null }));
  await env.PAYMENTS.put(key, id);
  const issued = await issueToken(env, 'ver:', id, VERIFY_MS);
  await deliver(env, req, { to: email, subject: 'Confirm your SignedChange email', text: mailText(env, 'verify', issued.token), token: issued.token, kind: 'verify', acct: id });
  await audit(env, id, 'register');
  return json(publicMail(mode, REGISTERED, CHECK_MAIL), 200, h);
}

export async function login(req, env, h) {
  let b; try { b = await req.json(); } catch { return json({ ok: false, error: GENERIC }, 401, h); }
  const email = normEmail(b.email);
  const fail = json({ ok: false, error: GENERIC }, 401, h);
  if (!emailOk(email) || !passwordShape(b.password)) return fail;
  const id = await env.PAYMENTS.get(await emailKey(email));
  const acct = id && await env.PAYMENTS.get('acct:' + id, 'json');
  if (!acct || !(await passwordOk(b.password, acct))) return fail;
  if (!acct.emailVerified) {
    const issued = await issueToken(env, 'ver:', id, VERIFY_MS);
    await deliver(env, req, { to: email, subject: 'Confirm your SignedChange email', text: mailText(env, 'verify', issued.token), token: issued.token, kind: 'verify', acct: id });
    return json({ ...publicMail(mailMode(env, req), REGISTERED, CHECK_MAIL), ok: false, error: 'email-unverified' }, 403, h);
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
  const ixKey = 'sessix:' + acct;
  const ix = (await env.PAYMENTS.get(ixKey, 'json')) || [];
  ix.push(id);
  await env.PAYMENTS.put(ixKey, JSON.stringify(ix.slice(-20)));
  return { token: `v2s.${id}.${secret}`, exp, id };
}

export async function readSession(env, req) {
  const m = /^Bearer v2s\.([\w-]{20,40})\.([\w-]{40,80})$/.exec(req.headers.get('Authorization') || '');
  if (!m) return null;
  const rec = await env.PAYMENTS.get('sess:' + m[1], 'json');
  if (!rec || rec.revoked || rec.exp <= Date.now()) return null;
  const sh = await sha256hex('sess-v1:' + m[2]);
  if (sh.length !== rec.sh.length) return null;
  let r = 0;
  for (let i = 0; i < sh.length; i++) r |= sh.charCodeAt(i) ^ rec.sh.charCodeAt(i);
  if (r !== 0) return null;
  if (rec.exp - Date.now() < 7 * 86400 * 1000) {
    rec.exp = Date.now() + SESSION_MS;
    await env.PAYMENTS.put('sess:' + m[1], JSON.stringify(rec), { expirationTtl: Math.ceil(SESSION_MS / 1000) });
  }
  const acct = await env.PAYMENTS.get('acct:' + rec.acct, 'json');
  if (!acct || acct.retiredInto) return null;
  return { id: rec.acct, created: acct.created, pro: acct.pro || null, session: m[1] };
}

export async function verify(req, env, h) {
  let b; try { b = await req.json(); } catch { return json({ ok: false, error: 'That confirmation code was not accepted.' }, 400, h); }
  const hash = await sha256hex('ver:' + String(b.token || ''));
  const row = await env.PAYMENTS.get('ver:' + hash, 'json');
  if (!row || row.exp < Date.now()) return json({ ok: false, error: 'That confirmation code was not accepted.' }, 400, h);
  const acct = await env.PAYMENTS.get('acct:' + row.acct, 'json');
  if (!acct) return json({ ok: false, error: 'That confirmation code was not accepted.' }, 400, h);
  acct.emailVerified = true;
  await env.PAYMENTS.put('acct:' + row.acct, JSON.stringify(acct));
  await env.PAYMENTS.delete('ver:' + hash);
  await audit(env, row.acct, 'verify');
  return json({ ok: true }, 200, h);
}

export async function forgot(req, env, h) {
  let b; try { b = await req.json(); } catch { return json(publicMail(mailMode(env, req), FORGOT, CHECK_MAIL), 200, h); }
  const email = normEmail(b.email);
  const id = emailOk(email) ? await env.PAYMENTS.get(await emailKey(email)) : null;
  const acct = id && await env.PAYMENTS.get('acct:' + id, 'json');
  const mode = mailMode(env, req);
  if (acct && acct.ph) {
    const issued = await issueToken(env, 'rst:', id, RESET_MS);
    await deliver(env, req, { to: email, subject: 'Reset your SignedChange password', text: mailText(env, 'reset', issued.token), token: issued.token, kind: 'reset', acct: id });
    await audit(env, id, 'forgot');
  }
  return json(publicMail(mode, FORGOT, CHECK_MAIL), 200, h);
}

export async function reset(req, env, h) {
  let b; try { b = await req.json(); } catch { return json({ ok: false, error: 'That reset code was not accepted.' }, 400, h); }
  if (!passwordShape(b.password)) return json({ ok: false, error: 'Use a password of at least 10 characters.' }, 400, h);
  const hash = await sha256hex('rst:' + String(b.token || ''));
  const row = await env.PAYMENTS.get('rst:' + hash, 'json');
  if (!row || row.exp < Date.now()) return json({ ok: false, error: 'That reset code was not accepted.' }, 400, h);
  const acct = await env.PAYMENTS.get('acct:' + row.acct, 'json');
  if (!acct) return json({ ok: false, error: 'That reset code was not accepted.' }, 400, h);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  acct.salt = b64(salt);
  acct.ph = await hashPassword(b.password, salt);
  acct.emailVerified = true;
  await env.PAYMENTS.put('acct:' + row.acct, JSON.stringify(acct));
  await env.PAYMENTS.delete('rst:' + hash);
  await revokeAll(env, row.acct);
  await audit(env, row.acct, 'reset');
  return json({ ok: true }, 200, h);
}

async function revokeAll(env, acct) {
  const ids = (await env.PAYMENTS.get('sessix:' + acct, 'json')) || [];
  for (const id of ids) {
    const rec = await env.PAYMENTS.get('sess:' + id, 'json');
    if (rec) { rec.revoked = true; await env.PAYMENTS.put('sess:' + id, JSON.stringify(rec)); }
  }
}

export async function logout(req, env, h, sessionId) {
  if (sessionId) {
    const rec = await env.PAYMENTS.get('sess:' + sessionId, 'json');
    if (rec) { rec.revoked = true; await env.PAYMENTS.put('sess:' + sessionId, JSON.stringify(rec)); await audit(env, rec.acct, 'logout'); }
  }
  return json({ ok: true }, 200, h);
}

export async function sessions(env, h, acct) {
  const ids = (await env.PAYMENTS.get('sessix:' + acct.id, 'json')) || [];
  const out = [];
  for (const id of ids) {
    const rec = await env.PAYMENTS.get('sess:' + id, 'json');
    if (!rec || rec.revoked || rec.exp <= Date.now()) continue;
    out.push({ id, created: rec.created, expires: new Date(rec.exp).toISOString(), ua: rec.ua || '', current: id === acct.session });
  }
  return json({ ok: true, sessions: out }, 200, h);
}

export async function revokeSession(req, env, h, acct) {
  let b; try { b = await req.json(); } catch { return json({ ok: false, error: 'Bad request.' }, 400, h); }
  const ids = (await env.PAYMENTS.get('sessix:' + acct.id, 'json')) || [];
  if (!ids.includes(b.id)) return json({ ok: false, error: 'Not found.' }, 404, h);
  const rec = await env.PAYMENTS.get('sess:' + b.id, 'json');
  if (rec) { rec.revoked = true; await env.PAYMENTS.put('sess:' + b.id, JSON.stringify(rec)); }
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

export async function claim(req, env, h, session) {
  if (!session || !session.session) return json({ ok: false, error: 'Log in with a verified email before claiming a key.' }, 401, h);
  const current = await env.PAYMENTS.get('acct:' + session.id, 'json');
  if (!current || !current.emailVerified || !current.email) return json({ ok: false, error: 'Confirm your email before claiming a key.' }, 403, h);
  let b; try { b = await req.json(); } catch { return json({ ok: false, error: 'That key was not accepted.' }, 400, h); }
  const legacy = await legacyOk(env, b.legacy);
  if (!legacy || !legacy.match) return json({ ok: false, error: 'That key was not accepted.' }, 401, h);
  const old = legacy.acct;
  if (old.emailVerified && old.email && old.email !== current.email) return json({ ok: false, error: 'That key is already linked to a different verified email. Nothing was moved.' }, 409, h);
  if (legacy.id === session.id && old.emailVerified) return json({ ok: true, already: true, id: legacy.id }, 200, h);
  if (old.email === current.email && old.emailVerified && old.ph && !old.kh) return json({ ok: true, already: true, id: legacy.id }, 200, h);
  old.email = current.email;
  old.emailVerified = true;
  old.ph = current.ph;
  old.salt = current.salt;
  old.migratedAt = new Date().toISOString();
  delete old.kh;
  await env.PAYMENTS.put('acct:' + legacy.id, JSON.stringify(old));
  await env.PAYMENTS.put(await emailKey(current.email), legacy.id);
  if (legacy.id !== session.id) {
    current.retiredInto = legacy.id;
    delete current.email;
    await env.PAYMENTS.put('acct:' + session.id, JSON.stringify(current));
    const rec = await env.PAYMENTS.get('sess:' + session.session, 'json');
    if (rec) {
      rec.acct = legacy.id;
      await env.PAYMENTS.put('sess:' + session.session, JSON.stringify(rec));
      const from = ((await env.PAYMENTS.get('sessix:' + session.id, 'json')) || []).filter(id => id !== session.session);
      await env.PAYMENTS.put('sessix:' + session.id, JSON.stringify(from));
      const to = (await env.PAYMENTS.get('sessix:' + legacy.id, 'json')) || [];
      to.push(session.session);
      await env.PAYMENTS.put('sessix:' + legacy.id, JSON.stringify(to.slice(-20)));
    }
  }
  await audit(env, legacy.id, 'claim');
  return json({ ok: true, id: legacy.id }, 200, h);
}

