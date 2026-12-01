// Response and audit redaction. Applied to every Operations Console JSON body.
// Secrets, tokens, signing links and raw payloads are never returned or logged.

const SECRET_KEY = /(pass(word)?|token|secret|api_?key|private_?key|signing_?(link|url)|sign_?url|payload|_hash$|hash$|authori[sz]ation|cookie|jwt|otp|mfa_?code|sessions?_?(id|key))/i;
const SECRET_VALUE = [
  /\bv2s\.[\w-]{10,}\.[\w-]{10,}/g,                    // customer session tokens
  /\bBearer\s+[\w.~+\/-]+=*/gi,                         // bearer credentials
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g,             // JWTs
  /https?:\/\/[^\s"']*(\/doc\/(sign|get|pdf)|[?&](t|token|k|key|sig)=)[^\s"']*/gi, // signing / tokenised links
  /\b(whsec|sk_live|sk_test|rk_live)_?[\w-]+/gi,        // provider secrets
];

export function redactString(value) {
  let out = String(value);
  for (const pattern of SECRET_VALUE) out = out.replace(pattern, '[redacted]');
  return out;
}

export function redact(value, depth = 0) {
  if (depth > 8) return '[redacted]';
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map(item => redact(item, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (SECRET_KEY.test(key)) continue; // drop the field entirely
      out[key] = redact(item, depth + 1);
    }
    return out;
  }
  return value;
}

// Free-text reasons are stored after redaction and trimmed to 500 characters.
export function cleanReason(reason) {
  if (typeof reason !== 'string') return '';
  return redactString(reason.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).slice(0, 500);
}
