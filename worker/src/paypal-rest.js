// PayPal REST: Smart Subscribe verification + webhooks. Fails closed if credentials are missing.
import * as D from './docs.js';
import { planOf, PLAN, isFounding, foundingCap } from './plans.js';
const DAY = 86400e3, BUFFER = 3 * DAY;
let tokCache = null; // {tok, exp}
const api = env => env.PAYPAL_API || 'https://api-m.paypal.com';
const configured = env => !!(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET && env.SUB_PLAN_ID);
async function accessToken(env) {
  if (tokCache && tokCache.exp > Date.now() + 60e3 && tokCache.id === env.PAYPAL_CLIENT_ID) return tokCache.tok;
  const r = await fetch(api(env) + '/v1/oauth2/token', { method: 'POST', headers: { Authorization: 'Basic ' + btoa(env.PAYPAL_CLIENT_ID + ':' + env.PAYPAL_CLIENT_SECRET), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
  if (!r.ok) { let e = ''; try { e = (await r.json()).error || ''; } catch {} throw new Error('paypal auth ' + r.status + ' ' + e); }
  const j = await r.json(); if (!j.access_token) throw new Error('paypal auth');
  tokCache = { tok: j.access_token, exp: Date.now() + (j.expires_in || 300) * 1000, id: env.PAYPAL_CLIENT_ID };
  return j.access_token;
}
async function getSub(env, id) {
  const r = await fetch(api(env) + '/v1/billing/subscriptions/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + await accessToken(env), 'Content-Type': 'application/json' } });
  if (r.status === 404 || r.status === 400 || r.status === 422) return null;
  if (!r.ok) throw new Error('paypal sub ' + r.status);
  return r.json();
}
const SUBID = /^I-[A-Z0-9]{8,24}$/;
// Apply the authoritative PayPal state to our record. Never changes the linked account once set.
async function sync(env, id, ps, acctHint) {
  const key = 'sub:' + id;
  const sub = (await env.PAYMENTS.get(key, 'json')) || { status: 'new', paidThrough: 0, created: new Date().toISOString(), src: 'rest' };
  const plan = planOf(env, ps.plan_id); // 'monthly' | 'yearly' | null (not one of our plans)
  if (!plan) return { sub, ok: false, why: 'plan' };
  sub.plan = plan;
  if (!sub.acct && acctHint && ps.custom_id === acctHint) sub.acct = acctHint;
  if (sub.acct && ps.custom_id !== sub.acct) return { sub, ok: false, why: 'acct' };
  const st = ps.status;
  if (isFounding(env, ps.plan_id)) { // founding offer: claim one of the capped spots the first time PayPal says ACTIVE
    if (typeof sub.founding === 'string' && sub.founding.startsWith('refused')) return { sub, ok: false, why: 'founding', reason: sub.founding.slice(8) };
    if (sub.founding !== 'yes' && st === 'ACTIVE') {
      const reason = await claimFounding(env, id, ps);
      if (reason) {
        sub.founding = 'refused:' + reason; sub.status = 'ended'; sub.paidThrough = 0; sub.valid = false; sub.ppStatus = st; sub.synced = new Date().toISOString();
        await env.PAYMENTS.put(key, JSON.stringify(sub));
        try { await cancelSub(env, id, 'Founding offer not available for this account'); sub.cancelledAtPayPal = true; await env.PAYMENTS.put(key, JSON.stringify(sub)); } catch {}
        return { sub, ok: false, why: 'founding', reason };
      }
      sub.founding = 'yes';
    }
  }
  if (st === 'ACTIVE') {
    const nb = Date.parse(ps.billing_info && ps.billing_info.next_billing_time);
    if (Number.isFinite(nb)) sub.paidThrough = Math.min(Math.max(sub.paidThrough || 0, nb + BUFFER), Date.now() + PLAN[plan].maxAhead);
    if (!sub.revoked) { sub.status = 'active'; sub.valid = true; }
  } else if (st === 'CANCELLED') { sub.status = 'cancelled'; sub.cancelledAt = sub.cancelledAt || new Date().toISOString(); } // keeps paid period
  else if (st === 'SUSPENDED' || st === 'EXPIRED') { sub.status = 'ended'; sub.paidThrough = 0; }
  if (!sub.payer_email && ps.subscriber && ps.subscriber.email_address) sub.payer_email = String(ps.subscriber.email_address).toLowerCase().slice(0, 200);
  sub.ppStatus = st; sub.synced = new Date().toISOString();
  await env.PAYMENTS.put(key, JSON.stringify(sub));
  return { sub, ok: true };
}
// ---------- Founding offer (first month free, then monthly price; capped at FOUNDING_CAP accounts) ----------
const ACCT = /^[\w-]{20,40}$/;
const foundingLock = (env, body) => env.GIFT_LOCK.get(env.GIFT_LOCK.idFromName('founding-v1')).fetch('https://lock/', { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
async function payerTag(env, email) { // keyed hash, so the stored list never contains readable emails
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.TOKEN_SECRET || 'x'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('payer-v1:' + String(email).trim().toLowerCase()));
  return [...new Uint8Array(sig)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
// Returns null when a spot was claimed (or was already this subscription's), otherwise a short reason.
async function claimFounding(env, id, ps) {
  const acct = String(ps.custom_id || '');
  if (!ACCT.test(acct) || !(await env.PAYMENTS.get('acct:' + acct))) return 'account';
  const email = ps.subscriber && ps.subscriber.email_address;
  const r = await foundingLock(env, { op: 'fclaim', acct, sub: id, payer: email ? await payerTag(env, email) : '', cap: foundingCap(env) });
  return r && r.ok ? null : String((r && r.reason) || 'full').replace(/[^a-z]/g, '').slice(0, 10) || 'full';
}
async function cancelSub(env, id, reason) {
  const r = await fetch(api(env) + '/v1/billing/subscriptions/' + encodeURIComponent(id) + '/cancel', { method: 'POST', headers: { Authorization: 'Bearer ' + await accessToken(env), 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
  if (!r.ok && r.status !== 422) throw new Error('paypal cancel ' + r.status);
}
const FOUNDING_MSG = {
  full: 'Sorry, all founding spots were just taken.',
  account: 'This account has already used the founding offer.',
  payer: 'This PayPal account has already used the founding offer.',
};
// GET /founding — public, no personal data.
export async function foundingStatus(env, h, json) {
  const cap = foundingCap(env), plan = String(env.FOUNDING_PLAN_ID || '').split(',')[0].trim();
  if (!plan || !cap || !configured(env)) return json({ ok: true, open: false, cap: 0, left: 0 }, 200, h);
  let r; try { r = await foundingLock(env, { op: 'fstatus', cap }); } catch { return json({ ok: false, error: 'Please try again.' }, 503, h); }
  return json({ ok: true, open: r.left > 0, cap, left: r.left, plan }, 200, h);
}
// POST /account/paypal-sub {subscriptionID} — called after onApprove; the browser's claim is only a hint.
export async function claimSub(req, env, h, acct, json) {
  if (!configured(env)) return json({ ok: false, error: 'Card subscriptions are being set up. Your payment is safe; Pro will be unlocked shortly, or email support@signedchange.com.' }, 503, h);
  let b; try { b = await req.json(); } catch { return json({ ok: false }, 400, h); }
  const id = String((b && b.subscriptionID) || '').trim();
  if (!SUBID.test(id)) return json({ ok: false, error: 'Invalid subscription ID.' }, 400, h);
  const prev = await env.PAYMENTS.get('sub:' + id, 'json');
  if (prev && prev.acct && prev.acct !== acct.id) return json({ ok: false, error: 'This subscription is already linked to another account.' }, 403, h);
  let ps; try { ps = await getSub(env, id); } catch (e) { return json({ ok: false, error: 'Could not reach PayPal, please try again.', code: String(e && e.message || '').slice(0, 60) }, 502, h); }
  if (!ps) return json({ ok: false, error: 'Subscription not found.' }, 404, h);
  if (ps.status === 'APPROVAL_PENDING' || ps.status === 'APPROVED') return json({ ok: false, pending: true, error: 'PayPal is still activating your subscription…' }, 409, h);
  if (!planOf(env, ps.plan_id) || ps.custom_id !== acct.id) return json({ ok: false, error: 'This subscription does not match your account.' }, 403, h);
  if (ps.status !== 'ACTIVE') return json({ ok: false, error: 'Subscription is not active.' }, 402, h);
  const r = await sync(env, id, ps, acct.id);
  if (!r.ok && r.why === 'founding') return json({ ok: false, founding: true, error: (FOUNDING_MSG[r.reason] || FOUNDING_MSG.full) + ' Your PayPal subscription was cancelled, so you will not be charged. You can still subscribe to Pro Monthly at $5/month.' }, 409, h);
  if (!r.ok || r.sub.acct !== acct.id || !(r.sub.paidThrough > Date.now()) || r.sub.revoked) return json({ ok: false, error: 'Subscription could not be verified.' }, 403, h);
  await D.grantPro(env, acct.id, { type: 'sub', ref: id });
  return json({ ok: true, pro: await D.proStatus(env, { pro: { type: 'sub', ref: id } }) }, 200, h);
}
// POST /paypal-webhook — signature verified by PayPal; state re-read from PayPal REST (never trusted from the body).
export async function webhook(req, env) {
  const ok = () => new Response('', { status: 200 });
  const raw = await req.text();
  if (raw.length > 50000) return new Response('too large', { status: 413 });
  if (!configured(env) || !env.PAYPAL_WEBHOOK_ID) return new Response('not configured', { status: 503 }); // PayPal retries later
  let ev; try { ev = JSON.parse(raw); } catch { return new Response('bad', { status: 400 }); }
  const H = n => req.headers.get(n) || '';
  try {
    const v = await fetch(api(env) + '/v1/notifications/verify-webhook-signature', { method: 'POST', headers: { Authorization: 'Bearer ' + await accessToken(env), 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_algo: H('paypal-auth-algo'), cert_url: H('paypal-cert-url'), transmission_id: H('paypal-transmission-id'), transmission_sig: H('paypal-transmission-sig'), transmission_time: H('paypal-transmission-time'), webhook_id: env.PAYPAL_WEBHOOK_ID, webhook_event: ev }) });
    const vj = v.ok ? await v.json() : {};
    if (vj.verification_status !== 'SUCCESS') return new Response('', { status: 400 });
  } catch { return new Response('', { status: 500 }); }
  const t = ev.event_type || '', res = ev.resource || {};
  if (ev.id && await env.PAYMENTS.get('wh:' + ev.id)) return ok();
  const done = async () => { if (ev.id) await env.PAYMENTS.put('wh:' + ev.id, '1', { expirationTtl: 30 * 86400 }); return ok(); };
  if (t.startsWith('PAYMENT.CAPTURE.')) { try { await captureEvent(env, t, res); } catch { return new Response('', { status: 500 }); } return done(); }
  let subId = t.startsWith('BILLING.SUBSCRIPTION.') ? res.id : res.billing_agreement_id;
  if (t === 'PAYMENT.SALE.REFUNDED' || t === 'PAYMENT.SALE.REVERSED') {
    const saleId = res.sale_id || res.parent_payment || res.id;
    subId = subId || (saleId && await env.PAYMENTS.get('sale:' + saleId));
    if (subId && SUBID.test(subId)) { const sk = 'sub:' + subId; const s = await env.PAYMENTS.get(sk, 'json'); if (s) await env.PAYMENTS.put(sk, JSON.stringify({ ...s, revoked: t, paidThrough: 0, status: 'ended' })); }
    return done();
  }
  if (!subId || !SUBID.test(subId)) return ok();
  if (t === 'PAYMENT.SALE.COMPLETED' && res.id) await env.PAYMENTS.put('sale:' + res.id, subId);
  try { const ps = await getSub(env, subId); if (ps) { const r = await sync(env, subId, ps, ps.custom_id); if (r.ok && r.sub.acct && r.sub.valid && !r.sub.revoked && r.sub.paidThrough > Date.now()) await D.grantPro(env, r.sub.acct, { type: 'sub', ref: subId }); } }
  catch { return new Response('', { status: 500 }); }
  return done();
}

// ---------- Pro Lifetime ($49 one-time) via Smart Buttons: order created AND captured server-side ----------
const ORDID = /^[A-Z0-9]{10,24}$/;
const lifeCfg = env => configured(env);
async function pp(env, method, path, body) {
  const r = await fetch(api(env) + path, { method, headers: { Authorization: 'Bearer ' + await accessToken(env), 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
// POST /account/paypal-order — server fixes amount/currency/custom_id; the browser cannot change them.
// Lifetime is no longer sold: new orders are refused unless LIFETIME_ENABLED="1". Capturing/refunding existing orders still works.
export async function createOrder(req, env, h, acct, json) {
  if (env.LIFETIME_ENABLED !== '1') return json({ ok: false, error: 'Pro Lifetime is no longer sold. Please choose Pro Monthly or Pro Yearly.' }, 410, h);
  if (!lifeCfg(env)) return json({ ok: false, error: 'Card checkout is temporarily unavailable. Please try again shortly.' }, 503, h);
  let o; try { o = await pp(env, 'POST', '/v2/checkout/orders', { intent: 'CAPTURE', purchase_units: [{ amount: { currency_code: env.CURRENCY || 'USD', value: env.PRICE || '49.00' }, custom_id: acct.id, description: 'SignedChange Pro Lifetime' }], application_context: { brand_name: 'SignedChange', shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' } }); }
  catch (e) { return json({ ok: false, error: 'Could not reach PayPal, please try again.' }, 502, h); }
  if (o.s !== 201 && o.s !== 200 || !o.j.id) return json({ ok: false, error: 'Could not start checkout, please try again.' }, 502, h);
  await env.PAYMENTS.put('ord:' + o.j.id, JSON.stringify({ acct: acct.id, created: new Date().toISOString() }), { expirationTtl: 30 * 86400 });
  return json({ ok: true, id: o.j.id }, 200, h);
}
function cap0(o) { const pu = (o.purchase_units || [])[0] || {}; return { pu, c: ((pu.payments || {}).captures || [])[0] }; }
// POST /account/paypal-capture {orderID}
export async function captureOrder(req, env, h, acct, json) {
  if (!lifeCfg(env)) return json({ ok: false, error: 'Card checkout is temporarily unavailable.' }, 503, h);
  let b; try { b = await req.json(); } catch { return json({ ok: false }, 400, h); }
  const id = String((b && b.orderID) || '').trim();
  if (!ORDID.test(id)) return json({ ok: false, error: 'Invalid order ID.' }, 400, h);
  const rec = await env.PAYMENTS.get('ord:' + id, 'json');
  if (!rec || rec.acct !== acct.id) return json({ ok: false, error: 'This order does not belong to your account.' }, 403, h);
  let o;
  try {
    o = await pp(env, 'POST', '/v2/checkout/orders/' + id + '/capture');
    if (o.s === 422 || o.s === 409 || o.s === 400) o = await pp(env, 'GET', '/v2/checkout/orders/' + id); // already captured / retry
  } catch { return json({ ok: false, error: 'Could not reach PayPal, please try again.' }, 502, h); }
  if (o.s === 404) return json({ ok: false, error: 'Order not found.' }, 404, h);
  if (o.s >= 500) return json({ ok: false, error: 'PayPal is busy, please try again.' }, 502, h);
  const { pu, c } = cap0(o.j);
  const amt = c && c.amount || {};
  if (o.j.status !== 'COMPLETED' || !c || c.status !== 'COMPLETED') return json({ ok: false, error: 'Payment was not completed.' + (o.j.status === 'APPROVED' || (c && c.status === 'PENDING') ? ' If PayPal charged you, Pro unlocks automatically once it clears.' : '') }, 402, h);
  if (amt.value !== (env.PRICE || '49.00') || amt.currency_code !== (env.CURRENCY || 'USD') || (pu.custom_id || c.custom_id) !== acct.id) return json({ ok: false, error: 'This payment does not match your account.' }, 403, h);
  if (!ORDID.test(c.id)) return json({ ok: false, error: 'Payment could not be verified.' }, 403, h);
  const key = 'txn:' + c.id, prev = await env.PAYMENTS.get(key, 'json');
  if (prev && prev.acct && prev.acct !== acct.id) return json({ ok: false, error: 'This payment is already linked to another account.' }, 403, h);
  if (prev && prev.revoked) return json({ ok: false, error: 'This payment was refunded.' }, 403, h);
  if (!prev) await env.PAYMENTS.put(key, JSON.stringify({ payer_email: ((o.j.payer || {}).email_address || '').toLowerCase(), date: new Date().toISOString(), acct: acct.id, order: id, src: 'rest' }));
  await env.PAYMENTS.put('ord:' + id, JSON.stringify({ ...rec, capture: c.id }), { expirationTtl: 400 * 86400 });
  await D.grantPro(env, acct.id, { type: 'life', ref: c.id });
  return json({ ok: true, pro: await D.proStatus(env, { pro: { type: 'life', ref: c.id } }) }, 200, h);
}
// Webhook helper: refunds / reversals of a lifetime capture revoke it.
export async function captureEvent(env, t, res) {
  let capId = null;
  if (t === 'PAYMENT.CAPTURE.COMPLETED') { // buyer closed the page before we confirmed: verify via REST and grant
    const oid = res.supplementary_data && res.supplementary_data.related_ids && res.supplementary_data.related_ids.order_id;
    if (!oid || !ORDID.test(oid)) return;
    const rec = await env.PAYMENTS.get('ord:' + oid, 'json'); if (!rec) return;
    const o = await pp(env, 'GET', '/v2/checkout/orders/' + oid); if (o.s >= 500) throw new Error('pp');
    const { pu, c } = cap0(o.j), amt = (c && c.amount) || {};
    if (o.j.status !== 'COMPLETED' || !c || c.status !== 'COMPLETED' || !ORDID.test(c.id) || amt.value !== (env.PRICE || '49.00') || amt.currency_code !== (env.CURRENCY || 'USD') || (pu.custom_id || c.custom_id) !== rec.acct) return;
    const k = 'txn:' + c.id, prev = await env.PAYMENTS.get(k, 'json');
    if (prev && (prev.revoked || (prev.acct && prev.acct !== rec.acct))) return;
    if (!prev) await env.PAYMENTS.put(k, JSON.stringify({ payer_email: ((o.j.payer || {}).email_address || '').toLowerCase(), date: new Date().toISOString(), acct: rec.acct, order: oid, src: 'webhook' }));
    await D.grantPro(env, rec.acct, { type: 'life', ref: c.id }); return;
  }
  if (t === 'PAYMENT.CAPTURE.REFUNDED') { const up = (res.links || []).find(l => l.rel === 'up'); capId = up && String(up.href).split('/').pop(); }
  else if (t === 'PAYMENT.CAPTURE.REVERSED') capId = res.id;
  if (!capId || !ORDID.test(capId)) return;
  const k = 'txn:' + capId, rec = await env.PAYMENTS.get(k, 'json');
  if (rec && !rec.sub) await env.PAYMENTS.put(k, JSON.stringify({ ...rec, revoked: t }));
}
