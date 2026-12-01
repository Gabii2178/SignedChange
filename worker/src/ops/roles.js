// SignedChange Operations Console: roles and permissions (deny by default).
// A role grants only the permissions listed here. Unknown roles grant nothing.
// No role can read private agreement content: there is no permission for it. AGREEMENT_META_READ
// returns an allow-listed metadata object only (see agreement-meta.js).

export const PERMISSIONS = Object.freeze({
  OVERVIEW_READ: 'ops.overview.read',        // aggregate counts and totals only
  HEALTH_READ: 'ops.health.read',            // D1 reachability, schema version, backlog counts
  BILLING_LIST_READ: 'billing.list.read',    // payments, subscriptions, refunds/disputes lists
  ACCOUNT_LOOKUP: 'billing.account.lookup',  // one account's billing records; reason required, audited
  PIPELINE_READ: 'billing.pipeline.read',    // webhook receipts and reconciliation notices
  ENTITLEMENT_AUDIT_READ: 'billing.audit.read', // entitlement audit_log rows
  OPS_AUDIT_READ: 'ops.audit.read',          // the console's own audit trail
  STAFF_READ: 'staff.read',                  // list staff (no secrets)
  STAFF_MANAGE: 'staff.manage',              // change role / revoke staff; confirmation + reason required
  SELF_SESSION: 'self.session',              // see own role, end own session
  AGREEMENT_META_READ: 'agreement.meta.read', // one agreement's minimal metadata (id, status, timestamps, delivery state); reason required, audited. Never content.
});

const P = PERMISSIONS;

export const ROLES = Object.freeze({
  support_viewer: Object.freeze([P.SELF_SESSION, P.OVERVIEW_READ, P.HEALTH_READ]),
  support_agent: Object.freeze([P.SELF_SESSION, P.OVERVIEW_READ, P.HEALTH_READ, P.BILLING_LIST_READ, P.ACCOUNT_LOOKUP, P.AGREEMENT_META_READ]),
  ops_admin: Object.freeze([P.SELF_SESSION, P.OVERVIEW_READ, P.HEALTH_READ, P.BILLING_LIST_READ, P.ACCOUNT_LOOKUP,
    P.PIPELINE_READ, P.ENTITLEMENT_AUDIT_READ, P.OPS_AUDIT_READ, P.AGREEMENT_META_READ]),
  super_admin: Object.freeze([P.SELF_SESSION, P.OVERVIEW_READ, P.HEALTH_READ, P.BILLING_LIST_READ, P.ACCOUNT_LOOKUP,
    P.PIPELINE_READ, P.ENTITLEMENT_AUDIT_READ, P.OPS_AUDIT_READ, P.STAFF_READ, P.STAFF_MANAGE, P.AGREEMENT_META_READ]),
});

// Roles that the console API may assign. super_admin is provisioned out of band only,
// so no console session can create another super_admin (no in-band escalation).
export const ASSIGNABLE_ROLES = Object.freeze(['support_viewer', 'support_agent', 'ops_admin']);

export function isRole(role) {
  return typeof role === 'string' && Object.prototype.hasOwnProperty.call(ROLES, role);
}

export function can(role, permission) {
  if (!isRole(role)) return false;
  return ROLES[role].includes(permission);
}
