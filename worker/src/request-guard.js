// Phase 1 SEC-28 (Minibot 3): CSRF guard for unauthenticated, state-changing POSTs
// (/account/new, /account/register, /account/forgot).
// A browser can send a cross-site "simple" POST (text/plain, form-urlencoded, multipart) without a
// CORS preflight; the Worker acted on it. This guard refuses such requests before any work is done.
//
// Allowed origins mirror the existing checks rather than inventing a new list:
//  - env.SITE_ORIGIN exactly as configured: the same value cors() in index.js trusts (on the
//    preview this is the preview origin, enforced by preview/check-preview-env.mjs);
//  - env.OAUTH_ALLOWED_ORIGINS (comma-separated, https only): the extra-origin list oauth.js
//    allowedOrigins() already uses for preview origins that are not SITE_ORIGIN;
//  - no Origin header at all (non-browser clients, same as the existing checks). "Origin: null"
//    (sandboxed frames, file:, data:) is NOT the same as absent and is refused.
// Body must be declared application/json (the site's api() helper always sends it); the only
// exception is a request with neither a body nor a Content-Type. Rejections
// are generic and identical for every route: no echo of the origin, content type or body.

function originOf(value, httpsOnly) {
  try {
    const u = new URL(String(value || '').trim());
    if (u.protocol !== 'https:' && (httpsOnly || u.protocol !== 'http:')) return '';
    return u.origin;
  } catch { return ''; }
}
export function allowedOrigins(env) {
  const out = new Set();
  const site = originOf(env && env.SITE_ORIGIN, false);
  if (site) out.add(site);
  String((env && env.OAUTH_ALLOWED_ORIGINS) || '').split(',').forEach(v => { const o = originOf(v, true); if (o) out.add(o); });
  return out;
}
export function isJsonType(req) {
  const type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  return type === 'application/json';
}
// A POST with no body and no Content-Type (e.g. a bare /account/new) carries nothing to forge; a
// browser sending it cross-site still includes its foreign Origin, which the check above refuses.
function emptyBody(req) {
  const len = req.headers.get('Content-Length');
  return len === '0' || (len === null && req.body === null);
}
// Returns null when the request may proceed, or a generic 403/415 Response.
export function guardUnauthPost(req, env, h) {
  const origin = req.headers.get('Origin');
  if (origin !== null && !allowedOrigins(env).has(origin))
    return new Response(JSON.stringify({ ok: false, error: 'Request rejected.' }), { status: 403, headers: h });
  if (!isJsonType(req) && !(req.headers.get('Content-Type') === null && emptyBody(req)))
    return new Response(JSON.stringify({ ok: false, error: 'Unsupported request.' }), { status: 415, headers: h });
  return null;
}
export const CSRF_GUARDED_ROUTES = Object.freeze(['/account/new', '/account/register', '/account/forgot']);

// DEF-1 (routing-level guard; the handlers in accounts.js read b.email / b.token without a null
// check): a JSON body of literally `null` made them throw, and SEC-08 turned that into a 500.
// Refuse it up front with a generic 400. Other bodies are left to the handlers unchanged.
export const NULL_BODY_GUARDED_ROUTES = Object.freeze(['/account/login', '/account/register', '/account/forgot', '/account/reset', '/account/verify', '/account/claim']);
export async function guardNullBody(req, h) {
  let text = '';
  try { text = await req.clone().text(); } catch { return null; }
  if (text.trim() !== 'null') return null;
  return new Response(JSON.stringify({ ok: false, error: 'Bad request.' }), { status: 400, headers: h });
}
