import { BillingError } from './errors.js';

const enc = new TextEncoder();
const dec = new TextDecoder();

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function safeEq(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function createFakeAdapter({ secret = 'phase2-fake-secret' } = {}) {
  const payments = new Map();
  const subscriptions = new Map();
  const adapter = {
    name: 'fake',
    failFetch: false,
    async createCheckout({ session }) {
      return { providerRef: 'ref_' + session.id, clientToken: 'tok_' + session.id };
    },
    seedPayment(payment) {
      payments.set(payment.id, { ...payment });
    },
    seedSubscription(subscription) {
      subscriptions.set(subscription.id, { ...subscription });
    },
    async fetchPayment({ providerPaymentId }) {
      if (adapter.failFetch) throw new BillingError('provider-down', 'provider down');
      return payments.has(providerPaymentId) ? { ...payments.get(providerPaymentId) } : null;
    },
    async fetchSubscription({ providerSubscriptionId }) {
      if (adapter.failFetch) throw new BillingError('provider-down', 'provider down');
      return subscriptions.has(providerSubscriptionId) ? { ...subscriptions.get(providerSubscriptionId) } : null;
    },
    async verifyWebhook({ rawBody, headers, now }) {
      const header = headers.get('X-SC-Signature') || '';
      const match = /^t=(\d+),v1=([0-9a-f]+)$/.exec(header);
      if (!match) throw new BillingError('bad-signature', 'missing signature');
      const stamp = Number(match[1]);
      const nowSec = Math.floor(now / 1000);
      if (!Number.isFinite(stamp) || stamp > nowSec + 60 || nowSec - stamp > 300) throw new BillingError('stale-timestamp', 'stale timestamp');
      const text = dec.decode(rawBody);
      const expected = await hmacHex(secret, stamp + '.' + text);
      if (!safeEq(expected, match[2])) throw new BillingError('bad-signature', 'bad signature');
      let body;
      try { body = JSON.parse(text); } catch { throw new BillingError('rejected', 'malformed'); }
      if (!body || typeof body.eventId !== 'string' || typeof body.type !== 'string') throw new BillingError('rejected', 'malformed');
      return body;
    },
    async sign(event, atMs) {
      const text = JSON.stringify(event);
      const rawBody = enc.encode(text);
      const stamp = Math.floor(atMs / 1000);
      const v1 = await hmacHex(secret, stamp + '.' + text);
      return { rawBody, headers: new Headers({ 'X-SC-Signature': `t=${stamp},v1=${v1}` }) };
    },
  };
  return adapter;
}
