import { auditStatement } from './audit.js';
import { ASSIGNABLE_ROLES, isRole } from './roles.js';
import { cleanReason } from './redact.js';

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function listStaff(opsDb) {
  const result = await opsDb.prepare('SELECT id, email, role, active, updated_at FROM ops_staff ORDER BY id LIMIT 200').all();
  return { staff: (result.results || []).map(row => ({ id: row.id, email: row.email, role: row.role, active: row.active === 1, updatedAt: row.updated_at })) };
}

// Validates a confirmed admin action body: typed confirmation must equal the
// target id and a reason of at least 10 characters is required.
export function checkConfirmed(body) {
  if (!body || typeof body !== 'object') return 'A JSON body is required.';
  if (typeof body.staffId !== 'string' || !ID.test(body.staffId)) return 'A valid staffId is required.';
  if (body.confirm !== body.staffId) return 'Confirmation must repeat the target staffId.';
  if (cleanReason(body.reason).length < 10) return 'A reason of at least 10 characters is required.';
  return null;
}

async function target(opsDb, staffId) {
  return opsDb.prepare('SELECT id, role, active FROM ops_staff WHERE id = ?').bind(staffId).first();
}

// Returns { status, body } and writes the change and its audit row atomically.
export async function changeRole(opsDb, actor, body, ctx) {
  const problem = checkConfirmed(body);
  if (problem) return { status: 400, body: { ok: false, error: problem } };
  if (!ASSIGNABLE_ROLES.includes(body.role)) return { status: 400, body: { ok: false, error: 'That role cannot be assigned here.' } };
  if (body.staffId === actor.id) return { status: 403, body: { ok: false, error: 'You cannot change your own role.' } };
  const row = await target(opsDb, body.staffId);
  if (!row) return { status: 404, body: { ok: false, error: 'Staff member not found.' } };
  if (row.role === 'super_admin' || !isRole(row.role)) return { status: 403, body: { ok: false, error: 'This staff member is managed out of band.' } };
  const now = ctx.now;
  await opsDb.batch([
    opsDb.prepare('UPDATE ops_staff SET role = ?, sessions_valid_after = ?, updated_at = ? WHERE id = ?')
      .bind(body.role, Math.floor(now / 1000) + 1, new Date(now).toISOString(), row.id),
    auditStatement(opsDb, { now, actorId: actor.id, actorRole: actor.role, action: 'staff.role.change', targetType: 'staff', targetId: row.id + ':' + row.role + '->' + body.role, reason: body.reason, outcome: 'allowed', requestId: ctx.requestId }),
  ]);
  return { status: 200, body: { ok: true, staffId: row.id, role: body.role, sessionsInvalidated: true } };
}

export async function revokeStaff(opsDb, actor, body, ctx) {
  const problem = checkConfirmed(body);
  if (problem) return { status: 400, body: { ok: false, error: problem } };
  if (body.staffId === actor.id) return { status: 403, body: { ok: false, error: 'You cannot revoke yourself.' } };
  const row = await target(opsDb, body.staffId);
  if (!row) return { status: 404, body: { ok: false, error: 'Staff member not found.' } };
  if (row.role === 'super_admin') return { status: 403, body: { ok: false, error: 'This staff member is managed out of band.' } };
  const now = ctx.now;
  await opsDb.batch([
    opsDb.prepare('UPDATE ops_staff SET active = 0, sessions_valid_after = ?, updated_at = ? WHERE id = ?')
      .bind(Math.floor(now / 1000) + 1, new Date(now).toISOString(), row.id),
    auditStatement(opsDb, { now, actorId: actor.id, actorRole: actor.role, action: 'staff.revoke', targetType: 'staff', targetId: row.id, reason: body.reason, outcome: 'allowed', requestId: ctx.requestId }),
  ]);
  return { status: 200, body: { ok: true, staffId: row.id, active: false, sessionsInvalidated: true } };
}

export async function endOwnSessions(opsDb, actor, ctx) {
  const now = ctx.now;
  await opsDb.batch([
    opsDb.prepare('UPDATE ops_staff SET sessions_valid_after = ?, updated_at = ? WHERE id = ?').bind(Math.floor(now / 1000) + 1, new Date(now).toISOString(), actor.id),
    auditStatement(opsDb, { now, actorId: actor.id, actorRole: actor.role, action: 'session.end', targetType: 'staff', targetId: actor.id, outcome: 'allowed', requestId: ctx.requestId }),
  ]);
  return { status: 200, body: { ok: true } };
}
