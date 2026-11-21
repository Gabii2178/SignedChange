CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS receipts (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  state TEXT NOT NULL,
  stage TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  lease_until INTEGER NOT NULL,
  result_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (provider, event_id)
);

CREATE TABLE IF NOT EXISTS payments (
  provider TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  account_id TEXT,
  session_account_id TEXT,
  provider_account_id TEXT,
  session_id TEXT,
  subscription_id TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  refunded_cents INTEGER NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0 AND refunded_cents <= amount_cents),
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  linkage_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_payment_id)
);

CREATE TABLE IF NOT EXISTS refunds (
  provider TEXT NOT NULL,
  provider_refund_id TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  currency TEXT NOT NULL,
  accepted INTEGER NOT NULL CHECK (accepted IN (0, 1)),
  counted INTEGER NOT NULL CHECK (counted IN (0, 1)),
  linkage_error TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_refund_id),
  FOREIGN KEY (provider, provider_payment_id) REFERENCES payments (provider, provider_payment_id)
);

CREATE TABLE IF NOT EXISTS refund_reversals (
  provider TEXT NOT NULL,
  provider_reversal_id TEXT NOT NULL,
  provider_refund_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_reversal_id),
  FOREIGN KEY (provider, provider_refund_id) REFERENCES refunds (provider, provider_refund_id)
);

CREATE TABLE IF NOT EXISTS chargebacks (
  provider TEXT NOT NULL,
  provider_chargeback_id TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_chargeback_id),
  FOREIGN KEY (provider, provider_payment_id) REFERENCES payments (provider, provider_payment_id)
);

CREATE TABLE IF NOT EXISTS dispute_cases (
  provider TEXT NOT NULL,
  provider_dispute_id TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_dispute_id),
  FOREIGN KEY (provider, provider_payment_id) REFERENCES payments (provider, provider_payment_id)
);

CREATE TABLE IF NOT EXISTS dispute_events (
  provider TEXT NOT NULL,
  provider_case_event_id TEXT NOT NULL,
  provider_dispute_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_case_event_id),
  FOREIGN KEY (provider, provider_dispute_id) REFERENCES dispute_cases (provider, provider_dispute_id)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  provider TEXT NOT NULL,
  provider_subscription_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  session_id TEXT,
  initial_payment_id TEXT,
  offer_code TEXT NOT NULL,
  status TEXT NOT NULL,
  current_period_end INTEGER,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_subscription_id)
);

CREATE TABLE IF NOT EXISTS entitlements (
  account_id TEXT NOT NULL,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  offer_code TEXT,
  active_until INTEGER,
  revoked_at TEXT,
  reason TEXT,
  dispute_payment_id TEXT,
  reinstated_at TEXT,
  reinstated_by_event_id TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (account_id, source, source_id)
);

CREATE TABLE IF NOT EXISTS entitlement_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL,
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT,
  event_id TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency (
  provider TEXT NOT NULL,
  key TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, key)
);

CREATE TABLE IF NOT EXISTS reconciliation_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  provider_payment_id TEXT NOT NULL,
  linkage_error TEXT NOT NULL,
  ref TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (provider, provider_payment_id, linkage_error, ref)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT,
  action TEXT NOT NULL,
  source TEXT,
  source_id TEXT,
  reason TEXT,
  event_id TEXT,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_payment_id TEXT,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS payments_account ON payments (account_id);
CREATE INDEX IF NOT EXISTS refunds_payment ON refunds (provider, provider_payment_id);
CREATE INDEX IF NOT EXISTS dispute_cases_payment ON dispute_cases (provider, provider_payment_id);
CREATE INDEX IF NOT EXISTS entitlements_account ON entitlements (account_id);
CREATE INDEX IF NOT EXISTS outbox_payment ON outbox (provider, provider_payment_id);

INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES ('0001_billing', '2026-11-14T00:00:00.000Z');
