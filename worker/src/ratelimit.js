// Phase 1 (Minibot 3, RL-xx): rate-limit helpers. No new bindings or infrastructure.
//
// Two tiers:
//  1. In-memory, per isolate (the existing first line of defence, moved here from index.js).
//     Cheap, no I/O, absorbs bursts. Weak against distributed abuse because every isolate
//     and colo keeps its own counts.
//  2. Shared, through the EXISTING GIFT_LOCK Durable Object counter ops ('use'/'unuse'), already
//     used for the new-account and invitation caps. Used only for low-volume, high-value keys
//     (login failures and password-reset requests per email), so it adds at most two DO calls
//     to those two routes and nothing anywhere else.
//
// Never logs or stores raw emails, passwords, tokens or signing links: shared keys use a
// one-way hash of the normalised email, and failures log only a fixed tag.

// ---------- key normalisation ----------
// IPv6 clients usually control a whole /64, so per-address buckets are trivially rotated.
// Bucket IPv6 by /64; IPv4-mapped IPv6 collapses to the IPv4 address.
export function clientKey(ip) {
  const s = String(ip || '').trim().toLowerCase();
  if (!s) return 'local';
  if (!s.includes(':')) return s;
  const groups = expandV6(s);
  if (!groups) return s;
  if (groups.slice(0, 5).every(g => g === '0') && groups[5] === 'ffff') { // IPv4-mapped
    const a = parseInt(groups[6], 16), b = parseInt(groups[7], 16);
    return [a >> 8, a & 255, b >> 8, b & 255].join('.');
  }
  return 'v6:' + groups.slice(0, 4).join(':') + '::/64';
}
function expandV6(s) {
  if (!/^[0-9a-f:.]+$/.test(s) || (s.match(/::/g) || []).length > 1) return null;
  let tail = [];
  let str = s;
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(str);
  if (v4) { const b = v4.slice(1).map(Number); tail = [((b[0] << 8) | b[1]).toString(16), ((b[2] << 8) | b[3]).toString(16)]; str = str.slice(0, v4.index) + '0:0'; }
  const [head, rest] = str.includes('::') ? str.split('::') : [str, null];
  const h = head ? head.split(':') : [];
  const r = rest != null ? (rest ? rest.split(':') : []) : [];
  let all;
  if (rest == null) all = h; else { const fill = 8 - h.length - r.length; if (fill < 0) return null; all = [...h, ...Array(fill).fill('0'), ...r]; }
  if (all.length !== 8 || all.some(g => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  if (tail.length) { all[6] = tail[0]; all[7] = tail[1]; }
  return all.map(g => g.replace(/^0+(?=.)/, ''));
}
// Limiter keys look like "<prefix>:<ip or account id>". Account ids never contain ':', so a
// suffix with colons is an IPv6 address and gets the /64 treatment.
export function normaliseKey(key) {
  const k = String(key);
  const i = k.indexOf(':');
  if (i < 0) return clientKey(k);
  const rest = k.slice(i + 1);
  return rest.includes(':') || rest === '' ? k.slice(0, i + 1) + clientKey(rest) : k;
}

// ---------- tier 1: in-memory fixed window ----------
export function createLimiter({ maxKeys = 5000 } = {}) {
  const hits = new Map(); // key -> { n, t, w, lim }
  // Replaces the old "hits.clear()" on overflow, which let anyone who could spray >5000 fresh
  // keys (e.g. IPv6 rotation) wipe every bucket, including their own blocked one.
  function evict(now) {
    for (const [k, v] of hits) if (now - v.t > v.w) hits.delete(k);
    if (hits.size <= maxKeys) return;
    const target = Math.floor(maxKeys * 0.9);
    for (const [k, v] of hits) { if (hits.size <= target) break; if (v.n <= v.lim) hits.delete(k); } // blocked buckets survive
    for (const k of hits.keys()) { if (hits.size <= target) break; hits.delete(k); }
  }
  return {
    // Count this request; true when it is over the limit.
    hit(key, limit = 20, windowMs = 60000) {
      const k = normaliseKey(key);
      const now = Date.now();
      const h = hits.get(k);
      if (!h || now - h.t > h.w) {
        hits.set(k, { n: 1, t: now, w: windowMs, lim: limit });
        if (hits.size > maxKeys) evict(now);
        return 1 > limit;
      }
      h.n++; h.lim = limit;
      return h.n > limit;
    },
    // Peek without counting (used before an auth lookup).
    over(key, limit, windowMs = 60000) {
      const h = hits.get(normaliseKey(key));
      return !!h && Date.now() - h.t <= windowMs && h.n >= limit;
    },
    // Seconds until the bucket resets (Retry-After), at least 1.
    retryAfter(key, windowMs = 60000) {
      const h = hits.get(normaliseKey(key));
      return Math.max(1, Math.ceil(((h ? h.t : Date.now()) + (h ? h.w : windowMs) - Date.now()) / 1000));
    },
    size: () => hits.size,
    _reset: () => hits.clear(),
  };
}

// ---------- tier 2: shared counters on the existing GIFT_LOCK DO ----------
export const LOGIN_LIMITS = Object.freeze({ attemptsPerEmail: 10, windowMs: 15 * 60 * 1000 });
export const FORGOT_LIMITS = Object.freeze({ perEmail: 3, windowMs: 60 * 60 * 1000 });

const enc = new TextEncoder();
async function emailTag(email) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('rl-email-v1:' + email)));
  return [...d.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function sharedAvailable(env) {
  return !!(env && env.GIFT_LOCK && typeof env.GIFT_LOCK.idFromName === 'function' && env.SC_TEST_FAULT !== 'rl-shared-down');
}
// Returns { ok, n } from the DO, or null when the DO cannot be reached (caller falls back).
export async function sharedOp(env, name, body) {
  if (!sharedAvailable(env)) return null;
  try {
    const stub = env.GIFT_LOCK.get(env.GIFT_LOCK.idFromName(name));
    const r = await (await stub.fetch('https://lock/', { method: 'POST', body: JSON.stringify(body) })).json();
    return r && typeof r.ok === 'boolean' ? r : null;
  } catch { return null; }
}
const fallback = createLimiter({ maxKeys: 2000 });
export function _resetFallback() { fallback._reset(); }

function windowOf(windowMs, now = Date.now()) {
  const bucket = Math.floor(now / windowMs);
  return { bucket, retry: Math.max(1, Math.ceil(((bucket + 1) * windowMs - now) / 1000)) };
}
async function emailFrom(req) {
  try {
    const b = await req.clone().json();
    const e = String((b && b.email) || '').trim().toLowerCase();
    return e && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : '';
  } catch { return ''; }
}
function limited(h, retry, message) {
  return new Response(JSON.stringify({ ok: false, error: message || 'Too many attempts, wait a while and try again.' }), { status: 429, headers: { ...h, 'Retry-After': String(retry) } });
}
// Reserve one slot (atomic in the DO); null result means the DO is unreachable.
async function reserve(env, name, limit, windowMs) {
  const r = await sharedOp(env, name, { op: 'use', limit });
  if (r) return { ok: r.ok, shared: true };
  console.warn('sc-ratelimit-shared-unavailable');
  return { ok: !fallback.hit(name, limit, windowMs), shared: false };
}

// Per-email login throttle. Every attempt reserves a slot BEFORE the password check, so parallel
// guesses cannot overshoot. Only a successful login (200) gives the slot back; wrong passwords
// (401) and "email-unverified" answers (403, which re-send a confirmation email) keep it. The
// count is per email whether or not the account exists, so the 429 reveals nothing.
export async function guardLogin(req, env, h, handler) {
  const email = await emailFrom(req);
  if (!email) return handler(); // malformed: the handler rejects it; per-IP limits still apply
  const { bucket, retry } = windowOf(LOGIN_LIMITS.windowMs);
  const name = `rl:login:${await emailTag(email)}:${bucket}`;
  const r = await reserve(env, name, LOGIN_LIMITS.attemptsPerEmail, LOGIN_LIMITS.windowMs);
  if (!r.ok) return limited(h, retry);
  const res = await handler();
  if (res.status === 200) { if (r.shared) await sharedOp(env, name, { op: 'unuse' }); }
  return res;
}
// Per-email password-reset request cap (each request mints a token and sends mail). Counted for
// any email, existing or not, so the 429 does not reveal whether an account exists.
export async function guardForgot(req, env, h, handler) {
  const email = await emailFrom(req);
  if (!email) return handler();
  const { bucket, retry } = windowOf(FORGOT_LIMITS.windowMs);
  const name = `rl:forgot:${await emailTag(email)}:${bucket}`;
  const r = await reserve(env, name, FORGOT_LIMITS.perEmail, FORGOT_LIMITS.windowMs);
  if (!r.ok) return limited(h, retry);
  return handler();
}
