// Google, Apple, and Microsoft sign-in.
// With no client credentials the routes report configuration-pending and do not call a provider.
// OAUTH_FIXTURE=test-only trusts OAUTH_FIXTURE_JWK for local tests. Leave both unset on the preview.
import { sha256hex, rand } from './docs.js';
import { createSession, readSession } from './accounts.js';

const enc = new TextEncoder();
const json = (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: h });
const PROVIDERS = ['google', 'apple', 'microsoft'];
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

function fixtureOn(env) { return env && env.OAUTH_FIXTURE === 'test-only' && !!env.OAUTH_FIXTURE_JWK; }

export function providerStatus(env) {
  const ready = {
    google: !!(env && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    apple: !!(env && env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY),
    microsoft: !!(env && env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
  };
  if (fixtureOn(env)) for (const name of PROVIDERS) ready[name] = true;
  return ready;
}

function clientId(env, provider) {
  if (fixtureOn(env)) return 'test-client';
  if (provider === 'google') return env.GOOGLE_CLIENT_ID;
  if (provider === 'apple') return env.APPLE_CLIENT_ID;
  return env.MICROSOFT_CLIENT_ID;
}
function issuer(env, provider) {
  if (fixtureOn(env)) return 'https://fixture.signedchange.test/' + provider;
  if (provider === 'google') return 'https://accounts.google.com';
  if (provider === 'apple') return 'https://appleid.apple.com';
  const tenant = env.MICROSOFT_TENANT || 'common';
  return 'https://login.microsoftonline.com/' + tenant + '/v2.0';
}
export function redirectUri(origin, provider) {
  return origin.replace(/\/$/, '') + '/account/oauth/' + provider + '/callback';
}
function originOf(req) { return new URL(req.url).origin; }

export function providers(env, h) {
  const ready = providerStatus(env);
  const out = {};
  for (const name of PROVIDERS) out[name] = ready[name] && !fixtureOn(env) ? 'ready' : 'configuration-pending';
  if (fixtureOn(env)) for (const name of PROVIDERS) out[name] = 'fixture';
  return json({ ok: true, providers: out }, 200, h);
}

export async function start(req, env, h, provider) {
  if (!PROVIDERS.includes(provider)) return json({ ok: false, error: 'Not found.' }, 404, h);
  if (!providerStatus(env)[provider]) return json({ ok: false, error: 'configuration-pending', provider, message: 'Provider configuration is pending. Sign-in with this provider is not available.' }, 200, h);
  const origin = originOf(req);
  const state = rand(24), nonce = rand(24);
  const exp = Date.now() + 10 * 60 * 1000;
  await env.PAYMENTS.put('oauthst:' + await sha256hex('state:' + state), JSON.stringify({ provider, nonce, origin, exp }), { expirationTtl: 600 });
  if (fixtureOn(env)) return json({ ok: true, fixture: true, state, nonce, redirectUri: redirectUri(origin, provider) }, 200, h);
  const url = new URL(authorizeUrl(env, provider));
  url.searchParams.set('client_id', clientId(env, provider));
  url.searchParams.set('redirect_uri', redirectUri(env.SITE_ORIGIN || origin, provider));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', provider === 'microsoft' ? 'openid email profile' : 'openid email');
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  if (provider === 'microsoft') url.searchParams.set('response_mode', 'query');
  return Response.redirect(url.toString(), 302);
}
function authorizeUrl(env, provider) {
  if (provider === 'google') return 'https://accounts.google.com/o/oauth2/v2/auth';
  if (provider === 'apple') return 'https://appleid.apple.com/auth/authorize';
  const tenant = env.MICROSOFT_TENANT || 'common';
  return 'https://login.microsoftonline.com/' + tenant + '/oauth2/v2.0/authorize';
}

async function verifyJwt(env, provider, token, nonce) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(unb64url(parts[1]))); }
  catch { return null; }
  const data = enc.encode(parts[0] + '.' + parts[1]);
  const sig = unb64url(parts[2]);
  const jwk = fixtureOn(env) ? JSON.parse(env.OAUTH_FIXTURE_JWK) : null;
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data);
  if (!ok) return null;
  if (payload.iss !== issuer(env, provider)) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(clientId(env, provider))) return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  if (!payload.sub || payload.nonce !== nonce) return null;
  return payload;
}

export async function callback(req, env, h, provider) {
  if (!PROVIDERS.includes(provider)) return json({ ok: false, error: 'Not found.' }, 404, h);
  if (!providerStatus(env)[provider]) return json({ ok: false, error: 'configuration-pending', provider }, 200, h);
  let body = {};
  if (req.method === 'POST') { try { body = await req.json(); } catch { body = {}; } }
  const url = new URL(req.url);
  const state = body.state || url.searchParams.get('state') || '';
  const rowKey = 'oauthst:' + await sha256hex('state:' + state);
  const row = await env.PAYMENTS.get(rowKey, 'json');
  await env.PAYMENTS.delete(rowKey);
  if (!row || row.provider !== provider || row.exp < Date.now() || row.origin !== originOf(req)) return json({ ok: false, error: 'That sign-in attempt was not accepted.' }, 401, h);
  if (!fixtureOn(env)) return json({ ok: false, error: 'configuration-pending', provider, message: 'Provider configuration is pending. The callback was not sent to the provider.' }, 200, h);
  const payload = await verifyJwt(env, provider, body.id_token, row.nonce);
  if (!payload) return json({ ok: false, error: 'That sign-in attempt was not accepted.' }, 401, h);
  const linked = await linkIdentity(env, provider, payload, await readSession(env, req));
  if (!linked.ok) return json(linked, linked.status || 409, h);
  const session = await createSession(env, linked.id, req);
  return json({ ok: true, session: session.token, linked: linked.linked, created: linked.created === true }, 200, h);
}

async function linkIdentity(env, provider, payload, session) {
  const subKey = 'oauth:' + provider + ':' + payload.sub;
  const existing = await env.PAYMENTS.get(subKey);
  const email = String(payload.email || '').trim().toLowerCase();
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  if (existing) {
    if (session && session.id !== existing) return { ok: false, status: 409, error: 'That provider is already linked to another account. Nothing was moved.' };
    return { ok: true, id: existing, linked: true };
  }
  if (session && session.id) {
    const acct = await env.PAYMENTS.get('acct:' + session.id, 'json');
    if (!acct) return { ok: false, status: 401, error: 'That sign-in attempt was not accepted.' };
    acct.oauth = { ...(acct.oauth || {}), [provider]: payload.sub };
    await env.PAYMENTS.put('acct:' + session.id, JSON.stringify(acct));
    await env.PAYMENTS.put(subKey, session.id);
    return { ok: true, id: session.id, linked: true };
  }
  if (verified && email) {
    const holder = await env.PAYMENTS.get('em:' + await sha256hex('email-v1:' + email));
    const acct = holder && await env.PAYMENTS.get('acct:' + holder, 'json');
    if (acct && acct.emailVerified && acct.email === email) {
      acct.oauth = { ...(acct.oauth || {}), [provider]: payload.sub };
      await env.PAYMENTS.put('acct:' + holder, JSON.stringify(acct));
      await env.PAYMENTS.put(subKey, holder);
      return { ok: true, id: holder, linked: true };
    }
  }
  const id = rand(18);
  const rec = { created: new Date().toISOString(), pro: null, emailVerified: false, oauth: { [provider]: payload.sub } };
  if (verified && email) {
    const holder = await env.PAYMENTS.get('em:' + await sha256hex('email-v1:' + email));
    if (!holder) {
      rec.email = email;
      rec.emailVerified = true;
      await env.PAYMENTS.put('em:' + await sha256hex('email-v1:' + email), id);
    }
  }
  await env.PAYMENTS.put('acct:' + id, JSON.stringify(rec));
  await env.PAYMENTS.put(subKey, id);
  return { ok: true, id, created: true, linked: false };
}
