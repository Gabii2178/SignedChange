// Test fixtures work only when OPS_STAFF_FIXTURES is "test-only".
// Production staff identities are not stored here. Provision them later in a
// staff store that is separate from customer accounts, with hashed secrets and
// MFA checked before a short-lived staff session is issued.
const FIXTURES = {
  'fixture-viewer': { id: 'staff-viewer', role: 'viewer' },
  'fixture-investigator': { id: 'staff-investigator', role: 'investigator' },
  'fixture-operator': { id: 'staff-operator', role: 'operator' },
};

export function customerIsStaff() {
  return false;
}

export function staffFromRequest(req, env) {
  if (!env || env.OPS_STAFF_FIXTURES !== 'test-only') return null;
  const header = req.headers.get('Authorization') || '';
  if (!header.startsWith('Staff ')) return null;
  const token = header.slice(6);
  if (token.includes('.') || token.length > 80) return null;
  return FIXTURES[token] || null;
}
