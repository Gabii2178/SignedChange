import { BillingError, crash } from './errors.js';
import { addMoney, cmpMoney, getOffer, subMoney } from './offers.js';
import { casReceipt, LEASE_MS, putReceipt } from './receipt.js';
import { withTx } from './store.js';

const PROVIDER = 'fake';

function rand() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function iso(ms) {
  return new Date(ms).toISOString();
}

async function appendAudit(tx, entry) {
  const meta = (await tx.get('auditMeta')) || { schema: 1, next: 1 };
  const seq = meta.next;
  tx.put('audit:' + String(seq).padStart(8, '0'), { schema: 1, seq, ...entry });
  tx.put('auditMeta', { schema: 1, next: seq + 1 });
  return seq;
}

function blankPayment(fields) {
  return {
    schema: 1,
    provider: PROVIDER,
    providerPaymentId: fields.providerPaymentId,
    accountId: fields.accountId,
    sessionAccountId: fields.sessionAccountId,
    providerAccountId: fields.providerAccountId,
    sessionId: fields.sessionId,
    subscriptionId: fields.subscriptionId || null,
    amount: fields.amount,
    currency: fields.currency,
    status: fields.status,
    baseStatus: fields.baseStatus || fields.status,
    linkageError: fields.linkageError || null,
    refundedAmount: '0.00',
    acceptedRefundIds: [],
    openDisputeIds: [],
    wonDisputeIds: [],
    lostDisputeIds: [],
    chargedBack: false,
    appliedCaseEventIds: [],
    createdAt: fields.at,
    updatedAt: fields.at,
  };
}

function aggregate(payment) {
  if (payment.linkageError && payment.baseStatus === 'captured-unlinked' && cmpMoney(payment.refundedAmount, payment.amount) < 0) return 'captured-unlinked';
  if (cmpMoney(payment.refundedAmount, payment.amount) === 0 && cmpMoney(payment.amount, '0.00') > 0) return 'refunded';
  if (payment.openDisputeIds.length) return 'disputed';
  if (payment.chargedBack) return 'charged-back';
  if (payment.lostDisputeIds.length) return 'dispute-lost';
  if (cmpMoney(payment.refundedAmount, '0.00') > 0) return 'partially-refunded';
  if (payment.baseStatus === 'failed') return 'failed';
  return 'succeeded';
}

async function loadSession(store, accountId, sessionId) {
  return store.read('acct:' + accountId, 'sess:' + sessionId);
}

export async function createSession(store, { accountId, offerCode, now = Date.now() }) {
  const offer = getOffer(offerCode);
  if (!offer) throw new BillingError('bad-offer', 'unknown offer');
  return withTx(store, 'acct:' + accountId, async tx => {
    const index = (await tx.get('sessions')) || { schema: 1, ids: [] };
    for (const id of index.ids) {
      const existing = await tx.get('sess:' + id);
      if (existing && existing.offerCode === offerCode && (existing.status === 'open' || existing.status === 'pending') && Date.parse(existing.expiresAt) > now) return existing;
    }
    const session = {
      schema: 1,
      id: rand(),
      accountId,
      offerCode,
      amount: offer.amount,
      currency: offer.currency,
      provider: PROVIDER,
      status: 'open',
      createdAt: iso(now),
      expiresAt: iso(now + 30 * 60 * 1000),
      providerRef: null,
      attentionReason: null,
    };
    tx.put('sess:' + session.id, session);
    index.ids.push(session.id);
    tx.put('sessions', index);
    return session;
  }).then(async session => {
    await withTx(store, 'sessmap:' + session.id, async tx => { tx.put('owner', { schema: 1, accountId: session.accountId }); });
    return session;
  });
}

export async function markPending(store, session, providerRef, now = Date.now()) {
  return withTx(store, 'acct:' + session.accountId, async tx => {
    const current = await tx.get('sess:' + session.id);
    if (!current) throw new BillingError('not-found', 'session');
    current.status = 'pending';
    current.providerRef = providerRef;
    current.updatedAt = iso(now);
    tx.put('sess:' + session.id, current);
    return current;
  });
}

async function setSession(store, accountId, sessionId, patch) {
  return withTx(store, 'acct:' + accountId, async tx => {
    const current = await tx.get('sess:' + sessionId);
    if (!current) return null;
    const next = { ...current, ...patch };
    tx.put('sess:' + sessionId, next);
    return next;
  });
}

async function recordReject(store, payloadHash, code, now) {
  return withTx(store, 'reject:' + payloadHash, async tx => {
    const prior = await tx.get('notice');
    const row = prior || { schema: 1, payloadHash, code, count: 0, firstSeen: iso(now), lastSeen: iso(now) };
    row.count += 1;
    row.lastSeen = iso(now);
    row.code = code;
    tx.put('notice', row);
    return row;
  });
}

async function claimReceipt(store, eventId, attemptId, payloadHash, now) {
  const tx = await store.begin('event:' + PROVIDER + ':' + eventId);
  try {
    const existing = await tx.get('receipt');
    if (!existing) {
      const receipt = {
        schema: 1, provider: PROVIDER, eventId, payloadHash,
        state: 'processing', stage: 'claimed', attemptId,
        leaseUntil: now + LEASE_MS, sessionId: null, paymentId: null,
        receivedAt: iso(now), resultState: null,
      };
      tx.put('receipt', receipt);
      await tx.commit();
      return { mode: 'run', attemptId, stage: 'claimed', created: true };
    }
    if (existing.state !== 'processing' || existing.stage === 'final') {
      await tx.abort();
      return { mode: 'duplicate', attemptId: existing.attemptId, stage: existing.stage };
    }
    if (existing.leaseUntil > now && existing.attemptId !== attemptId) {
      await tx.abort();
      return { mode: 'in-progress', attemptId: existing.attemptId, stage: existing.stage };
    }
    if (existing.attemptId === attemptId && existing.leaseUntil > now) {
      await tx.abort();
      return { mode: 'run', attemptId, stage: existing.stage, created: false };
    }
    const next = { ...existing, attemptId, leaseUntil: now + LEASE_MS };
    tx.put('receipt', next);
    await tx.commit();
    return { mode: 'run', attemptId, stage: existing.stage, created: false, tookOver: true };
  } catch (error) {
    try { await tx.abort(); } catch { /* settled */ }
    throw error;
  }
}

function resultOf(code, eventId, extra = {}) {
  return { ok: code === 'accepted' || code === 'ignored' || code === 'duplicate', code, eventId, receiptKey: eventId ? 'event:' + PROVIDER + ':' + eventId : null, payloadHash: extra.payloadHash || null, grantCount: extra.grantCount || 0, linkageError: extra.linkageError || null };
}

async function readPayment(store, paymentId) {
  return store.read('pay:' + PROVIDER + ':' + paymentId, 'payment');
}

async function writePayment(store, paymentId, mutate) {
  return withTx(store, 'pay:' + PROVIDER + ':' + paymentId, async tx => {
    const current = await tx.get('payment');
    const next = await mutate(current, tx);
    if (next) tx.put('payment', next);
    return next || current;
  });
}

function freshPayment({ paymentId, session, fetched, at, status, linkageError, baseStatus }) {
  const accountsMatch = fetched.accountId === session.accountId;
  return blankPayment({
    providerPaymentId: paymentId,
    accountId: accountsMatch ? session.accountId : null,
    sessionAccountId: session.accountId,
    providerAccountId: fetched.accountId,
    sessionId: session.id,
    subscriptionId: fetched.subscriptionId || null,
    amount: fetched.amount,
    currency: fetched.currency,
    status,
    baseStatus: baseStatus || status,
    linkageError,
    at,
  });
}

async function ensureNotice(store, paymentId, notice) {
  return withTx(store, 'recon:' + PROVIDER + ':' + paymentId, async tx => {
    const items = (await tx.get('notices')) || { schema: 1, items: [] };
    if (!items.items.some(item => item.linkageError === notice.linkageError && item.ref === notice.ref)) items.items.push(notice);
    tx.put('notices', items);
  });
}

async function addException(tx, accountId, providerPaymentId, linkageError, at) {
  const index = (await tx.get('exindex')) || { schema: 1, accountId, items: [] };
  if (!index.items.some(item => item.providerPaymentId === providerPaymentId && item.linkageError === linkageError)) {
    index.items.push({ providerPaymentId, linkageError, addedAt: at });
    tx.put('exindex', index);
  }
}

async function grantEntitlement(tx, { accountId, source, sourceId, offerCode, activeUntil, eventId, at, reason }) {
  const appliedKey = 'applied:' + eventId;
  if (await tx.get(appliedKey)) return 0;
  const entKey = 'ent:' + source + ':' + sourceId;
  const existing = await tx.get(entKey);
  if (existing) {
    tx.put(appliedKey, { schema: 1, at, duplicate: true });
    return 0;
  }
  const row = {
    schema: 1, accountId, source, sourceId, offerCode, activeUntil,
    revokedAt: null, reason: null, disputePaymentId: null,
    reinstatedAt: null, reinstatedByEventId: null, updatedAt: at,
  };
  tx.put(entKey, row);
  const index = (await tx.get('entindex')) || { schema: 1, accountId, items: [] };
  index.items.push({ source, sourceId, addedAt: at });
  tx.put('entindex', index);
  tx.put(appliedKey, { schema: 1, at });
  await appendAudit(tx, { at, accountId, action: 'grant', source, sourceId, reason: reason || 'grant', eventId });
  return 1;
}

async function applyRefundEffect(tx, { accountId, payment, refundId, eventId, at, completed }) {
  const key = 'effect:' + PROVIDER + ':refund:' + refundId;
  if (await tx.get(key)) return { grantCount: 0, matched: true };
  let revokeAppended = false;
  let priorReason = null;
  if (completed) {
    const source = payment.subscriptionId ? 'subscription' : 'payment';
    const sourceId = payment.subscriptionId || payment.providerPaymentId;
    const entKey = 'ent:' + source + ':' + sourceId;
    const ent = await tx.get(entKey);
    const reason = payment.subscriptionId ? 'initial-payment-refunded' : 'payment-refunded';
    if (ent) {
      priorReason = ent.reason || null;
      if (!ent.revokedAt) {
        ent.revokedAt = at;
        revokeAppended = true;
        await appendAudit(tx, { at, accountId, action: 'revoke', source, sourceId, reason, eventId });
      }
      ent.reason = reason;
      ent.updatedAt = at;
      tx.put(entKey, ent);
    }
  }
  tx.put(key, {
    schema: 1, provider: PROVIDER, providerPaymentId: payment.providerPaymentId, providerRefundId: refundId,
    eventId, kind: 'refund', amount: payment.refundedAmount, completesPayment: completed,
    priorReason, revokeAppended, reinstate: false, observedRevokedAt: completed ? at : null,
    observedReason: completed ? (payment.subscriptionId ? 'initial-payment-refunded' : 'payment-refunded') : null, at,
  });
  return { grantCount: 0, matched: false };
}

function canReinstate(ent, payment) {
  return !!(ent && ent.revokedAt && ent.reason === 'dispute-open' && ent.disputePaymentId === payment.providerPaymentId && cmpMoney(payment.refundedAmount, '0.00') === 0);
}

async function applyDisputeEffect(tx, { accountId, payment, dispute, eventId, at, kind, policy }) {
  const key = 'effect:' + PROVIDER + ':dispute:' + dispute.providerCaseEventId;
  if (await tx.get(key)) return { matched: true };
  const source = payment.subscriptionId ? 'subscription' : 'payment';
  const sourceId = payment.subscriptionId || payment.providerPaymentId;
  const entKey = 'ent:' + source + ':' + sourceId;
  const ent = await tx.get(entKey);
  const record = {
    schema: 1, provider: PROVIDER, providerPaymentId: payment.providerPaymentId,
    providerDisputeId: dispute.providerDisputeId, providerCaseEventId: dispute.providerCaseEventId,
    eventId, kind, policy: policy || null, reinstate: false, revokeAppended: false,
    observedRevokedAt: ent ? ent.revokedAt : null, observedReason: ent ? ent.reason : null, at,
  };
  if (kind === 'dispute-open' && ent) {
    await appendAudit(tx, { at, accountId, action: 'dispute-open', source, sourceId, reason: policy, effect: policy, eventId });
    if (policy === 'revoke' && !ent.revokedAt) {
      ent.revokedAt = at;
      ent.reason = 'dispute-open';
      ent.disputePaymentId = payment.providerPaymentId;
      record.revokeAppended = true;
      await appendAudit(tx, { at, accountId, action: 'revoke', source, sourceId, reason: 'dispute-open', eventId });
    }
    ent.updatedAt = at;
    tx.put(entKey, ent);
  }
  if (kind === 'dispute-win' && ent) {
    await appendAudit(tx, { at, accountId, action: 'dispute-close', source, sourceId, reason: 'won', outcome: 'won', eventId });
    if (canReinstate(ent, payment)) {
      record.priorRevokedAt = ent.revokedAt;
      record.reinstate = true;
      ent.revokedAt = null;
      ent.reason = null;
      ent.reinstatedAt = at;
      ent.reinstatedByEventId = eventId;
      await appendAudit(tx, { at, accountId, action: 'reinstate', source, sourceId, reason: 'dispute-open', priorRevokedAt: record.priorRevokedAt, eventId });
    } else if (cmpMoney(payment.refundedAmount, '0.00') > 0 || (ent.reason && ent.reason !== 'dispute-open')) {
      await appendAudit(tx, { at, accountId, action: 'noop', source, sourceId, reason: cmpMoney(payment.refundedAmount, '0.00') > 0 ? 'refund-blocks-reinstate' : 'revoke-not-dispute', eventId });
    }
    ent.updatedAt = at;
    tx.put(entKey, ent);
  }
  if (kind === 'dispute-loss' && ent) {
    await appendAudit(tx, { at, accountId, action: 'dispute-close', source, sourceId, reason: 'lost', outcome: 'lost', eventId });
    if (!ent.revokedAt) {
      ent.revokedAt = at;
      ent.reason = 'dispute-lost';
      ent.disputePaymentId = payment.providerPaymentId;
      record.revokeAppended = true;
      await appendAudit(tx, { at, accountId, action: 'revoke', source, sourceId, reason: 'dispute-lost', eventId });
    }
    ent.updatedAt = at;
    tx.put(entKey, ent);
    record.observedRevokedAt = ent.revokedAt;
    record.observedReason = ent.reason;
  }
  if (kind === 'chargeback' && ent && !ent.revokedAt) {
    ent.revokedAt = at;
    ent.reason = 'charged-back';
    ent.updatedAt = at;
    tx.put(entKey, ent);
    record.revokeAppended = true;
    await appendAudit(tx, { at, accountId, action: 'revoke', source, sourceId, reason: 'charged-back', eventId });
  }
  tx.put(key, record);
  return { matched: false };
}

async function moveDispute(payment, disputeId, target) {
  payment.openDisputeIds = payment.openDisputeIds.filter(id => id !== disputeId);
  payment.wonDisputeIds = payment.wonDisputeIds.filter(id => id !== disputeId);
  payment.lostDisputeIds = payment.lostDisputeIds.filter(id => id !== disputeId);
  payment[target].push(disputeId);
  payment.status = aggregate(payment);
  return payment;
}

export async function handleWebhook(store, adapter, opts) {
  const now = opts.now ?? Date.now();
  const rawBody = opts.rawBody;
  const payloadHash = await sha256(rawBody);
  let event;
  try {
    event = await adapter.verifyWebhook({ rawBody, headers: opts.headers, now });
  } catch (error) {
    if (error instanceof BillingError && (error.code === 'bad-signature' || error.code === 'stale-timestamp')) {
      await recordReject(store, payloadHash, error.code, now);
      return resultOf(error.code, null, { payloadHash });
    }
    throw error;
  }
  const attemptId = opts.attemptId || rand();
  const gate = await claimReceipt(store, event.eventId, attemptId, payloadHash, now);
  if (gate.mode === 'duplicate') return resultOf('duplicate', event.eventId, { payloadHash });
  if (gate.mode === 'in-progress') return resultOf('in-progress', event.eventId, { payloadHash });
  if (opts.crashAfter === 'receipt-created' && gate.created) throw crash('receipt-created');
  const out = await runEvent(store, adapter, event, { now, attemptId, stage: gate.stage, crashAfter: opts.crashAfter, disputePolicy: opts.disputePolicy || 'hold', payloadHash });
  return out;
}

async function advance(store, eventId, attemptId, stage, extra = {}) {
  const cas = await casReceipt(store, PROVIDER, eventId, attemptId, receipt => ({ ...receipt, ...extra, stage }));
  if (cas === 'stale-attempt') return false;
  return true;
}

async function runEvent(store, adapter, event, ctx) {
  let stage = ctx.stage;
  let grantCount = 0;
  const paymentId = event.objectId || (event.payment && event.payment.id) || (event.refund && event.refund.providerPaymentId);
  if (stage === 'claimed') {
    await applyPaymentSide(store, adapter, event, ctx);
    if (ctx.crashAfter === 'payment-stored') throw crash('payment-stored');
    if (!(await advance(store, event.eventId, ctx.attemptId, 'payment-stored', { paymentId }))) return resultOf('stale-attempt', event.eventId, { payloadHash: ctx.payloadHash });
    stage = 'payment-stored';
  }
  if (stage === 'payment-stored' && event.type === 'payment.succeeded' && event.payment && event.payment.subscriptionId && !event.linkageError) {
    const stored = await readPayment(store, event.payment.id);
    if (stored && stored.linkageError) event.linkageError = stored.linkageError;
    if (!event.linkageError) {
      event.subscription = event.subscription || await adapter.fetchSubscription({ providerSubscriptionId: event.payment.subscriptionId });
      await ensureSubscription(store, adapter, event, ctx);
    }
    if (!(await advance(store, event.eventId, ctx.attemptId, 'subscription-stored', { paymentId }))) return resultOf('stale-attempt', event.eventId, { payloadHash: ctx.payloadHash });
    stage = 'subscription-stored';
  }
  if (stage === 'payment-stored' || stage === 'subscription-stored') {
    const account = await accountEffect(store, adapter, event, ctx);
    grantCount += account.grantCount;
    if (ctx.crashAfter === 'entitlement-committed' || ctx.crashAfter === 'account-committed-before-receipt-stage') throw crash(ctx.crashAfter);
    if (!(await advance(store, event.eventId, ctx.attemptId, 'entitlement-stored', { paymentId }))) return resultOf('stale-attempt', event.eventId, { payloadHash: ctx.payloadHash, grantCount });
    stage = 'entitlement-stored';
  }
  if (ctx.crashAfter === 'before-receipt-final') throw crash('before-receipt-final');
  const finalized = await casReceipt(store, PROVIDER, event.eventId, ctx.attemptId, receipt => ({ ...receipt, state: accountState(event), stage: 'final', resultState: accountState(event) }));
  if (!finalized || finalized === 'stale-attempt') return resultOf('stale-attempt', event.eventId, { payloadHash: ctx.payloadHash, grantCount });
  return resultOf(accountState(event), event.eventId, { payloadHash: ctx.payloadHash, grantCount, linkageError: event.linkageError || null });
}

function accountState(event) {
  if (event.linkageError) return 'ignored';
  if (event.type === 'payment.failed') return 'ignored';
  return 'accepted';
}

async function sessionFor(store, event) {
  const payment = event.payment;
  if (!payment) return null;
  const owner = await store.read('sessmap:' + payment.sessionId, 'owner');
  if (owner) {
    const session = await loadSession(store, owner.accountId, payment.sessionId);
    if (session) return session;
  }
  const direct = await loadSession(store, payment.accountId, payment.sessionId);
  if (direct) return direct;
  return { id: payment.sessionId, accountId: payment.accountId, amount: payment.amount, currency: payment.currency, offerCode: event.offerCode || 'pro-monthly', status: 'pending' };
}

async function applyPaymentSide(store, adapter, event, ctx) {
  if (event.type === 'payment.refunded' || event.type === 'refund.recorded') return applyRefundMoney(store, event, ctx);
  if (event.type === 'refund.reversal') return applyReversal(store, event, ctx);
  if (event.type === 'payment.disputed' || event.type === 'payment.dispute-won' || event.type === 'payment.dispute-lost') return syncDisputeSets(store, event, ctx);
  if (event.type === 'payment.charged-back') {
    return writePayment(store, event.objectId || event.payment.id, async current => {
      if (!current) return current;
      current.chargedBack = true;
      current.status = aggregate(current);
      current.updatedAt = iso(ctx.now);
      return current;
    });
  }
  if (event.type !== 'payment.succeeded' && event.type !== 'payment.failed') return;
  if (!event.payment) return;
  const session = await sessionFor(store, event);
  const fetched = event.payment;
  const accountsMatch = fetched.accountId === session.accountId;
  const moneyMatch = fetched.amount === session.amount && fetched.currency === session.currency;
  let linkageError = null;
  if (!accountsMatch) linkageError = 'account-mismatch';
  else if (!moneyMatch) linkageError = 'payment-mismatch';
  else if (session.offerCode === 'pro-monthly' || session.offerCode === 'pro-yearly' || fetched.subscriptionId) {
    if (!fetched.subscriptionId) linkageError = 'missing-subscription-id';
    else {
      let sub = null;
      try { sub = await adapter.fetchSubscription({ providerSubscriptionId: fetched.subscriptionId }); }
      catch (error) { if (error.code === 'provider-down') throw error; }
      if (!sub || sub.currentPeriodEnd == null || typeof sub.currentPeriodEnd !== 'number') linkageError = 'malformed-subscription';
      else if (sub.accountId !== session.accountId || sub.sessionId !== session.id) linkageError = 'subscription-mismatch';
      else if (sub.currentPeriodEnd <= ctx.now) linkageError = 'subscription-expired';
      event.subscription = sub;
    }
  }
  event.linkageError = linkageError;
  const status = linkageError ? 'captured-unlinked' : (event.type === 'payment.failed' ? 'failed' : 'succeeded');
  await writePayment(store, fetched.id, async current => {
    if (!current) return freshPayment({ paymentId: fetched.id, session, fetched, at: iso(ctx.now), status, linkageError, baseStatus: status });
    if (current.accountId && fetched.accountId !== current.accountId) {
      event.accountConflict = true;
      return current;
    }
    return current;
  });
  if (linkageError === 'account-mismatch') {
    await ensureNotice(store, fetched.id, { linkageError, ref: event.eventId, sessionAccountId: session.accountId, providerAccountId: fetched.accountId, at: iso(ctx.now) });
  }
}

async function ensureSubscription(store, adapter, event, ctx) {
  if (event.linkageError || !event.subscription) return;
  const sub = event.subscription;
  await withTx(store, 'sub:' + PROVIDER + ':' + sub.id, async tx => {
    const existing = await tx.get('subscription');
    if (existing) return;
    tx.put('subscription', {
      schema: 1, provider: PROVIDER, providerSubscriptionId: sub.id, accountId: sub.accountId,
      sessionId: sub.sessionId, initialPaymentId: event.payment.id, offerCode: (sub.offerCode || 'pro-monthly'),
      status: 'active', currentPeriodEnd: sub.currentPeriodEnd, cancelAtPeriodEnd: false, updatedAt: iso(ctx.now),
    });
  });
}

async function applyRefundMoney(store, event, ctx) {
  const refund = event.refund;
  if (!refund || !refund.providerRefundId) {
    event.linkageError = 'missing-operation-id';
    await ensureNotice(store, refund && refund.providerPaymentId || event.objectId, { linkageError: 'missing-operation-id', ref: event.eventId, at: iso(ctx.now) });
    return;
  }
  const paymentId = refund.providerPaymentId;
  await withTx(store, 'refund:' + PROVIDER + ':' + refund.providerRefundId, async tx => {
    const existing = await tx.get('refund');
    if (existing) {
      if (existing.amount !== refund.amount || existing.currency !== refund.currency) throw new BillingError('conflict', 'refund identity');
      return;
    }
    tx.put('refund', { schema: 1, provider: PROVIDER, providerRefundId: refund.providerRefundId, providerPaymentId: paymentId, amount: refund.amount, currency: refund.currency, counted: false, accepted: false, linkageError: null, at: iso(ctx.now) });
  });
  if (ctx.crashAfter === 'refund-row') throw crash('refund-row');
  let counted = false;
  await writePayment(store, paymentId, async current => {
    if (!current) return current;
    if (current.acceptedRefundIds.includes(refund.providerRefundId)) {
      counted = true;
      return current;
    }
    if (refund.currency !== current.currency) {
      event.linkageError = 'currency-mismatch';
      return current;
    }
    const sum = addMoney(current.refundedAmount, refund.amount);
    if (sum == null || cmpMoney(sum, current.amount) > 0) {
      event.linkageError = 'refund-exceeds-payment';
      return current;
    }
    current.acceptedRefundIds = current.acceptedRefundIds.concat(refund.providerRefundId);
    current.refundedAmount = sum;
    current.status = aggregate(current);
    current.updatedAt = iso(ctx.now);
    counted = true;
    event.completedRefund = cmpMoney(sum, current.amount) === 0;
    return current;
  });
  if (ctx.crashAfter === 'refund-sum') throw crash('refund-sum');
  await withTx(store, 'refund:' + PROVIDER + ':' + refund.providerRefundId, async tx => {
    const row = await tx.get('refund');
    if (!row) return;
    row.counted = counted && !event.linkageError;
    row.accepted = row.counted;
    row.linkageError = event.linkageError || null;
    tx.put('refund', row);
  });
}

async function applyReversal(store, event, ctx) {
  const reversal = event.reversal || {};
  if (!reversal.providerReversalId || !reversal.providerRefundId) {
    event.linkageError = 'missing-operation-id';
    await ensureNotice(store, event.objectId, { linkageError: 'missing-operation-id', ref: event.eventId, at: iso(ctx.now) });
    return;
  }
  const refund = await store.read('refund:' + PROVIDER + ':' + reversal.providerRefundId, 'refund');
  if (!refund) return;
  await withTx(store, 'refund:' + PROVIDER + ':' + reversal.providerReversalId, async tx => {
    if (await tx.get('reversal')) return;
    tx.put('reversal', { schema: 1, providerReversalId: reversal.providerReversalId, providerRefundId: reversal.providerRefundId, at: iso(ctx.now) });
  });
  await writePayment(store, refund.providerPaymentId, async current => {
    if (!current || !current.acceptedRefundIds.includes(refund.providerRefundId)) return current;
    const next = subMoney(current.refundedAmount, refund.amount);
    if (next == null || cmpMoney(next, '0.00') < 0) return current;
    current.acceptedRefundIds = current.acceptedRefundIds.filter(id => id !== refund.providerRefundId);
    current.refundedAmount = next;
    current.status = aggregate(current);
    current.updatedAt = iso(ctx.now);
    return current;
  });
}

async function accountEffect(store, adapter, event, ctx) {
  const paymentId = (event.payment && event.payment.id) || (event.refund && event.refund.providerPaymentId) || event.objectId;
  const payment = paymentId ? await readPayment(store, paymentId) : null;
  if (payment && payment.linkageError) event.linkageError = payment.linkageError;
  if (event.type === 'payment.succeeded' && payment && payment.subscriptionId && !event.linkageError && !event.subscription) {
    event.subscription = await adapter.fetchSubscription({ providerSubscriptionId: payment.subscriptionId });
  }
  if (event.accountConflict) return { grantCount: 0 };
  if (!payment || !payment.accountId) {
    if (event.linkageError === 'account-mismatch') return { grantCount: 0 };
  }
  const accountId = payment && payment.accountId;
  if (!accountId) return { grantCount: 0 };
  let grantCount = 0;
  await withTx(store, 'acct:' + accountId, async tx => {
    const at = iso(ctx.now);
    if (await tx.get('applied:' + event.eventId) && event.type === 'payment.succeeded') return;
    if (event.linkageError && event.type === 'payment.succeeded') {
      await addException(tx, accountId, payment.providerPaymentId, event.linkageError, at);
      await appendAudit(tx, { at, accountId, action: 'noop', source: 'payment', sourceId: payment.providerPaymentId, reason: event.linkageError, eventId: event.eventId });
      tx.put('applied:' + event.eventId, { schema: 1, at, exception: true });
      const session = await tx.get('sess:' + payment.sessionId);
      if (session && session.status !== 'paid') {
        session.status = 'needs-review';
        session.attentionReason = event.linkageError;
        tx.put('sess:' + session.id, session);
      }
      return;
    }
    if (event.type === 'payment.succeeded' && !event.linkageError) {
      const session = await tx.get('sess:' + payment.sessionId);
      const offerCode = session ? session.offerCode : (payment.subscriptionId ? 'pro-monthly' : null);
      if (offerCode === 'pro-monthly' || offerCode === 'pro-yearly') {
        const periodEnd = event.subscription && event.subscription.currentPeriodEnd;
        if (typeof periodEnd !== 'number') return;
        grantCount += await grantEntitlement(tx, { accountId, source: 'subscription', sourceId: payment.subscriptionId, offerCode, activeUntil: periodEnd, eventId: event.eventId, at });
      }
      if (session) {
        session.status = 'paid';
        tx.put('sess:' + session.id, session);
      }
      return;
    }
    if (event.type === 'payment.refunded' || event.type === 'refund.recorded') {
      const completed = cmpMoney(payment.refundedAmount, payment.amount) === 0;
      const effect = await applyRefundEffect(tx, { accountId, payment, refundId: event.refund.providerRefundId, eventId: event.eventId, at, completed });
      if (event.completedRefund && payment.subscriptionId) {
        /* subscription status is updated outside this transaction */
      }
      return effect;
    }
    if (event.type === 'payment.disputed' || event.type === 'payment.dispute-won' || event.type === 'payment.dispute-lost' || event.type === 'payment.charged-back') {
      const kind = event.type === 'payment.disputed' ? 'dispute-open' : event.type === 'payment.dispute-won' ? 'dispute-win' : event.type === 'payment.dispute-lost' ? 'dispute-loss' : 'chargeback';
      await applyDisputeEffect(tx, { accountId, payment, dispute: event.dispute || { providerDisputeId: event.chargebackId, providerCaseEventId: event.chargebackId }, eventId: event.eventId, at, kind, policy: (event.dispute && event.dispute.policy) || ctx.disputePolicy });
    }
  });
  if ((event.type === 'payment.refunded' || event.type === 'refund.recorded') && event.completedRefund && payment.subscriptionId) {
    await withTx(store, 'sub:' + PROVIDER + ':' + payment.subscriptionId, async tx => {
      const sub = await tx.get('subscription');
      if (sub) { sub.status = 'ended'; tx.put('subscription', sub); }
    });
  }
  return { grantCount };
}

async function syncDisputeSets(store, event, ctx) {
  const dispute = event.dispute;
  if (!dispute) return;
  const paymentId = event.payment.id;
  await withTx(store, 'dispute:' + PROVIDER + ':' + dispute.providerDisputeId, async tx => {
    const row = (await tx.get('case')) || { schema: 1, providerDisputeId: dispute.providerDisputeId, providerPaymentId: paymentId, eventIds: [], status: 'open' };
    if (!row.eventIds.includes(dispute.providerCaseEventId)) row.eventIds.push(dispute.providerCaseEventId);
    if (event.type === 'payment.disputed') row.status = 'open';
    if (event.type === 'payment.dispute-won') row.status = 'won';
    if (event.type === 'payment.dispute-lost') row.status = 'lost';
    tx.put('case', row);
    event.caseAlready = row.eventIds.filter(id => id === dispute.providerCaseEventId).length > 1;
  });
  await writePayment(store, paymentId, async current => {
    if (!current) return current;
    const seen = await store.read('dispute:' + PROVIDER + ':' + dispute.providerDisputeId, 'seen:' + dispute.providerCaseEventId);
    if ((current.appliedCaseEventIds || []).includes(dispute.providerCaseEventId)) return current;
    current.appliedCaseEventIds = (current.appliedCaseEventIds || []).concat(dispute.providerCaseEventId);
    const target = event.type === 'payment.disputed' ? 'openDisputeIds' : event.type === 'payment.dispute-won' ? 'wonDisputeIds' : 'lostDisputeIds';
    moveDispute(current, dispute.providerDisputeId, target);
    current.updatedAt = iso(ctx.now);
    return current;
  });
  await withTx(store, 'dispute:' + PROVIDER + ':' + dispute.providerDisputeId, async tx => {
    tx.put('seen:' + dispute.providerCaseEventId, { schema: 1, at: iso(ctx.now) });
  });
}

export { casReceipt, readPayment };
