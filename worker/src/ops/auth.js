// Operations Console authentication.
//
// Deployed (preview only): staff identity comes from a Cloudflare Access JWT
// (Cf-Access-Jwt-Assertion), verified here with RS256 against the team's
// published keys, audience and issuer. Access provides SSO + MFA; the Worker
// never stores staff passwords or session secrets.
// Authorisation then comes from the ops_staff row in OPS_DB, read on every
// request, so role removal or revocation takes effect on the next request.
//
// Local tests only: a fixture identity header is accepted when
// OPS_STAFF_FIXTURES === "test-only" AND neither ENVIRONMENT nor OPS_CONSOLE is set.
// It still goes through the same ops_staff lookup. Fixture mode can never be
// active on a deployed Worker (see fixturesAllowed and opsGate).
import { isRole } from './roles.js';

const PRODUCTION_HOSTS = new Set(['signedchange.com', 'www.signedchange.com']);
const enc = new TextEncoder();

export function customerIsStaff() {
  return false; // customer accounts are never staff; staff live only in ops_staff
}

export function fixturesAllowed(env) {
  return !!env && env.OPS_STAFF_FIXTURES === 'test-only' && !env.ENVIRONMENT && !env.OPS_CONSOLE;
}

function hostAllowed(host, env) {
  const h = String(host || '').toLowerCase();
  if (!h || PRODUCTION_HOSTS.has(h) || h.startsWith('signedchange-unlock.')) return false;
  const allowed = String(env.OPS_ALLOWED_HOSTS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  return allowed.includes(h);
}

// The console is reachable only when every condition holds. Otherwise /ops/*
// answers exactly like an unknown route.
export function opsGate(req, env) {
  if (!env || env.OPS_CONSOLE !== 'preview-enabled') return false;
  if (env.ENVIRONMENT !== 'preview') return false; // set on signedchange-v2-preview only
  if (env.OPS_STAFF_FIXTURES) return false; // fixtures configured on a deployment = misconfiguration, fail closed
  if (!env.OPS_ACCESS_TEAM_DOMAIN || !env.OPS_ACCESS_AUD) return false;
  if (!env.OPS_DB) return false;
  return hostAllowed(new URL(req.url).hostname, env);
}

const b64uBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const b64uJson = s => JSON.parse(new TextDecoder().decode(b64uBytes(s)));

const certCache = { team: null, keys: null, at: 0, failTeam: null, failAt: 0 };
// Phase 1 (Minibot 3): a failed certs fetch is remembered for 30 s, so an outage of the Access
// certs endpoint cannot turn every /ops request into another outbound fetch (amplification).
const CERT_FAIL_BACKOFF_MS = 30000;

async function accessKeys(team, fetcher, now) {
  if (certCache.team === team && certCache.keys && now - certCache.at < 300000) return certCache.keys;
  if (certCache.failTeam === team && now - certCache.failAt >= 0 && now - certCache.failAt < CERT_FAIL_BACKOFF_MS) throw new Error('certs unavailable (backoff)');
  let res;
  try { res = await fetcher(`https://${team}/cdn-cgi/access/certs`); } catch (e) { certCache.failTeam = team; certCache.failAt = now; throw e; }
  if (!res.ok) { certCache.failTeam = team; certCache.failAt = now; throw new Error('certs unavailable'); }
  const body = await res.json();
  certCache.team = team; certCache.keys = Array.isArray(body.keys) ? body.keys : []; certCache.at = now;
  return certCache.keys;
}

export function clearAccessKeyCache() { certCache.team = null; certCache.keys = null; certCache.at = 0; certCache.failTeam = null; certCache.failAt = 0; }

export async function verifyAccessJwt(token, env, fetcher, now) {
  if (typeof token !== 'string' || token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, claims;
  try { header = b64uJson(parts[0]); claims = b64uJson(parts[1]); } catch { return null; }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const team = String(env.OPS_ACCESS_TEAM_DOMAIN || '');
  if (!team) return null;
  let keys;
  try { keys = await accessKeys(team, fetcher, now); } catch { return null; }
  const jwk = keys.find(k => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) return null;
  let ok = false;
  try {
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uBytes(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  } catch { return null; }
  if (!ok) return null;
  const sec = Math.floor(now / 1000);
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(env.OPS_ACCESS_AUD)) return null;
  if (claims.iss !== `https://${team}`) return null;
  if (typeof claims.exp !== 'number' || claims.exp <= sec) return null;
  if (typeof claims.nbf === 'number' && claims.nbf > sec + 60) return null;
  if (typeof claims.email !== 'string' || !claims.email.includes('@')) return null;
  return { email: claims.email.toLowerCase(), iat: typeof claims.iat === 'number' ? claims.iat : 0 };
}

async function identityFromRequest(req, env, deps) {
  const now = deps.now();
  if (fixturesAllowed(env)) {
    const email = (req.headers.get('X-Ops-Fixture-Identity') || '').trim().toLowerCase();
    if (!email) return null;
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) return null;
    const iatRaw = req.headers.get('X-Ops-Fixture-Iat');
    const iat = iatRaw && /^\d{1,12}$/.test(iatRaw) ? Number(iatRaw) : Math.floor(now / 1000);
    return { email, iat };
  }
  const jwt = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) return null;
  return verifyAccessJwt(jwt, env, deps.fetch, now);
}

// Returns { id, email, role } for an active staff member, or null.
// Customer credentials (Bearer v2s.* or bearer keys) are never consulted here.
export async function authenticateStaff(req, env, opsDb, deps) {
  if (!opsDb) return null;
  const identity = await identityFromRequest(req, env, deps);
  if (!identity) return null;
  const row = await opsDb.prepare('SELECT id, email, role, active, sessions_valid_after FROM ops_staff WHERE email = ?').bind(identity.email).first();
  if (!row || row.active !== 1 || !isRole(row.role)) return null;
  if (identity.iat < Number(row.sessions_valid_after || 0)) return null; // session issued before revocation / role change
  return { id: row.id, email: row.email, role: row.role };
}
