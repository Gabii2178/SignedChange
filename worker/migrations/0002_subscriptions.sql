CREATE TABLE IF NOT EXISTS subscription_periods (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  provider_subscription_id TEXT NOT NULL,
  provider_payment_id TEXT,
  account_id TEXT NOT NULL,
  offer_code TEXT NOT NULL,
  period_end INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, event_id)
);

CREATE TABLE IF NOT EXISTS subscription_activity (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  provider_subscription_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  activity TEXT NOT NULL,
  offer_code TEXT,
  period_end INTEGER,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, event_id)
);

CREATE INDEX IF NOT EXISTS subscription_periods_sub ON subscription_periods (provider, provider_subscription_id);
CREATE INDEX IF NOT EXISTS subscription_activity_sub ON subscription_activity (provider, provider_subscription_id);

INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES ('0002_subscriptions', '2026-11-14T02:40:00.000Z');
