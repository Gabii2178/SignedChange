function clone(value) {
  return value == null ? value : structuredClone(value);
}

function openTx(committed, partition, release) {
  const current = committed.get(partition) || new Map();
  const snap = new Map(current);
  const buf = new Map();
  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    release();
  };
  return {
    async get(key) {
      if (buf.has(key)) return clone(buf.get(key));
      if (snap.has(key)) return clone(snap.get(key));
      return null;
    },
    put(key, value) {
      if (typeof key === 'string' && key.startsWith('audit:') && (snap.has(key) || buf.has(key))) {
        const error = new Error('conflict');
        error.code = 'conflict';
        throw error;
      }
      buf.set(key, clone(value));
    },
    async commit() {
      if (settled) return;
      const next = new Map(committed.get(partition) || []);
      for (const [key, value] of buf) next.set(key, value);
      committed.set(partition, next);
      finish();
    },
    async abort() {
      finish();
    },
  };
}

export function createStore() {
  const committed = new Map();
  const chain = new Map();
  return {
    async read(partition, key) {
      const rows = committed.get(partition);
      if (!rows || !rows.has(key)) return null;
      return clone(rows.get(key));
    },
    begin(partition) {
      const prev = chain.get(partition) || Promise.resolve();
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      chain.set(partition, prev.then(() => gate));
      return prev.then(() => openTx(committed, partition, release));
    },
  };
}

export async function withTx(store, partition, fn) {
  const tx = await store.begin(partition);
  try {
    const result = await fn(tx);
    await tx.commit();
    return result;
  } catch (error) {
    try { await tx.abort(); } catch { /* already settled */ }
    throw error;
  }
}
