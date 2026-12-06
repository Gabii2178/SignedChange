// Google, Apple, and Microsoft authorization-code sign-in.
// Fixture mode is local tests only: OAUTH_FIXTURE=test-only, an http://127.0.0.1
// OAUTH_FIXTURE_BASE, and a request host of w, localhost, or 127.0.0.1.
// ENVIRONMENT or SC_ENV of preview, production, or prod disables the fixture.
// Provider access tokens and ID tokens are never returned to the browser.
import { sha256hex, rand } from './docs.js';
import { emailOk } from './mail.js';
import { createSession, revokeAll, clearPasswordFields, audit } from './accounts.js';
import { issuerOk, microsoftTenant } from './oauth-claims.mjs';
import { bindCookieHeader, clearBindCookieHeader, readBindCookie, sameDigest } from './oauth-bind.mjs';

const enc = new TextEncoder();
const json = (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: h });
const PROVIDERS = ['google', 'apple', 'microsoft'];
const REJECT = 'That sign-in attempt was not accepted.';
const SKEW = 60;
const jwksCache = new Map();

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unb64url(s) {
  if (!s || !/^[\w-]+$/.test(s)) return null;
  try {
    const pad = '==='.slice((s.length + 3) % 4);
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}

function deployment(env) {
  return String((env && (env.ENVIRONMENT || env.SC_ENV)) || '').trim().toLowerCase();
}
function fixtureBase(env) {
  try {
    const u = new URL(String(env && env.OAUTH_FIXTURE_BASE || ''));
    if (u.protocol !== 'http:' || u.username || u.password) return '';
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return '';
    return u.origin;
  } catch { return ''; }
}
export function fixtureOn(env, req) {
  if (!env || env.OAUTH_FIXTURE !== 'test-only' || !fixtureBase(env) || !req) return false;
  const name = deployment(env);
  if (name === 'preview' || name === 'production' || name === 'prod') return false;
  try {
    const host = new URL(req.url).hostname;
    return host === 'w' || host === '127.0.0.1' || host === 'localhost';
  } catch { return false; }
}
function configured(env, provider) {
  if (!env) return false;
  if (provider === 'google') return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (provider === 'apple') return !!(env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY);
  return !!(microsoftTenant(env) && env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET);
}
function clientId(env, provider, fixture) {
  if (fixture) return 'test-client';
  if (provider === 'google') return env.GOOGLE_CLIENT_ID;
  if (provider === 'apple') return env.APPLE_CLIENT_ID;
  return env.MICROSOFT_CLIENT_ID;
}
function endpoints(env, provider, fixture) {
  if (fixture) {
    const base = fixtureBase(env);
    return { token: base + '/token/' + provider, jwks: base + '/jwks/' + provider };
  }
  if (provider === 'google') return {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    jwks: 'https://www.googleapis.com/oauth2/v3/certs',
  };
  if (provider === 'apple') return {
    authorize: 'https://appleid.apple.com/auth/authorize',
    token: 'https://appleid.apple.com/auth/token',
    jwks: 'https://appleid.apple.com/auth/keys',
  };
  const tenant = microsoftTenant(env);
  return {
    authorize: 'https://login.microsoftonline.com/' + tenant + '/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/' + tenant + '/oauth2/v2.0/token',
    jwks: 'https://login.microsoftonline.com/' + tenant + '/discovery/v2.0/keys',
  };
}
function allowedOrigins(env, req) {
  const out = [];
  const allowHttp = fixtureOn(env, req);
  const add = value => {
    try {
      const u = new URL(String(value || '').trim());
      if (u.protocol === 'https:' || (allowHttp && u.protocol === 'http:')) out.push(u.origin);
    } catch { /* skip bad configuration */ }
  };
  if (env && env.SITE_ORIGIN) add(env.SITE_ORIGIN);
  if (env && env.OAUTH_ALLOWED_ORIGINS) String(env.OAUTH_ALLOWED_ORIGINS).split(',').forEach(add);
  if (allowHttp) { try { add(new URL(req.url).origin); } catch { /* ignore */ } }
  return [...new Set(out)];
}

// L3 (closure): ONE origin predicate for both start (choosing redirect_uri) and callback.
// Allowed: SITE_ORIGIN, OAUTH_ALLOWED_ORIGINS and fixture hosts (allowedOrigins) - exactly the set
// callback already enforced. start used to accept more (any *.workers.dev host and WORKER_ORIGIN /
// API_ORIGIN); callback refused those, so a Google round trip started there always failed after
// the user had signed in at Google. It now fails closed at start. No origin is newly allowed.
// A split-origin deployment must list the Worker origin in OAUTH_ALLOWED_ORIGINS (config, owner L3/L4).
export function isOAuthOriginAllowed(env, req, origin) {
  return !!origin && allowedOrigins(env, req).includes(origin);
}
// F1: only an allow-listed site may be used as the post-login return URL (no open redirect).
// Path must be /app.html and the hash, if present, must be #account.
export function validateReturnUrl(env, req, value) {
  const allowed = allowedOrigins(env, req);
  let raw = String(value == null ? '' : value).trim();
  if (!raw) {
    const site = String((env && env.SITE_ORIGIN) || '').replace(/\/$/, '');
    raw = (site || (() => { try { return new URL(req.url).origin; } catch { return ''; } })()) + '/app.html#account';
  }
  let u;
  try { u = new URL(raw); } catch { return ''; }
  if (u.username || u.password) return '';
  const allowHttp = fixtureOn(env, req);
  if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) return '';
  if (!allowed.includes(u.origin)) return '';
  if (u.pathname !== '/app.html') return '';
  if (u.search) return '';
  if (u.hash && u.hash !== '#' && u.hash !== '#account') return '';
  return u.origin + '/app.html#account';
}
function wantsJson(req) {
  const type = (req.headers.get('Content-Type') || '').toLowerCase();
  const accept = (req.headers.get('Accept') || '').toLowerCase();
  return type.includes('application/json') || (accept.includes('application/json') && !accept.includes('text/html'));
}
function pending(provider, h) {
  return json({ ok: false, error: 'configuration-pending', provider, message: 'Provider configuration is pending. Sign-in with this provider is not available.' }, 200, h);
}
function reject(h, status = 401) { return json({ ok: false, error: REJECT }, status, h); }
function htmlPage(body, status) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}
// Phase 1 (SEC-07): no inline script. The preview (and any deployment with a `script-src 'self'` CSP)
// blocks inline scripts, which left the browser on "Signing you in." with no session stored.
// The page now loads the same-origin script served by doneScript() below.
const htmlAttr = v => String(v || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function doneHtml(session, returnTo, handoff) {
  const ret = returnTo || '/app.html#account';
  // S2-F1: handoff is the one-time value the starting tab generated; it is echoed back only as the fragment `n`.
  const hn = /^[\w-]{16,64}$/.test(String(handoff || '')) ? String(handoff) : '';
  const res = htmlPage('<!doctype html><html><head><meta charset="utf-8"><title>SignedChange</title></head><body><p id="sc-oauth" data-session="' + htmlAttr(session) + '" data-return="' + htmlAttr(ret) + '" data-handoff="' + htmlAttr(hn) + '">Signing you in.</p><script src="/account/oauth/done.js"></script></body></html>', 200);
  res.headers.append('Set-Cookie', clearBindCookieHeader());
  return res;
}
const DONE_JS = '(function(){var e=document.getElementById("sc-oauth");var s=e&&e.getAttribute("data-session")||"";if(!/^v2s\\.[\\w-]+\\.[\\w-]+$/.test(s)){location.replace("/app.html#account");return}try{localStorage.setItem("sc_session",s)}catch(x){}var raw=e.getAttribute("data-return")||"/app.html#account";var dest;try{dest=new URL(raw,location.origin)}catch(x){location.replace("/app.html#account");return}if((dest.protocol!=="https:"&&dest.protocol!=="http:")||dest.username||dest.password||dest.pathname!=="/app.html"||dest.search){location.replace("/app.html#account");return}if(dest.origin===location.origin){try{sessionStorage.removeItem("sc_oauth_pending")}catch(x){}location.replace("/app.html#account");return}var n=e.getAttribute("data-handoff")||"";dest.hash="session="+s+(n?"&n="+n:"");location.replace(dest.href)})();\n';
export function doneScript() {
  return new Response(DONE_JS, { status: 200, headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
function failHtml() {
  return htmlPage('<!doctype html><html><head><meta charset="utf-8"><title>SignedChange</title></head><body><p>' + REJECT + '</p><p><a href="/app.html#account">Return to SignedChange</a></p></body></html>', 401);
}

export function providerStatus(env) {
  return { google: configured(env, 'google'), apple: configured(env, 'apple'), microsoft: configured(env, 'microsoft') };
}
export function providers(req, env, h) {
  const ready = providerStatus(env);
  const fixture = fixtureOn(env, req);
  const out = {};
  for (const name of PROVIDERS) out[name] = fixture ? 'fixture' : (ready[name] ? 'ready' : 'configuration-pending');
  return json({ ok: true, providers: out }, 200, h);
}

function pemToBytes(pem) {
  const body = String(pem || '').replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  if (!body) return null;
  try {
    const bin = atob(body);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}
async function appleClientSecret(env) {
  const pkcs8 = pemToBytes(env.APPLE_PRIVATE_KEY);
  if (!pkcs8 || !env.APPLE_TEAM_ID || !env.APPLE_KEY_ID || !env.APPLE_CLIENT_ID) return '';
  const key = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: 'ES256', kid: env.APPLE_KEY_ID, typ: 'JWT' })));
  const body = b64url(enc.encode(JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 3600, aud: 'https://appleid.apple.com', sub: env.APPLE_CLIENT_ID })));
  const data = head + '.' + body;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(data));
  return data + '.' + b64url(sig);
}
async function codeChallenge(verifier) {
  return b64url(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
}

export async function start(req, env, h, provider, session) {
  if (!PROVIDERS.includes(provider)) return json({ ok: false, error: 'Not found.' }, 404, h);
  const fixture = fixtureOn(env, req);
  if (!fixture && !configured(env, provider)) return pending(provider, h);
  let reqUrl;
  try { reqUrl = new URL(req.url); } catch { return reject(h); }
  const origin = reqUrl.origin;
  const returnTo = validateReturnUrl(env, req, reqUrl.searchParams.get('return'));
  if (!returnTo) return reject(h, 400);
  // S2-F1: optional one-time hand-off value generated by the starting tab (never a secret of the account).
  const handoffRaw = reqUrl.searchParams.get('n') || '';
  if (handoffRaw && !/^[\w-]{16,64}$/.test(handoffRaw)) return reject(h, 400);
  // Callback/redirect_uri is built from the request origin. The same predicate as callback (L3):
  // a foreign origin must not choose the Google redirect_uri even if return= is allow-listed.
  if (!isOAuthOriginAllowed(env, req, origin)) return reject(h);
  const redirect = origin + '/account/oauth/' + provider + '/callback';
  const state = rand(24);
  const nonce = rand(24);
  const verifier = rand(32);
  const exp = Date.now() + 10 * 60 * 1000;
  const bind = fixture ? '' : rand(24);
  await env.PAYMENTS.put('oauthst:' + await sha256hex('state:' + state), JSON.stringify({
    provider, nonce, origin, redirect, verifier, exp, returnTo, ...(handoffRaw ? { hn: handoffRaw } : {}), acct: session && session.id ? session.id : '',
    ...(bind ? { bind: await sha256hex('oauth-bind-v1:' + bind) } : {}),
  }), { expirationTtl: 600 });
  if (fixture) return json({ ok: true, fixture: true, state, nonce, redirectUri: redirect }, 200, h);
  const ep = endpoints(env, provider, false);
  const url = new URL(ep.authorize);
  url.searchParams.set('client_id', clientId(env, provider, false));
  url.searchParams.set('redirect_uri', redirect);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', provider === 'microsoft' ? 'openid email profile' : 'openid email');
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  url.searchParams.set('code_challenge', await codeChallenge(verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  if (provider === 'apple') url.searchParams.set('response_mode', 'form_post');
  if (provider === 'microsoft') url.searchParams.set('response_mode', 'query');
  const out = wantsJson(req) ? json({ ok: true, url: url.toString() }, 200, { ...h }) : new Response(null, { status: 302, headers: { Location: url.toString() } });
  out.headers.append('Set-Cookie', bindCookieHeader(bind));
  return out;
}

async function readCallback(req) {
  const url = new URL(req.url);
  let code = url.searchParams.get('code') || '';
  let state = url.searchParams.get('state') || '';
  let error = url.searchParams.get('error') || '';
  if (req.method === 'POST') {
    const type = (req.headers.get('Content-Type') || '').toLowerCase();
    if (type.includes('application/json')) {
      let body = {};
      try { body = await req.json(); } catch { body = {}; }
      code = body.code || code;
      state = body.state || state;
      if (body.error) error = String(body.error);
    } else {
      const form = new URLSearchParams(await req.text());
      code = form.get('code') || code;
      state = form.get('state') || state;
      error = form.get('error') || error;
    }
  }
  return {
    code: String(code || '').slice(0, 2048),
    state: String(state || '').slice(0, 256),
    error: error ? 'provider' : '',
  };
}

async function exchangeCode(env, provider, fixture, code, redirect, verifier) {
  const ep = endpoints(env, provider, fixture);
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: clientId(env, provider, fixture), code_verifier: verifier });
  if (provider === 'apple' && env.APPLE_PRIVATE_KEY) {
    let secret = '';
    try { secret = await appleClientSecret(env); } catch { secret = ''; }
    if (!secret) return '';
    body.set('client_secret', secret);
  } else if (!fixture) {
    const secret = provider === 'google' ? env.GOOGLE_CLIENT_SECRET : env.MICROSOFT_CLIENT_SECRET;
    if (!secret) return '';
    body.set('client_secret', secret);
  }
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(ep.token, {
      method: 'POST',
      redirect: 'manual',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body,
    });
    if (r.status !== 200) { try { await r.text(); } catch { /* discard provider body */ } return ''; }
    const text = await r.text();
    if (!text || text.length > 20000) return '';
    const parsed = JSON.parse(text);
    return parsed && typeof parsed.id_token === 'string' && parsed.id_token.length < 12000 ? parsed.id_token : '';
  } catch { return ''; }
  finally { clearTimeout(tm); }
}

async function loadJwks(url) {
  const hit = jwksCache.get(url);
  if (hit && hit.exp > Date.now()) return hit.keys;
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { redirect: 'manual', signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (r.status !== 200) { try { await r.text(); } catch { /* discard */ } return null; }
    const text = await r.text();
    if (!text || text.length > 100000) return null;
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.keys)) return null;
    jwksCache.set(url, { keys: parsed.keys, exp: Date.now() + 10 * 60 * 1000 });
    return parsed.keys;
  } catch { return null; }
  finally { clearTimeout(tm); }
}
async function keyForKid(url, kid) {
  let keys = await loadJwks(url);
  if (!keys) return null;
  let found = keys.find(k => k && k.kid === kid);
  if (!found) {
    jwksCache.delete(url);
    keys = await loadJwks(url);
    found = keys && keys.find(k => k && k.kid === kid);
  }
  return found || null;
}

async function verifyIdToken(env, provider, fixture, token, nonce) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts.some(p => p.length < 1 || p.length > 10000)) return null;
  const headerBytes = unb64url(parts[0]);
  if (!headerBytes) return null;
  let header;
  try { header = JSON.parse(new TextDecoder().decode(headerBytes)); } catch { return null; }
  if (!header || header.alg !== 'RS256' || header.crit || typeof header.kid !== 'string' || !header.kid || header.kid.length > 200) return null;
  const jwk = await keyForKid(endpoints(env, provider, fixture).jwks, header.kid);
  if (!jwk || jwk.kty !== 'RSA' || !jwk.n || !jwk.e || (jwk.alg && jwk.alg !== 'RS256')) return null;
  let key;
  try { key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']); }
  catch { return null; }
  const sig = unb64url(parts[2]);
  if (!sig) return null;
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) return null;
  const payloadBytes = unb64url(parts[1]);
  if (!payloadBytes) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(payloadBytes)); } catch { return null; }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  if (!issuerOk(env, provider, payload, fixture)) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(clientId(env, provider, fixture))) return null;
  if (provider === 'google' && payload.azp && payload.azp !== clientId(env, provider, fixture)) return null;
  const now = Math.floor(Date.now() / 1000);
  const exp = Number(payload.exp);
  if (!Number.isFinite(exp) || exp < now - SKEW) return null;
  if (payload.nbf != null) { const nbf = Number(payload.nbf); if (!Number.isFinite(nbf) || nbf > now + SKEW) return null; }
  if (payload.iat != null) { const iat = Number(payload.iat); if (!Number.isFinite(iat) || iat > now + SKEW || iat < now - 86400) return null; }
  if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 128 || /[\u0000-\u001f\s]/.test(payload.sub)) return null;
  if (typeof payload.nonce !== 'string' || payload.nonce !== nonce) return null;
  return payload;
}

async function emailKey(email) { return 'em:' + await sha256hex('email-v1:' + email); }
function verifiedEmail(payload) {
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  if (!verified) return '';
  const email = String(payload.email || '').trim().toLowerCase();
  return emailOk(email) ? email : '';
}
async function linkIdentity(env, provider, payload, session) {
  const subKey = 'oauth:' + provider + ':' + payload.sub;
  const existing = await env.PAYMENTS.get(subKey);
  const email = verifiedEmail(payload);
  if (existing) {
    if (session && session.id && session.id !== existing) return { ok: false, status: 409, error: 'That provider is already linked to another account. Nothing was moved.' };
    const acct = await env.PAYMENTS.get('acct:' + existing, 'json');
    if (!acct || acct.retiredInto) return { ok: false, status: 401, error: REJECT };
    return { ok: true, id: existing, linked: true, created: false };
  }
  if (session && session.id) {
    const acct = await env.PAYMENTS.get('acct:' + session.id, 'json');
    if (!acct || acct.retiredInto) return { ok: false, status: 401, error: REJECT };
    const current = acct.oauth && acct.oauth[provider];
    if (current && current !== payload.sub) return { ok: false, status: 409, error: 'This account already has a different sign-in for that provider. Nothing was moved.' };
    acct.oauth = { ...(acct.oauth || {}), [provider]: payload.sub };
    if (email && !acct.email) {
      const holder = await env.PAYMENTS.get(await emailKey(email));
      if (!holder) {
        acct.email = email;
        acct.emailVerified = true;
        await env.PAYMENTS.put(await emailKey(email), session.id);
      }
    }
    await env.PAYMENTS.put('acct:' + session.id, JSON.stringify(acct));
    await env.PAYMENTS.put(subKey, session.id);
    await audit(env, session.id, 'oauth-link', { provider, cold: false });
    return { ok: true, id: session.id, linked: true, created: false };
  }
  if (email) {
    const holder = await env.PAYMENTS.get(await emailKey(email));
    const acct = holder && await env.PAYMENTS.get('acct:' + holder, 'json');
    // SEC-30: a cold OAuth sign-in may attach to the email holder, but must not
    // leave an attacker-set password (unverified or verified after the victim
    // clicked a mail they did not request). Signed-in linking above keeps the password.
    if (acct && !acct.retiredInto && acct.email === email && (acct.emailVerified || acct.ph)) {
      const current = acct.oauth && acct.oauth[provider];
      if (current && current !== payload.sub) return { ok: false, status: 409, error: 'That provider is already linked to another account. Nothing was moved.' };
      acct.oauth = { ...(acct.oauth || {}), [provider]: payload.sub };
      const hadPassword = !!acct.ph;
      if (hadPassword) clearPasswordFields(acct);
      acct.emailVerified = true;
      await env.PAYMENTS.put('acct:' + holder, JSON.stringify(acct));
      await env.PAYMENTS.put(subKey, holder);
      if (hadPassword) await revokeAll(env, holder);
      // Closure: the customer audit trail records the cold auto-link and whether it cleared a
      // password (and signed other sessions out). One row, so both facts share a timestamp.
      await audit(env, holder, 'oauth-autolink', { provider, cold: true, passwordCleared: hadPassword, sessionsRevoked: hadPassword });
      return { ok: true, id: holder, linked: true, created: false };
    }
  }
  const id = rand(18);
  const rec = { created: new Date().toISOString(), pro: null, emailVerified: false, oauth: { [provider]: payload.sub } };
  if (email) {
    const holder = await env.PAYMENTS.get(await emailKey(email));
    if (!holder) {
      rec.email = email;
      rec.emailVerified = true;
      await env.PAYMENTS.put(await emailKey(email), id);
    }
  }
  await env.PAYMENTS.put('acct:' + id, JSON.stringify(rec));
  await env.PAYMENTS.put(subKey, id);
  return { ok: true, id, created: true, linked: false };
}

export async function callback(req, env, h, provider, headerSession) {
  if (!PROVIDERS.includes(provider)) return json({ ok: false, error: 'Not found.' }, 404, h);
  const fixture = fixtureOn(env, req);
  const jsonMode = wantsJson(req);
  const fail = (status = 401) => jsonMode ? reject(h, status) : failHtml();
  if (!fixture && !configured(env, provider)) return pending(provider, h);
  const input = await readCallback(req);
  if (input.error || !input.state) return fail();
  let origin = '';
  try { origin = new URL(req.url).origin; } catch { return fail(); }
  const rowKey = 'oauthst:' + await sha256hex('state:' + input.state);
  const row = await env.PAYMENTS.get(rowKey, 'json');
  await env.PAYMENTS.delete(rowKey);
  const redirect = origin + '/account/oauth/' + provider + '/callback';
  let redirectOrigin = '';
  try { redirectOrigin = new URL(row && row.redirect || '').origin; } catch { return fail(); }
  if (!row || row.provider !== provider || row.exp < Date.now() || row.origin !== origin || row.redirect !== redirect) return fail();
  if (!isOAuthOriginAllowed(env, req, origin) || !isOAuthOriginAllowed(env, req, redirectOrigin)) return fail();
  // SEC-04: a state minted with a browser binding is only accepted from that browser.
  if (row.bind) {
    const presented = readBindCookie(req.headers.get('Cookie'));
    if (!presented || !sameDigest(row.bind, await sha256hex('oauth-bind-v1:' + presented))) return fail();
  }
  if (!input.code) return fail();
  let account = row.acct ? { id: row.acct } : null;
  if (headerSession && headerSession.id) {
    if (account && account.id !== headerSession.id) return fail(409);
    account = { id: headerSession.id };
  }
  const idToken = await exchangeCode(env, provider, fixture, input.code, row.redirect, row.verifier);
  if (!idToken) return fail();
  const payload = await verifyIdToken(env, provider, fixture, idToken, row.nonce);
  if (!payload) return fail();
  const linked = await linkIdentity(env, provider, payload, account);
  if (!linked.ok) return jsonMode ? json({ ok: false, error: linked.error }, linked.status || 409, h) : failHtml();
  const session = await createSession(env, linked.id, req);
  if (!jsonMode) return doneHtml(session.token, row.returnTo, row.hn);
  return json({ ok: true, session: session.token, linked: linked.linked, created: linked.created === true }, 200, h);
}
