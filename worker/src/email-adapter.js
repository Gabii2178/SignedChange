// One mail adapter for every SignedChange email (account, invitation, notification).
// Transports: "fake" (local tests only) and "resend" (real provider). Nothing else sends mail.
// Security rules enforced here, not by callers:
//  - The Resend key is read only from env.RESEND_API_KEY. It is never logged, returned, or stored.
//  - Real sending needs RESEND_API_KEY *and* MAIL_SEND_ENABLED="true", so a key alone cannot surprise a real inbox.
//  - The fake transport runs only on a local test host and never when ENVIRONMENT is preview or production.
//  - Provider response bodies are discarded; callers get a short error code only.
//  - One recipient per message; subject and recipient are checked for header injection.
export const SENDER = 'SignedChange <support@signedchange.com>';
export const REPLY_TO = 'support@signedchange.com';
export const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 8000;
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[a-z]{2,24}$/i;
const enc = new TextEncoder();

export function recipientOk(value) {
  const s = String(value == null ? '' : value);
  return s.length <= 254 && !/[\r\n\0]/.test(s) && EMAIL.test(s.trim());
}
async function sha(s) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
function deploymentName(env) {
  return String((env && (env.ENVIRONMENT || env.SC_ENV)) || '').trim().toLowerCase();
}
function testHost(req) {
  try { const host = new URL(req.url).hostname; return host === 'w' || host === '127.0.0.1' || host === 'localhost'; } catch { return false; }
}
export function fakeAllowed(env, req) {
  if (!env || env.MAIL_TRANSPORT !== 'fake' || !req || !testHost(req)) return false;
  const name = deploymentName(env);
  return name !== 'preview' && name !== 'production' && name !== 'prod';
}
export function liveAllowed(env) {
  return !!(env && typeof env.RESEND_API_KEY === 'string' && env.RESEND_API_KEY.length > 0 && env.MAIL_SEND_ENABLED === 'true');
}
// Which transport would carry a message. "none" means nothing is sent.
export function mailTransport(env, req) {
  if (fakeAllowed(env, req)) return 'fake';
  if (liveAllowed(env)) return 'resend';
  return 'none';
}
// Map a provider HTTP status to a stable, non-sensitive error code.
export function classifyStatus(status) {
  if (status === 200 || status === 201 || status === 202) return null;
  if (status === 400 || status === 422) return 'rejected';
  if (status === 401 || status === 403) return 'provider-auth';
  if (status === 409) return 'duplicate';
  if (status === 429) return 'rate-limited';
  if (status >= 500) return 'provider-error';
  return 'provider-error';
}
const RETRYABLE = new Set(['rate-limited', 'provider-error', 'timeout', 'network']);

function cleanSubject(s) { return String(s || '').replace(/[\r\n\0]+/g, ' ').trim().slice(0, 200); }

/**
 * Send one message.
 * msg: { to, subject, html, text, kind, idempotencyKey, fakeRecord }
 * opts: { req, fetch } — fetch is injectable for tests; defaults to global fetch.
 * Returns { ok, transport, error?, retryable?, duplicate?, id? }. Never includes the key or provider body.
 */
export async function sendMail(env, msg, opts = {}) {
  const to = String((msg && msg.to) || '').trim().toLowerCase();
  if (!recipientOk(to)) return { ok: false, transport: 'none', error: 'invalid-recipient', retryable: false };
  const subject = cleanSubject(msg.subject);
  if (!subject || !msg.text) return { ok: false, transport: 'none', error: 'invalid-message', retryable: false };
  const transport = mailTransport(env, opts.req);
  if (transport === 'none') {
    const error = env && env.RESEND_API_KEY ? 'sending-disabled' : 'not-configured';
    return { ok: false, transport: 'none', error, retryable: false };
  }
  const kind = String(msg.kind || 'mail').replace(/[^a-z0-9.-]/gi, '').slice(0, 40) || 'mail';
  const idem = msg.idempotencyKey ? 'sc-' + kind + '-' + (await sha('idem-v1:' + msg.idempotencyKey)).slice(0, 48) : '';
  const ledger = idem && env.PAYMENTS ? 'mailsent:' + idem : '';
  if (ledger) {
    const prior = await env.PAYMENTS.get(ledger, 'json');
    if (prior && prior.ok) return { ok: true, transport: prior.transport, duplicate: true };
  }
  let result;
  if (transport === 'fake') {
    if (env.MAIL_FAIL === '1') result = { ok: false, transport: 'fake', error: 'delivery-failed', retryable: true };
    else {
      const record = { to, subject, kind, from: SENDER, replyTo: REPLY_TO, hasHtml: !!msg.html, at: new Date().toISOString(), ...(msg.fakeRecord || {}) };
      const key = (msg.fakeKey || ('mail:' + kind + ':' + (idem || await sha('fake:' + to + subject + record.at)).slice(0, 64)));
      await env.PAYMENTS.put(key, JSON.stringify(record), { expirationTtl: 86400 });
      result = { ok: true, transport: 'fake' };
    }
  } else {
    const f = opts.fetch || fetch;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const headers = { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' };
      if (idem) headers['Idempotency-Key'] = idem;
      const body = { from: SENDER, to: [to], reply_to: REPLY_TO, subject, text: String(msg.text) };
      if (msg.html) body.html = String(msg.html);
      body.tags = [{ name: 'category', value: kind.replace(/\./g, '_') }];
      const r = await f(RESEND_URL, { method: 'POST', redirect: 'manual', signal: ctl.signal, headers, body: JSON.stringify(body) });
      const error = classifyStatus(r.status);
      let id;
      try { const raw = await r.text(); if (!error) { const j = JSON.parse(raw); if (j && typeof j.id === 'string' && /^[\w-]{1,80}$/.test(j.id)) id = j.id; } } catch { /* discard provider body */ }
      result = error ? { ok: false, transport: 'resend', error, retryable: RETRYABLE.has(error) } : { ok: true, transport: 'resend', id };
    } catch (e) {
      const error = e && e.name === 'AbortError' ? 'timeout' : 'network';
      result = { ok: false, transport: 'resend', error, retryable: true };
    } finally { clearTimeout(timer); }
  }
  if (ledger && result.ok) await env.PAYMENTS.put(ledger, JSON.stringify({ ok: true, transport: result.transport, kind, at: new Date().toISOString() }), { expirationTtl: 7 * 86400 });
  return result;
}
