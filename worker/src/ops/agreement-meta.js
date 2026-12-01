// R7: minimal agreement metadata for support staff. Allow-list only: nothing outside this object
// is ever returned, so agreement text, titles, party names, contact details, prices, signatures,
// photos, hashes, signing tokens and invitation addresses can never reach the console.
const ID = /^[\w-]{16,40}$/;
const iso = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v))) ? new Date(v).toISOString() : (typeof v === 'number' && v > 0 ? new Date(v).toISOString() : null);
const STATUSES = new Set(['draft', 'pending', 'signed', 'declined', 'cancelled', 'confirming']);

export function agreementIdOk(id) { return typeof id === 'string' && ID.test(id); }

// kv: the agreements KV (env.PAYMENTS). Returns null when no such agreement exists.
export async function agreementMeta(kv, id) {
  if (!kv || !agreementIdOk(id)) return null;
  const doc = await kv.get('doc:' + id, 'json');
  if (!doc) return null;
  const deliveries = [];
  try {
    const listed = await kv.list({ prefix: 'invite:' + id + ':', limit: 20 });
    for (const k of listed.keys || []) {
      const row = await kv.get(k.name, 'json');
      if (row) deliveries.push({ at: iso(row.at), accepted: row.ok === true, transport: ['fake', 'resend', 'none'].includes(row.transport) ? row.transport : 'other', error: typeof row.error === 'string' ? row.error.replace(/[^a-z-]/g, '').slice(0, 40) : null });
    }
  } catch { /* delivery state unavailable; metadata still returned */ }
  return {
    id: doc.id === id ? id : id,
    status: STATUSES.has(doc.status) ? doc.status : 'unknown',
    mode: doc.mode === 'inperson' ? 'inperson' : doc.mode === 'remote' ? 'remote' : 'unknown',
    format: doc.v === 3 ? 'v3' : 'v2',
    version: Number.isInteger(doc.version) ? doc.version : 1,
    createdAt: iso(doc.created),
    sentAt: iso(doc.sentAt),
    linkExpiresAt: doc.status === 'pending' ? iso(doc.signExp) : null,
    signedAt: iso(doc.signedAt),
    declinedAt: iso(doc.declinedAt),
    cancelledAt: iso(doc.cancelledAt),
    attachmentCount: Array.isArray(doc.atts) ? doc.atts.length : 0,
    invitationDeliveries: deliveries,
  };
}
