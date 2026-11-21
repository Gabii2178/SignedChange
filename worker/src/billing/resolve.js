import { proStatus } from '../docs.js';
import { BillingError } from './errors.js';
function activeRow(row, now) {
  if (!row || row.revokedAt) return false;
  if (row.activeUntil == null) return true;
  return row.activeUntil > now;
}

export async function resolveEntitlement(env, account, store, now = Date.now()) {
  const legacy = await proStatus(env, account);
  const tx = await store.begin('acct:' + account.id);
  let index;
  let rows;
  try {
    index = await tx.get('entindex');
    rows = [];
    for (const item of (index && index.items) || []) {
      const row = await tx.get('ent:' + item.source + ':' + item.sourceId);
      if (!row) throw new BillingError('index-gap', 'missing entitlement');
      rows.push(row);
    }
    await tx.abort();
  } catch (error) {
    try { await tx.abort(); } catch { /* already settled */ }
    throw error;
  }
  const live = rows.filter(row => activeRow(row, now));
  const lifetime = (legacy && legacy.plan === 'lifetime') || live.some(row => row.offerCode === 'pro-lifetime' && row.activeUntil == null);
  const yearly = live.some(row => row.offerCode === 'pro-yearly');
  const monthly = (legacy && legacy.plan === 'monthly') || live.some(row => row.offerCode === 'pro-monthly');
  let plan = null;
  if (lifetime) plan = 'lifetime';
  else if (yearly) plan = 'yearly';
  else if (monthly) plan = 'monthly';
  else if (legacy && legacy.plan === 'gift') plan = 'gift';
  const pro = legacy != null || live.length > 0;
  return { pro: plan != null || pro, plan: plan || (pro ? legacy.plan : null), legacy, rows };
}
