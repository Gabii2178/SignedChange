import { proStatus } from '../docs.js';
import { chargeCents, getOffer, toCents } from './offers.js';

const PROVIDER = 'fake';

function statements(sql) {
  return sql.split(';').map(part => part.trim()).filter(part => part && !part.split('\n').every(line => !line.trim() || line.trim().startsWith('--')));
}

export async function applyMigration(db, sql) {
  await db.exec('PRAGMA foreign_keys = ON');
  for (const statement of statements(sql)) await db.prepare(statement).run();
}

async function batch(db, items) {
  await db.exec('PRAGMA foreign_keys = ON');
  let last;
  for (let attempt = 0; attempt < 8; attempt++) {
    try { return await db.batch(items); }
    catch (error) {
      last = error;
      if (!/SQLITE_BUSY|database is locked/i.test(String(error && error.message))) throw error;
      await new Promise(resolve => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
  throw last;
}

function one(db, sql, ...binds) {
  return db.prepare(sql).bind(...binds);
}

export async function createPayment(db, row) {
  const cents = toCents(row.amount);
  if (cents == null) throw new Error('bad-money');
  await one(db, `INSERT INTO payments (
      provider, provider_payment_id, account_id, session_account_id, provider_account_id, session_id,
      subscription_id, amount_cents, refunded_cents, currency, status, linkage_error, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
    PROVIDER, row.providerPaymentId, row.accountId ?? null, row.sessionAccountId ?? row.accountId ?? null,
    row.providerAccountId ?? row.accountId ?? null, row.sessionId ?? null, row.subscriptionId ?? null,
    cents, row.currency, row.status || 'succeeded', row.linkageError ?? null, row.at, row.at).run();
}

export async function getPayment(db, providerPaymentId) {
  return one(db, 'SELECT * FROM payments WHERE provider = ? AND provider_payment_id = ?', PROVIDER, providerPaymentId).first();
}

export async function grantEntitlement(db, input) {
  const at = input.at;
  const key = 'grant:' + input.eventId;
  await batch(db, [
    one(db, 'INSERT OR IGNORE INTO idempotency (provider, key, kind, created_at) VALUES (?, ?, ?, ?)', PROVIDER, key, 'grant', at),
    one(db, `INSERT INTO entitlements (account_id, source, source_id, offer_code, active_until, revoked_at, reason, dispute_payment_id, reinstated_at, reinstated_by_event_id, updated_at)
      SELECT ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?
      WHERE EXISTS (SELECT 1 FROM idempotency WHERE provider = ? AND key = ?)
        AND NOT EXISTS (SELECT 1 FROM entitlements WHERE account_id = ? AND source = ? AND source_id = ?)`,
      input.accountId, input.source, input.sourceId, input.offerCode, input.activeUntil ?? null, at, PROVIDER, key, input.accountId, input.source, input.sourceId),
    one(db, `INSERT INTO entitlement_history (account_id, source, source_id, action, reason, event_id, at)
      SELECT ?, ?, ?, 'grant', 'grant', ?, ?
      WHERE EXISTS (SELECT 1 FROM entitlements WHERE account_id = ? AND source = ? AND source_id = ?)
        AND NOT EXISTS (SELECT 1 FROM entitlement_history WHERE event_id = ? AND action = 'grant')`,
      input.accountId, input.source, input.sourceId, input.eventId, at, input.accountId, input.source, input.sourceId, input.eventId),
    one(db, `INSERT OR IGNORE INTO outbox (idempotency_key, event_type, provider, provider_payment_id, payload_json, created_at)
      VALUES (?, 'entitlement.granted', ?, ?, ?, ?)`,
      key, PROVIDER, input.sourceId, JSON.stringify({ accountId: input.accountId, source: input.source, sourceId: input.sourceId }), at),
    one(db, `INSERT INTO audit_log (account_id, action, source, source_id, reason, event_id, at)
      SELECT ?, 'grant', ?, ?, 'grant', ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM audit_log WHERE event_id = ? AND action = 'grant')`,
      input.accountId, input.source, input.sourceId, input.eventId, at, input.eventId),
  ]);
}

export async function applyRefund(db, input, opts = {}) {
  const cents = toCents(input.amount);
  if (cents == null) throw new Error('bad-money');
  const at = input.at;
  const financial = [
    one(db, `INSERT INTO refunds (provider, provider_refund_id, provider_payment_id, amount_cents, currency, accepted, counted, linkage_error, created_at)
      SELECT ?, ?, ?, ?, ?,
        CASE WHEN p.currency != ? OR p.refunded_cents + ? > p.amount_cents THEN 0 ELSE 1 END,
        0,
        CASE WHEN p.currency != ? THEN 'currency-mismatch' WHEN p.refunded_cents + ? > p.amount_cents THEN 'refund-exceeds-payment' ELSE NULL END,
        ?
      FROM payments p
      WHERE p.provider = ? AND p.provider_payment_id = ?
        AND NOT EXISTS (SELECT 1 FROM refunds r WHERE r.provider = ? AND r.provider_refund_id = ?)`,
      PROVIDER, input.providerRefundId, input.providerPaymentId, cents, input.currency,
      input.currency, cents, input.currency, cents, at,
      PROVIDER, input.providerPaymentId, PROVIDER, input.providerRefundId),
    one(db, `UPDATE payments
      SET refunded_cents = refunded_cents + ?,
          updated_at = ?,
          status = CASE WHEN refunded_cents + ? = amount_cents THEN 'refunded' ELSE 'partially-refunded' END
      WHERE provider = ? AND provider_payment_id = ?
        AND EXISTS (SELECT 1 FROM refunds WHERE provider = ? AND provider_refund_id = ? AND accepted = 1 AND counted = 0)
        AND refunded_cents + ? <= amount_cents
        AND currency = ?`,
      cents, at, cents, PROVIDER, input.providerPaymentId, PROVIDER, input.providerRefundId, cents, input.currency),
    one(db, `UPDATE refunds SET counted = 1
      WHERE provider = ? AND provider_refund_id = ? AND accepted = 1 AND counted = 0
        AND (SELECT refunded_cents FROM payments WHERE provider = ? AND provider_payment_id = ?) >=
            (SELECT COALESCE(SUM(amount_cents), 0) FROM refunds WHERE provider = ? AND provider_payment_id = ? AND accepted = 1 AND (counted = 1 OR provider_refund_id = ?))`,
      PROVIDER, input.providerRefundId, PROVIDER, input.providerPaymentId, PROVIDER, input.providerPaymentId, input.providerRefundId),
  ];
  if (opts.failInBatch) financial.push(db.prepare('INSERT INTO billing_phase31_missing (id) VALUES (1)'));
  await batch(db, financial);
  if (opts.failInBatch || opts.stopBeforeEntitlement) return getPayment(db, input.providerPaymentId);
  await applyRefundEntitlement(db, input);
  if (!opts.skipReceipt) await finalizeReceipt(db, input);
  return getPayment(db, input.providerPaymentId);
}

async function applyRefundEntitlement(db, input) {
  const at = input.at;
  await batch(db, [
    one(db, `UPDATE entitlements
      SET revoked_at = COALESCE(revoked_at, ?),
          reason = CASE WHEN (SELECT refunded_cents FROM payments WHERE provider = ? AND provider_payment_id = ?) = (SELECT amount_cents FROM payments WHERE provider = ? AND provider_payment_id = ?)
            THEN CASE WHEN (SELECT subscription_id FROM payments WHERE provider = ? AND provider_payment_id = ?) IS NOT NULL THEN 'initial-payment-refunded' ELSE 'payment-refunded' END
            ELSE reason END,
          updated_at = ?
      WHERE account_id = ?
        AND source = CASE WHEN (SELECT subscription_id FROM payments WHERE provider = ? AND provider_payment_id = ?) IS NOT NULL THEN 'subscription' ELSE 'payment' END
        AND source_id = COALESCE((SELECT subscription_id FROM payments WHERE provider = ? AND provider_payment_id = ?), ?)
        AND EXISTS (SELECT 1 FROM refunds WHERE provider = ? AND provider_refund_id = ? AND accepted = 1 AND counted = 1)
        AND (SELECT refunded_cents FROM payments WHERE provider = ? AND provider_payment_id = ?) = (SELECT amount_cents FROM payments WHERE provider = ? AND provider_payment_id = ?)`,
      at, PROVIDER, input.providerPaymentId, PROVIDER, input.providerPaymentId, PROVIDER, input.providerPaymentId, at, input.accountId,
      PROVIDER, input.providerPaymentId, PROVIDER, input.providerPaymentId, input.providerPaymentId,
      PROVIDER, input.providerRefundId, PROVIDER, input.providerPaymentId, PROVIDER, input.providerPaymentId),
    one(db, `INSERT INTO audit_log (account_id, action, source, source_id, reason, event_id, at)
      SELECT ?, 'refund', 'payment', ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM audit_log WHERE event_id = ? AND action = 'refund')`,
      input.accountId, input.providerPaymentId, input.providerRefundId, input.eventId, at, input.eventId),
    one(db, `INSERT OR IGNORE INTO outbox (idempotency_key, event_type, provider, provider_payment_id, payload_json, created_at)
      VALUES (?, 'refund.recorded', ?, ?, ?, ?)`,
      'refund:' + input.providerRefundId, PROVIDER, input.providerPaymentId, JSON.stringify({ providerRefundId: input.providerRefundId, amount: input.amount }), at),
    one(db, `INSERT OR IGNORE INTO reconciliation_notices (provider, provider_payment_id, linkage_error, ref, created_at)
      SELECT provider, provider_payment_id, linkage_error, provider_refund_id, created_at
      FROM refunds WHERE provider = ? AND provider_refund_id = ? AND linkage_error IS NOT NULL`,
      PROVIDER, input.providerRefundId),
  ]);
}

export async function finalizeReceipt(db, input) {
  const at = input.at;
  await one(db, `INSERT INTO receipts (provider, event_id, payload_hash, state, stage, attempt_id, lease_until, result_code, created_at, updated_at)
    VALUES (?, ?, ?, 'accepted', 'final', ?, 0, 'accepted', ?, ?)
    ON CONFLICT (provider, event_id) DO UPDATE SET state = 'accepted', stage = 'final', result_code = 'accepted', updated_at = excluded.updated_at`,
    PROVIDER, input.eventId, input.payloadHash || input.eventId, input.attemptId || 'attempt', at, at).run();
}

export async function claimReceipt(db, input) {
  await one(db, `INSERT INTO receipts (provider, event_id, payload_hash, state, stage, attempt_id, lease_until, result_code, created_at, updated_at)
    VALUES (?, ?, ?, 'processing', 'claimed', ?, ?, NULL, ?, ?)
    ON CONFLICT (provider, event_id) DO NOTHING`,
    PROVIDER, input.eventId, input.payloadHash || input.eventId, input.attemptId || 'attempt', input.leaseUntil || 0, input.at, input.at).run();
  return one(db, 'SELECT * FROM receipts WHERE provider = ? AND event_id = ?', PROVIDER, input.eventId).first();
}

export async function applyChargeback(db, input) {
  const at = input.at;
  await batch(db, [
    one(db, `INSERT OR IGNORE INTO chargebacks (provider, provider_chargeback_id, provider_payment_id, created_at) VALUES (?, ?, ?, ?)`,
      PROVIDER, input.providerChargebackId, input.providerPaymentId, at),
    one(db, `UPDATE payments SET status = CASE WHEN refunded_cents = amount_cents AND amount_cents > 0 THEN 'refunded' ELSE 'charged-back' END, updated_at = ?
      WHERE provider = ? AND provider_payment_id = ?`, at, PROVIDER, input.providerPaymentId),
    one(db, `UPDATE entitlements SET revoked_at = COALESCE(revoked_at, ?), reason = COALESCE(reason, 'charged-back'), updated_at = ?
      WHERE account_id = ? AND source = 'payment' AND source_id = ?`, at, at, input.accountId, input.providerPaymentId),
    one(db, `INSERT INTO audit_log (account_id, action, source, source_id, reason, event_id, at)
      SELECT ?, 'chargeback', 'payment', ?, 'charged-back', ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM audit_log WHERE event_id = ? AND action = 'chargeback')`,
      input.accountId, input.providerPaymentId, input.eventId, at, input.eventId),
    one(db, `INSERT OR IGNORE INTO outbox (idempotency_key, event_type, provider, provider_payment_id, payload_json, created_at)
      VALUES (?, 'chargeback.recorded', ?, ?, ?, ?)`,
      'chargeback:' + input.providerChargebackId, PROVIDER, input.providerPaymentId, JSON.stringify({ providerChargebackId: input.providerChargebackId }), at),
  ]);
}

export async function applyDispute(db, input) {
  const at = input.at;
  const type = input.eventType;
  const nextStatus = type === 'open' ? 'open' : type === 'won' ? 'won' : 'lost';
  await batch(db, [
    one(db, `INSERT INTO dispute_cases (provider, provider_dispute_id, provider_payment_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (provider, provider_dispute_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
      PROVIDER, input.providerDisputeId, input.providerPaymentId, nextStatus, at, at),
    one(db, `INSERT OR IGNORE INTO dispute_events (provider, provider_case_event_id, provider_dispute_id, event_type, created_at)
      VALUES (?, ?, ?, ?, ?)`,
      PROVIDER, input.providerCaseEventId, input.providerDisputeId, type, at),
    one(db, `UPDATE payments SET status = CASE
        WHEN refunded_cents = amount_cents AND amount_cents > 0 THEN 'refunded'
        WHEN EXISTS (SELECT 1 FROM dispute_cases c WHERE c.provider = payments.provider AND c.provider_payment_id = payments.provider_payment_id AND c.status = 'open') THEN 'disputed'
        WHEN EXISTS (SELECT 1 FROM chargebacks b WHERE b.provider = payments.provider AND b.provider_payment_id = payments.provider_payment_id) THEN 'charged-back'
        WHEN EXISTS (SELECT 1 FROM dispute_cases c WHERE c.provider = payments.provider AND c.provider_payment_id = payments.provider_payment_id AND c.status = 'lost') THEN 'dispute-lost'
        WHEN refunded_cents > 0 THEN 'partially-refunded'
        ELSE 'succeeded' END,
        updated_at = ?
      WHERE provider = ? AND provider_payment_id = ?`, at, PROVIDER, input.providerPaymentId),
    one(db, `UPDATE entitlements
      SET revoked_at = CASE WHEN ? = 'open' AND ? = 'revoke' AND revoked_at IS NULL THEN ? WHEN ? = 'lost' AND revoked_at IS NULL THEN ? ELSE revoked_at END,
          reason = CASE
            WHEN ? = 'won' AND reason = 'dispute-open' AND dispute_payment_id = ? AND (SELECT refunded_cents FROM payments WHERE provider = ? AND provider_payment_id = ?) = 0 THEN NULL
            WHEN ? = 'open' AND ? = 'revoke' AND revoked_at IS NULL THEN 'dispute-open'
            WHEN ? = 'lost' AND revoked_at IS NULL THEN 'dispute-lost'
            ELSE reason END,
          dispute_payment_id = CASE WHEN ? = 'open' AND ? = 'revoke' AND dispute_payment_id IS NULL THEN ? ELSE dispute_payment_id END,
          reinstated_at = CASE WHEN ? = 'won' AND reason = 'dispute-open' AND dispute_payment_id = ? AND (SELECT refunded_cents FROM payments WHERE provider = ? AND provider_payment_id = ?) = 0 THEN ? ELSE reinstated_at END,
          reinstated_by_event_id = CASE WHEN ? = 'won' AND reason = 'dispute-open' AND dispute_payment_id = ? AND (SELECT refunded_cents FROM payments WHERE provider = ? AND provider_payment_id = ?) = 0 THEN ? ELSE reinstated_by_event_id END,
          updated_at = ?
      WHERE account_id = ? AND ((source = 'payment' AND source_id = ?) OR (source = 'subscription' AND source_id = (SELECT subscription_id FROM payments WHERE provider = ? AND provider_payment_id = ?)))`,
      type, input.policy || 'hold', at, type, at,
      type, input.providerPaymentId, PROVIDER, input.providerPaymentId,
      type, input.policy || 'hold', type,
      type, input.policy || 'revoke', input.providerPaymentId,
      type, input.providerPaymentId, PROVIDER, input.providerPaymentId, at,
      type, input.providerPaymentId, PROVIDER, input.providerPaymentId, input.eventId,
      at, input.accountId, input.providerPaymentId, PROVIDER, input.providerPaymentId),
    one(db, `INSERT INTO audit_log (account_id, action, source, source_id, reason, event_id, at)
      SELECT ?, ?, 'payment', ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM dispute_events WHERE provider = ? AND provider_case_event_id = ?)
        AND NOT EXISTS (SELECT 1 FROM audit_log WHERE event_id = ? AND action = ?)`,
      input.accountId, type === 'won' ? 'dispute-close' : type === 'lost' ? 'dispute-close' : 'dispute-open',
      input.providerPaymentId, type, input.eventId, at, PROVIDER, input.providerCaseEventId, input.eventId, type === 'open' ? 'dispute-open' : 'dispute-close'),
    one(db, `INSERT OR IGNORE INTO outbox (idempotency_key, event_type, provider, provider_payment_id, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
      'dispute:' + input.providerCaseEventId, 'dispute.' + type, PROVIDER, input.providerPaymentId, JSON.stringify({ providerDisputeId: input.providerDisputeId, type }), at),
  ]);
}

export async function reverseRefund(db, input) {
  const at = input.at;
  await batch(db, [
    one(db, `INSERT OR IGNORE INTO refund_reversals (provider, provider_reversal_id, provider_refund_id, created_at)
      SELECT ?, ?, provider_refund_id, ? FROM refunds WHERE provider = ? AND provider_refund_id = ? AND accepted = 1`,
      PROVIDER, input.providerReversalId, at, PROVIDER, input.providerRefundId),
    one(db, `UPDATE payments
      SET refunded_cents = refunded_cents - (SELECT amount_cents FROM refunds WHERE provider = ? AND provider_refund_id = ? AND counted = 1),
          updated_at = ?,
          status = CASE
            WHEN refunded_cents - (SELECT amount_cents FROM refunds WHERE provider = ? AND provider_refund_id = ? AND counted = 1) = 0 THEN 'succeeded'
            ELSE 'partially-refunded' END
      WHERE provider = ? AND provider_payment_id = (SELECT provider_payment_id FROM refunds WHERE provider = ? AND provider_refund_id = ?)
        AND EXISTS (SELECT 1 FROM refund_reversals WHERE provider = ? AND provider_reversal_id = ?)
        AND EXISTS (SELECT 1 FROM refunds WHERE provider = ? AND provider_refund_id = ? AND counted = 1)
        AND refunded_cents >= (SELECT amount_cents FROM refunds WHERE provider = ? AND provider_refund_id = ?)`,
      PROVIDER, input.providerRefundId, at, PROVIDER, input.providerRefundId,
      PROVIDER, PROVIDER, input.providerRefundId, PROVIDER, input.providerReversalId, PROVIDER, input.providerRefundId, PROVIDER, input.providerRefundId),
    one(db, `UPDATE refunds SET counted = 0, accepted = 0, linkage_error = 'reversed'
      WHERE provider = ? AND provider_refund_id = ?
        AND EXISTS (SELECT 1 FROM refund_reversals WHERE provider = ? AND provider_reversal_id = ?)`,
      PROVIDER, input.providerRefundId, PROVIDER, input.providerReversalId),
    one(db, `INSERT OR IGNORE INTO outbox (idempotency_key, event_type, provider, provider_payment_id, payload_json, created_at)
      VALUES (?, 'refund.reversed', ?, NULL, ?, ?)`,
      'reversal:' + input.providerReversalId, PROVIDER, JSON.stringify({ providerRefundId: input.providerRefundId }), at),
  ]);
}

export async function getEntitlement(db, accountId, source, sourceId) {
  return one(db, 'SELECT * FROM entitlements WHERE account_id = ? AND source = ? AND source_id = ?', accountId, source, sourceId).first();
}

export async function listAudit(db, accountId) {
  const result = await one(db, 'SELECT * FROM audit_log WHERE account_id = ? ORDER BY id', accountId).all();
  return result.results || [];
}

export async function listNotices(db, providerPaymentId) {
  const result = await one(db, 'SELECT * FROM reconciliation_notices WHERE provider = ? AND provider_payment_id = ? ORDER BY id', PROVIDER, providerPaymentId).all();
  return result.results || [];
}

export async function listOutbox(db, providerPaymentId) {
  const result = await one(db, 'SELECT * FROM outbox WHERE provider = ? AND provider_payment_id = ? ORDER BY id', PROVIDER, providerPaymentId).all();
  return result.results || [];
}

export async function listDisputeCases(db, providerPaymentId) {
  const result = await one(db, 'SELECT * FROM dispute_cases WHERE provider = ? AND provider_payment_id = ? ORDER BY provider_dispute_id', PROVIDER, providerPaymentId).all();
  return result.results || [];
}

export async function recordVerifiedPeriod(db, input) {
  const offer = getOffer(input.offerCode);
  if (!offer || (offer.period !== 'month' && offer.period !== 'year')) throw new Error('bad-offer');
  if (typeof input.periodEnd !== 'number') throw new Error('missing-period');
  if (chargeCents(input.offerCode) !== toCents(input.amount)) throw new Error('amount-not-catalog');
  const at = input.at;
  const existing = await one(db, 'SELECT account_id, current_period_end FROM subscriptions WHERE provider = ? AND provider_subscription_id = ?', PROVIDER, input.subscriptionId).first();
  if (existing && existing.account_id !== input.accountId) {
    await one(db, `INSERT OR IGNORE INTO reconciliation_notices (provider, provider_payment_id, linkage_error, ref, created_at) VALUES (?, ?, 'account-mismatch', ?, ?)`,
      PROVIDER, input.paymentId || input.subscriptionId, input.eventId, at).run();
    return { code: 'account-conflict' };
  }
  const priorEnd = existing ? existing.current_period_end : null;
  await batch(db, [
    one(db, `INSERT INTO subscriptions (provider, provider_subscription_id, account_id, session_id, initial_payment_id, offer_code, status, current_period_end, cancel_at_period_end, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 0, ?, ?)
      ON CONFLICT (provider, provider_subscription_id) DO NOTHING`,
      PROVIDER, input.subscriptionId, input.accountId, input.sessionId || null, input.paymentId || null, input.offerCode, input.periodEnd, at, at),
    one(db, `INSERT OR IGNORE INTO subscription_periods (provider, event_id, provider_subscription_id, provider_payment_id, account_id, offer_code, period_end, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      PROVIDER, input.eventId, input.subscriptionId, input.paymentId || null, input.accountId, input.offerCode, input.periodEnd, at),
    one(db, `UPDATE subscriptions SET current_period_end = ?, offer_code = ?, updated_at = ?, status = 'active'
      WHERE provider = ? AND provider_subscription_id = ? AND account_id = ?
        AND EXISTS (SELECT 1 FROM subscription_periods WHERE provider = ? AND event_id = ?)
        AND (current_period_end IS NULL OR current_period_end < ?)`,
      input.periodEnd, input.offerCode, at, PROVIDER, input.subscriptionId, input.accountId, PROVIDER, input.eventId, input.periodEnd),
    one(db, `INSERT INTO entitlements (account_id, source, source_id, offer_code, active_until, revoked_at, reason, dispute_payment_id, reinstated_at, reinstated_by_event_id, updated_at)
      SELECT ?, 'subscription', ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?
      WHERE EXISTS (SELECT 1 FROM subscription_periods WHERE provider = ? AND event_id = ?)
        AND NOT EXISTS (SELECT 1 FROM entitlements WHERE account_id = ? AND source = 'subscription' AND source_id = ?)`,
      input.accountId, input.subscriptionId, input.offerCode, input.periodEnd, at, PROVIDER, input.eventId, input.accountId, input.subscriptionId),
    one(db, `UPDATE entitlements SET active_until = ?, offer_code = ?, updated_at = ?
      WHERE account_id = ? AND source = 'subscription' AND source_id = ? AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM subscription_periods WHERE provider = ? AND event_id = ?)
        AND (active_until IS NULL OR active_until < ?)`,
      input.periodEnd, input.offerCode, at, input.accountId, input.subscriptionId, PROVIDER, input.eventId, input.periodEnd),
    one(db, `INSERT INTO entitlement_history (account_id, source, source_id, action, reason, event_id, at)
      SELECT ?, 'subscription', ?, 'grant', ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM subscription_periods WHERE provider = ? AND event_id = ?)
        AND NOT EXISTS (SELECT 1 FROM entitlement_history WHERE event_id = ?)`,
      input.accountId, input.subscriptionId, input.offerCode, input.eventId, at, PROVIDER, input.eventId, input.eventId),
    one(db, `INSERT OR IGNORE INTO outbox (idempotency_key, event_type, provider, provider_payment_id, payload_json, created_at)
      VALUES (?, 'subscription.period', ?, ?, ?, ?)`,
      'period:' + input.eventId, PROVIDER, input.paymentId || input.subscriptionId, JSON.stringify({ offerCode: input.offerCode, periodEnd: input.periodEnd, priorEnd }), at),
  ]);
  return { code: 'accepted', priorEnd };
}

export async function recordFailedRenewal(db, input) {
  const at = input.at;
  const before = await one(db, 'SELECT current_period_end FROM subscriptions WHERE provider = ? AND provider_subscription_id = ? AND account_id = ?', PROVIDER, input.subscriptionId, input.accountId).first();
  await one(db, `INSERT OR IGNORE INTO subscription_activity (provider, event_id, provider_subscription_id, account_id, activity, offer_code, period_end, created_at)
    VALUES (?, ?, ?, ?, 'renewal-failed', ?, ?, ?)`,
    PROVIDER, input.eventId, input.subscriptionId, input.accountId, input.offerCode || null, before ? before.current_period_end : null, at).run();
  const after = await one(db, 'SELECT current_period_end FROM subscriptions WHERE provider = ? AND provider_subscription_id = ?', PROVIDER, input.subscriptionId).first();
  return { before: before && before.current_period_end, after: after && after.current_period_end };
}

export async function cancelSubscription(db, input) {
  const at = input.at;
  await batch(db, [
    one(db, `UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ? WHERE provider = ? AND provider_subscription_id = ? AND account_id = ?`,
      at, PROVIDER, input.subscriptionId, input.accountId),
    one(db, `INSERT OR IGNORE INTO subscription_activity (provider, event_id, provider_subscription_id, account_id, activity, offer_code, period_end, created_at)
      VALUES (?, ?, ?, ?, 'cancel', NULL, (SELECT current_period_end FROM subscriptions WHERE provider = ? AND provider_subscription_id = ?), ?)`,
      PROVIDER, input.eventId, input.subscriptionId, input.accountId, PROVIDER, input.subscriptionId, at),
  ]);
}

export async function resolveDurable(db, env, account, now) {
  const legacy = await proStatus(env, account);
  const listed = await one(db, 'SELECT * FROM entitlements WHERE account_id = ?', account.id).all();
  const rows = (listed.results || []).map(row => ({ offerCode: row.offer_code, activeUntil: row.active_until, revokedAt: row.revoked_at, source: row.source, sourceId: row.source_id }));
  const live = rows.filter(row => !row.revokedAt && (row.activeUntil == null || row.activeUntil > now));
  const lifetime = (legacy && legacy.plan === 'lifetime') || live.some(row => row.offerCode === 'pro-lifetime' && row.activeUntil == null);
  const yearly = live.some(row => row.offerCode === 'pro-yearly');
  const monthly = (legacy && legacy.plan === 'monthly') || live.some(row => row.offerCode === 'pro-monthly');
  let plan = null;
  if (lifetime) plan = 'lifetime';
  else if (yearly) plan = 'yearly';
  else if (monthly) plan = 'monthly';
  else if (legacy && legacy.plan === 'gift') plan = 'gift';
  return { pro: plan != null, plan, legacy, rows };
}

export async function getRefund(db, providerRefundId) {
  return one(db, 'SELECT * FROM refunds WHERE provider = ? AND provider_refund_id = ?', PROVIDER, providerRefundId).first();
}

export async function getReceipt(db, eventId) {
  return one(db, 'SELECT * FROM receipts WHERE provider = ? AND event_id = ?', PROVIDER, eventId).first();
}

const LEASE_MS = 30000;

async function claimForProcessing(db, input) {
  const now = input.now;
  const existing = await getReceipt(db, input.eventId);
  if (existing && existing.state === 'accepted' && existing.stage === 'final') return { code: 'duplicate', receipt: existing };
  if (existing && existing.state === 'processing' && existing.lease_until > now && existing.attempt_id !== input.attemptId) return { code: 'in-progress', receipt: existing };
  if (!existing) {
    await one(db, `INSERT INTO receipts (provider, event_id, payload_hash, state, stage, attempt_id, lease_until, result_code, created_at, updated_at)
      VALUES (?, ?, ?, 'processing', 'claimed', ?, ?, NULL, ?, ?)`,
      PROVIDER, input.eventId, input.eventId, input.attemptId, now + LEASE_MS, input.at, input.at).run();
    return { code: 'claimed' };
  }
  if (existing.state === 'processing' && existing.attempt_id === input.attemptId) {
    await one(db, 'UPDATE receipts SET lease_until = ?, updated_at = ? WHERE provider = ? AND event_id = ? AND attempt_id = ?',
      now + LEASE_MS, input.at, PROVIDER, input.eventId, input.attemptId).run();
    return { code: 'claimed' };
  }
  const updated = await one(db, `UPDATE receipts SET attempt_id = ?, lease_until = ?, updated_at = ?
    WHERE provider = ? AND event_id = ? AND state = 'processing' AND lease_until <= ?`,
    input.attemptId, now + LEASE_MS, input.at, PROVIDER, input.eventId, now).run();
  if ((updated.meta && updated.meta.changes) !== 1) return { code: 'in-progress', receipt: await getReceipt(db, input.eventId) };
  return { code: 'claimed' };
}

async function finishIfOwner(db, input) {
  const updated = await one(db, `UPDATE receipts SET state = 'accepted', stage = 'final', result_code = 'accepted', updated_at = ?
    WHERE provider = ? AND event_id = ? AND attempt_id = ? AND state = 'processing'`,
    input.at, PROVIDER, input.eventId, input.attemptId).run();
  const receipt = await getReceipt(db, input.eventId);
  if ((updated.meta && updated.meta.changes) !== 1) return { code: 'stale-attempt', receipt };
  return { code: 'accepted', receipt };
}

export async function processReceiptEvent(db, input, opts = {}) {
  const claim = await claimForProcessing(db, input);
  if (claim.code !== 'claimed') return claim;
  if (input.kind === 'refund') {
    await applyRefund(db, input, { stopBeforeEntitlement: true, failInBatch: opts.failInBatch });
    if (opts.stopBeforeEntitlement) return { code: 'stopped-before-entitlement', receipt: await getReceipt(db, input.eventId) };
    await applyRefundEntitlement(db, input);
  } else if (input.kind === 'grant') {
    await one(db, 'INSERT OR IGNORE INTO idempotency (provider, key, kind, created_at) VALUES (?, ?, ?, ?)', PROVIDER, 'grant:' + input.eventId, 'grant', input.at).run();
    if (opts.stopBeforeEntitlement) return { code: 'stopped-before-entitlement', receipt: await getReceipt(db, input.eventId) };
    await grantEntitlement(db, input);
  } else throw new Error('unsupported-kind');
  if (opts.stopBeforeReceipt) return { code: 'stopped-before-receipt', receipt: await getReceipt(db, input.eventId) };
  return finishIfOwner(db, input);
}
