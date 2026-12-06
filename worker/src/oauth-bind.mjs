// Phase 1 (SEC-04): bind an OAuth `state` to the browser that started the flow.
// Without this, a callback URL (code + state) produced by one person's sign-in could be opened in
// another person's browser and sign that browser into the first person's account (login CSRF).
// /start sets a random value in a host-only, HttpOnly, Secure cookie and stores only its SHA-256
// in the server-side state row; /callback must present the same cookie. Pure helpers, no I/O.
export const BIND_COOKIE = '__Host-sc_oauth';
export const BIND_MAX_AGE = 600;

// SameSite=None so Apple's cross-site form_post callback still carries it; host-only (__Host-) and HttpOnly.
export function bindCookieHeader(value) {
  return `${BIND_COOKIE}=${value}; Path=/; Max-Age=${BIND_MAX_AGE}; Secure; HttpOnly; SameSite=None`;
}
export function clearBindCookieHeader() {
  return `${BIND_COOKIE}=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=None`;
}
export function readBindCookie(cookieHeader) {
  const parts = String(cookieHeader || '').split(';');
  for (const part of parts) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() !== BIND_COOKIE) continue;
    const v = part.slice(i + 1).trim();
    return /^[\w-]{20,80}$/.test(v) ? v : '';
  }
  return '';
}
// Constant-time compare of two hex digests of equal expected length.
export function sameDigest(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
