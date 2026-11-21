import { withTx } from './store.js';

export const LEASE_MS = 30000;

export function eventPartition(provider, eventId) {
  return `event:${provider}:${eventId}`;
}

export async function casReceipt(store, provider, eventId, expectedAttemptId, mutate) {
  const partition = eventPartition(provider, eventId);
  const tx = await store.begin(partition);
  try {
    const receipt = await tx.get('receipt');
    if (!receipt) {
      await tx.abort();
      return 'missing';
    }
    if (receipt.attemptId !== expectedAttemptId) {
      await tx.abort();
      return 'stale-attempt';
    }
    tx.put('receipt', mutate(receipt));
    await tx.commit();
    return 'ok';
  } catch (error) {
    try { await tx.abort(); } catch { /* already settled */ }
    throw error;
  }
}

export async function putReceipt(store, provider, eventId, receipt) {
  return withTx(store, eventPartition(provider, eventId), async tx => {
    tx.put('receipt', receipt);
  });
}
