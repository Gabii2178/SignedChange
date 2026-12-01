import { cleanReason, redactString } from './redact.js';

// Append-only audit trail (ops_audit; UPDATE/DELETE are blocked by triggers).
// Records who, what, when, target, reason and outcome. Never records request
// headers, tokens, cookies, signing links or response bodies.
export function auditStatement(opsDb, entry) {
  const clip = (value, n) => (value == null ? null : redactString(String(value)).slice(0, n));
  return opsDb.prepare(`INSERT INTO ops_audit (at, actor_id, actor_role, action, target_type, target_id, reason, outcome, request_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    new Date(entry.now ?? Date.now()).toISOString(),
    clip(entry.actorId, 80),
    clip(entry.actorRole, 40),
    clip(entry.action, 60) || 'unknown',
    clip(entry.targetType, 40),
    clip(entry.targetId, 120),
    entry.reason ? cleanReason(entry.reason) : null,
    clip(entry.outcome, 20) || 'unknown',
    clip(entry.requestId, 64) || 'none',
  );
}

export async function writeAudit(opsDb, entry) {
  await auditStatement(opsDb, entry).run();
}

export async function readOpsAudit(opsDb, page) {
  const result = await opsDb.prepare(`SELECT id, at, actor_id, actor_role, action, target_type, target_id, reason, outcome, request_id
    FROM ops_audit ORDER BY id DESC LIMIT ? OFFSET ?`).bind(page.limit, page.offset).all();
  return { audit: result.results || [], limit: page.limit, offset: page.offset };
}
