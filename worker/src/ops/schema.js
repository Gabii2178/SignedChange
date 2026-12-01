// Operations Console store (D1 binding OPS_DB). Separate from customer accounts
// (KV PAYMENTS) and from billing records (D1 billing database).
// Staff identities are email addresses verified by Cloudflare Access; no passwords
// or session secrets are stored here.
export const OPS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ops_staff (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    sessions_valid_after INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS ops_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor_id TEXT,
    actor_role TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    reason TEXT,
    outcome TEXT NOT NULL,
    request_id TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ops_audit_actor ON ops_audit (actor_id, id)`,
  `CREATE TRIGGER IF NOT EXISTS ops_audit_no_update BEFORE UPDATE ON ops_audit
    BEGIN SELECT RAISE(ABORT, 'ops_audit is append-only'); END`,
  `CREATE TRIGGER IF NOT EXISTS ops_audit_no_delete BEFORE DELETE ON ops_audit
    BEGIN SELECT RAISE(ABORT, 'ops_audit is append-only'); END`,
];

export async function applyOpsSchema(db) {
  await db.batch(OPS_SCHEMA.map(sql => db.prepare(sql)));
}
