const MAX_LIMIT = 50;
const MAX_OFFSET = 10000;

export function pageParams(url) {
  const limitRaw = url.searchParams.has('limit') ? url.searchParams.get('limit') : '20';
  const offsetRaw = url.searchParams.has('offset') ? url.searchParams.get('offset') : '0';
  if (!/^\d{1,3}$/.test(limitRaw || '') || !/^\d{1,6}$/.test(offsetRaw || '')) return null;
  const limit = Number(limitRaw);
  const offset = Number(offsetRaw);
  if (limit < 1 || limit > MAX_LIMIT || offset > MAX_OFFSET) return null;
  return { limit, offset };
}

function money(cents) {
  const value = Number(cents || 0);
  const abs = Math.abs(value);
  return (value < 0 ? '-' : '') + Math.floor(abs / 100) + '.' + String(abs % 100).padStart(2, '0');
}

function paymentRow(row) {
  return {
    provider: row.provider,
    providerPaymentId: row.provider_payment_id,
    accountId: row.account_id,
    amount: money(row.amount_cents),
    refunded: money(row.refunded_cents),
    currency: row.currency,
    status: row.status,
    subscriptionId: row.subscription_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function all(db, sql, ...binds) {
  const result = await db.prepare(sql).bind(...binds).all();
  return result.results || [];
}

async function first(db, sql, ...binds) {
  return db.prepare(sql).bind(...binds).first();
}

export async function overview(db) {
  const payments = await first(db, 'SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents), 0) AS amount_cents, COALESCE(SUM(refunded_cents), 0) AS refunded_cents FROM payments');
  const monthly = await first(db, "SELECT COUNT(*) AS n FROM subscriptions WHERE offer_code = 'pro-monthly'");
  const yearly = await first(db, "SELECT COUNT(*) AS n FROM subscriptions WHERE offer_code = 'pro-yearly'");
  const lifetime = await first(db, "SELECT COUNT(*) AS n FROM entitlements WHERE offer_code = 'pro-lifetime' AND active_until IS NULL");
  const refunds = await first(db, 'SELECT COALESCE(SUM(amount_cents), 0) AS cents FROM refunds WHERE accepted = 1');
  const disputes = await first(db, "SELECT COUNT(*) AS n FROM dispute_cases WHERE status = 'open'");
  const notices = await first(db, 'SELECT COUNT(*) AS n FROM reconciliation_notices');
  const stuck = await first(db, "SELECT COUNT(*) AS n FROM receipts WHERE state != 'accepted' OR stage != 'final'");
  return {
    payments: payments.n,
    paymentTotal: money(payments.amount_cents),
    refundedTotal: money(payments.refunded_cents),
    acceptedRefundTotal: money(refunds.cents),
    monthlySubscriptions: monthly.n,
    yearlySubscriptions: yearly.n,
    historicalLifetime: lifetime.n,
    openDisputes: disputes.n,
    reconciliationNotices: notices.n,
    stuckReceipts: stuck.n,
  };
}

export async function accountSearch(db, accountId) {
  if (!accountId || accountId.length > 80) return null;
  const payments = await all(db, `SELECT provider, provider_payment_id, account_id, amount_cents, refunded_cents, currency, status, subscription_id, created_at, updated_at
    FROM payments WHERE account_id = ? ORDER BY created_at, provider_payment_id LIMIT 50`, accountId);
  const subscriptions = await all(db, `SELECT provider, provider_subscription_id, offer_code, status, current_period_end, cancel_at_period_end, created_at, updated_at
    FROM subscriptions WHERE account_id = ? ORDER BY created_at LIMIT 50`, accountId);
  const entitlements = await all(db, `SELECT source, source_id, offer_code, active_until, revoked_at, reason, updated_at
    FROM entitlements WHERE account_id = ? ORDER BY source, source_id LIMIT 50`, accountId);
  const history = await all(db, `SELECT action, source, source_id, reason, event_id, at
    FROM entitlement_history WHERE account_id = ? ORDER BY id LIMIT 50`, accountId);
  const notices = await all(db, `SELECT n.linkage_error, n.ref, n.created_at, n.provider_payment_id
    FROM reconciliation_notices n JOIN payments p ON p.provider = n.provider AND p.provider_payment_id = n.provider_payment_id
    WHERE p.account_id = ? ORDER BY n.id LIMIT 50`, accountId);
  return {
    accountId,
    payments: payments.map(paymentRow),
    subscriptions: subscriptions.map(subscriptionRow),
    entitlements: entitlements.map(entitlementRow),
    history,
    notices,
  };
}

function subscriptionRow(row) {
  return {
    provider: row.provider,
    subscriptionId: row.provider_subscription_id,
    offerCode: row.offer_code,
    status: row.status,
    paidThrough: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    historicalLifetime: false,
  };
}

function entitlementRow(row) {
  const historicalLifetime = row.offer_code === 'pro-lifetime' && row.active_until == null;
  return {
    source: row.source,
    sourceId: row.source_id,
    offerCode: row.offer_code,
    activeUntil: row.active_until,
    revokedAt: row.revoked_at,
    reason: row.reason,
    updatedAt: row.updated_at,
    historicalLifetime,
    label: historicalLifetime ? 'Historical Lifetime' : row.offer_code,
  };
}

export async function ledger(db, page, status) {
  const where = status ? 'WHERE status = ?' : '';
  const binds = status ? [status, page.limit, page.offset] : [page.limit, page.offset];
  const rows = await all(db, `SELECT provider, provider_payment_id, account_id, amount_cents, refunded_cents, currency, status, subscription_id, created_at, updated_at
    FROM payments ${where} ORDER BY created_at, provider_payment_id LIMIT ? OFFSET ?`, ...binds);
  const ids = rows.map(row => row.provider_payment_id);
  let refunds = [];
  let disputes = [];
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    refunds = await all(db, `SELECT provider_payment_id, provider_refund_id, amount_cents, currency, accepted, linkage_error, created_at FROM refunds WHERE provider_payment_id IN (${marks}) ORDER BY created_at LIMIT 100`, ...ids);
    disputes = await all(db, `SELECT provider_payment_id, provider_dispute_id, status FROM dispute_cases WHERE provider_payment_id IN (${marks}) ORDER BY provider_dispute_id LIMIT 100`, ...ids);
  }
  return { payments: rows.map(paymentRow), refunds, disputes, limit: page.limit, offset: page.offset };
}

export async function subscriptions(db, page) {
  const rows = await all(db, `SELECT provider, provider_subscription_id, offer_code, status, current_period_end, cancel_at_period_end, account_id, created_at, updated_at
    FROM subscriptions ORDER BY created_at, provider_subscription_id LIMIT ? OFFSET ?`, page.limit, page.offset);
  const lifetime = await all(db, `SELECT account_id, source, source_id, offer_code, active_until, revoked_at, reason, updated_at
    FROM entitlements WHERE offer_code = 'pro-lifetime' AND active_until IS NULL ORDER BY account_id LIMIT ?`, page.limit);
  const ids = rows.map(row => row.provider_subscription_id);
  let periods = [];
  let activity = [];
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    periods = await all(db, `SELECT provider_subscription_id, event_id, offer_code, period_end, created_at FROM subscription_periods WHERE provider_subscription_id IN (${marks}) ORDER BY period_end LIMIT 100`, ...ids);
    activity = await all(db, `SELECT provider_subscription_id, event_id, activity, period_end, created_at FROM subscription_activity WHERE provider_subscription_id IN (${marks}) ORDER BY created_at LIMIT 100`, ...ids);
  }
  return { subscriptions: rows.map(subscriptionRow), historicalLifetime: lifetime.map(entitlementRow), periods, activity, limit: page.limit, offset: page.offset };
}

export async function refundsAndDisputes(db, page) {
  const refunds = await all(db, `SELECT provider_refund_id, provider_payment_id, amount_cents, currency, accepted, counted, linkage_error, created_at
    FROM refunds ORDER BY created_at, provider_refund_id LIMIT ? OFFSET ?`, page.limit, page.offset);
  const reversals = await all(db, `SELECT provider_reversal_id, provider_refund_id, created_at FROM refund_reversals ORDER BY created_at LIMIT ?`, page.limit);
  const chargebacks = await all(db, `SELECT provider_chargeback_id, provider_payment_id, created_at FROM chargebacks ORDER BY created_at LIMIT ?`, page.limit);
  const cases = await all(db, `SELECT provider_dispute_id, provider_payment_id, status, created_at, updated_at FROM dispute_cases ORDER BY created_at LIMIT ? OFFSET ?`, page.limit, page.offset);
  const ids = cases.map(row => row.provider_dispute_id);
  let events = [];
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    events = await all(db, `SELECT provider_dispute_id, provider_case_event_id, event_type, created_at FROM dispute_events WHERE provider_dispute_id IN (${marks}) ORDER BY created_at LIMIT 100`, ...ids);
  }
  return {
    refunds: refunds.map(row => ({ ...row, amount: money(row.amount_cents), accepted: row.accepted === 1 })),
    reversals,
    chargebacks,
    disputes: cases,
    disputeEvents: events,
    limit: page.limit,
    offset: page.offset,
  };
}

export async function receipts(db, page) {
  const rows = await all(db, `SELECT provider, event_id, state, stage, attempt_id, lease_until, result_code, created_at, updated_at
    FROM receipts ORDER BY created_at, event_id LIMIT ? OFFSET ?`, page.limit, page.offset);
  return { receipts: rows, limit: page.limit, offset: page.offset };
}

export async function reconciliation(db, page) {
  const rows = await all(db, `SELECT provider, provider_payment_id, linkage_error, ref, created_at FROM reconciliation_notices ORDER BY id LIMIT ? OFFSET ?`, page.limit, page.offset);
  return { notices: rows.map(row => ({ ...row, severity: row.linkage_error === 'account-mismatch' ? 'high' : 'review', resolved: false })), limit: page.limit, offset: page.offset };
}

export async function audit(db, page) {
  const rows = await all(db, `SELECT id, account_id, action, source, source_id, reason, event_id, at FROM audit_log ORDER BY id LIMIT ? OFFSET ?`, page.limit, page.offset);
  return { audit: rows, limit: page.limit, offset: page.offset };
}

export async function health(db) {
  await first(db, 'SELECT 1 AS ok');
  const versions = await all(db, 'SELECT version FROM schema_migrations ORDER BY version');
  const outbox = await first(db, 'SELECT COUNT(*) AS n FROM outbox');
  const notices = await first(db, 'SELECT COUNT(*) AS n FROM reconciliation_notices');
  const processing = await first(db, "SELECT COUNT(*) AS n FROM receipts WHERE state = 'processing'");
  return {
    d1: 'ok',
    schemaVersions: versions.map(row => row.version),
    outboxBacklog: outbox.n,
    reconciliationBacklog: notices.n,
    processingReceipts: processing.n,
  };
}
