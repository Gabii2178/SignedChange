// Phase E (agreement lifecycle) regression suite. Local Miniflare only: no preview, no production, no mail, no payment.
// Every scenario uses its own CF-Connecting-IP so the per-IP limiter in index.js cannot leak between checks
// (that leak is the proven root cause of GAP-A5-5; see docs/V2_PHASE_E_AGREEMENT_LIFECYCLE_REPORT.md).
// Result lines: PASS / FAIL / XFAIL (known defect recorded as a proposal, not fixed here). Exit 1 on any FAIL.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const png2 = (() => { const b = Buffer.from(png.slice(22), 'base64'); b[b.length - 20] ^= 0x01; return 'data:image/png;base64,' + b.toString('base64'); })();
const O = 'http://127.0.0.1:8799';
const base = { SITE_ORIGIN: O, RECEIVER_EMAIL: 'x@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'phase-e' };
const make = (extra = {}) => new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, bindings: { ...base, ...extra } });
const mf = make();
const KV = await mf.getKVNamespace('PAYMENTS');
const counts = { PASS: 0, FAIL: 0, XFAIL: 0 };
const t = (name, ok, detail = '') => { const k = ok ? 'PASS' : 'FAIL'; counts[k]++; console.log(k + ' ' + name + (detail ? ' (' + detail + ')' : '')); };
const xfail = (name, detail) => { counts.XFAIL++; console.log('XFAIL ' + name + ' (' + detail + ')'); };
let ipN = 0;
const J = async r => { const txt = await r.text(); try { return { s: r.status, ...JSON.parse(txt) }; } catch { return { s: r.status, raw: txt.slice(0, 8), type: r.headers.get('content-type') }; } };
function client(m) {
  const ip = 'phase-e-' + (++ipN);
  const req = (p, o = {}) => m.dispatchFetch(O + p, { method: o.method || 'GET', body: o.body ? JSON.stringify(o.body) : undefined, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(o.a ? { Authorization: 'Bearer ' + o.a.id + '.' + o.a.key } : {}) } });
  return { req, j: async (p, o) => J(await req(p, o)) };
}
const fields = (x = {}) => ({ biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Add a shut-off valve', price: '120.00', currency: 'USD', date: '2026-11-07', title: 'Valve change', ...x });
const link = u => { const q = new URL(String(u).replace('#', '?')); return { d: q.searchParams.get('d'), t: q.searchParams.get('t'), v: q.searchParams.get('v') }; };
async function remoteDoc(c, a, extra = {}) {
  const r = await c.j('/doc/create', { method: 'POST', a, body: { v: 3, template: 'custom', mode: 'remote', creatorSig: png, fields: fields(extra.fields), ...(extra.attachments ? { attachments: extra.attachments } : {}) } });
  return { ...r, ...link(r.signUrl || 'http://x/#d=&t=') };
}
const sign = (c, doc, name = 'Bob', sig = png) => c.j('/doc/sign', { method: 'POST', body: { d: doc.d, t: doc.t, sig, name, agree: true, hash: doc.hash } });
const pdfOf = (c, d, o = {}) => c.j('/doc/pdf?d=' + d + (o.v ? '&v=' + o.v : ''), { a: o.a });
const kvDoc = async id => JSON.parse(await KV.get('doc:' + id));
const acctFor = async c => c.j('/account/new', { method: 'POST' });

// ---------- A. GAP-A5-6 owner PDF 503 hypothesis matrix ----------
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const ok = await pdfOf(c, doc.d, { a });
  t('A0 owner PDF of a freshly created pending document is a PDF', ok.s === 200 && ok.raw === '%PDF-1.7'.slice(0, 8), ok.s + ' ' + ok.raw);
  const saved = await KV.get('doc:' + doc.d);
  await KV.delete('doc:' + doc.d); // simulate a KV read that does not yet see the body (no lifecycle record yet)
  const missing = await pdfOf(c, doc.d, { a });
  t('A1 KV body not visible, no lifecycle record: owner PDF is 404, not 503', missing.s === 404, missing.s + ' ' + (missing.error || ''));
  await KV.put('doc:' + doc.d, saved);
  const back = await pdfOf(c, doc.d, { a });
  t('A1b body visible again: owner PDF is a PDF', back.s === 200 && String(back.raw).startsWith('%PDF'), String(back.s));
}
{
  const c = client(mf); const a = await acctFor(c);
  const draft = await c.j('/doc/draft', { method: 'POST', a, body: { template: 'custom', fields: fields() } });
  const draftBody = await KV.get('doc:' + draft.id);
  const sent = await c.j('/doc/send', { method: 'POST', a, body: { d: draft.id, template: 'custom', fields: fields(), creatorSig: png, baseHash: draft.hash } });
  t('A2 draft is sent (lifecycle record now exists)', sent.s === 200 && sent.status === 'pending', sent.s + ' ' + (sent.error || ''));
  const first = await pdfOf(c, draft.id, { a });
  t('A2b first owner PDF right after send (local, consistent KV) is a PDF', first.s === 200 && String(first.raw).startsWith('%PDF'), String(first.s));
  const sentBody = await KV.get('doc:' + draft.id);
  await KV.delete('doc:' + draft.id);
  const gone = await pdfOf(c, draft.id, { a });
  t('A3 after send, KV body not visible: owner PDF is 404, not 503', gone.s === 404, gone.s + ' ' + (gone.error || ''));
  await KV.put('doc:' + draft.id, draftBody); // simulate a stale read of the pre-send draft body
  const stale = await pdfOf(c, draft.id, { a });
  t('A4 after send, stale pre-send draft body visible: owner PDF is not 503 (' + stale.s + ')', stale.s !== 503, stale.s + ' ' + (stale.error || stale.raw || ''));
  await KV.put('doc:' + draft.id, sentBody);
}
{
  const down = make({ SC_TEST_FAULT: 'do-down' });
  const c = client(down); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const r = await pdfOf(c, doc.d, { a });
  t('A5 lifecycle object unreachable: owner PDF is 503 with the app JSON body', r.s === 503 && /coordination is unavailable/i.test(r.error || ''), r.s + ' ' + (r.error || ''));
  await down.dispose();
}
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a, { attachments: [png, png2] });
  const times = [];
  for (let i = 0; i < 3; i++) { const s = performance.now(); const r = await pdfOf(c, doc.d, { a }); times.push(Math.round(performance.now() - s) + 'ms/' + r.s); }
  console.log('INFO A6 local wall time for owner PDF with 2 photos (first, second, third): ' + times.join(' '));
}
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const pendingBody = await KV.get('doc:' + doc.d);
  const s = await sign(c, doc);
  await KV.put('doc:' + doc.d, pendingBody); // stale pre-sign body after a signature
  const r = await pdfOf(c, doc.d, { a });
  t('A7 signed, KV still shows pending body: owner PDF served from the lifecycle snapshot (' + r.s + ')', s.s === 200 && r.s === 200 && String(r.raw).startsWith('%PDF'), r.s + ' ' + (r.error || ''));
  const stored = await kvDoc(doc.d);
  t('A7b the stale read heals KV back to the signed record', stored.status === 'signed', stored.status);
}

// ---------- B. lifecycle transitions ----------
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  t('B1 remote create is pending with a 14-day link', doc.s === 200 && doc.status === 'pending' && Date.parse(doc.expires) - Date.now() > 13 * 86400e3, doc.status);
  const cancel = await c.j('/doc/cancel', { method: 'POST', a, body: { d: doc.d } });
  t('B2 owner cancel of a pending document', cancel.s === 200, String(cancel.s));
  const after = await sign(c, doc);
  t('B2b signing after cancel is refused (410 cancelled)', after.s === 410 || after.s === 404, after.s + ' ' + (after.code || ''));
  const dec = await c.j('/doc/decline', { method: 'POST', body: { d: doc.d, t: doc.t, reason: 'too late now', name: 'Bob' } });
  t('B2c decline after cancel is refused', dec.s === 410 || dec.s === 404, String(dec.s));
  const again = await c.j('/doc/cancel', { method: 'POST', a, body: { d: doc.d } });
  t('B2d second cancel is 409, status stays cancelled', again.s === 409 && (await kvDoc(doc.d)).status === 'cancelled', String(again.s));
}
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const dec = await c.j('/doc/decline', { method: 'POST', body: { d: doc.d, t: doc.t, reason: 'Price is wrong', name: 'Bob' } });
  t('B3 signer declines with a reason', dec.s === 200 && (await kvDoc(doc.d)).declineReason === 'Price is wrong', String(dec.s));
  const s = await sign(c, doc);
  t('B3b sign after decline is 410', s.s === 410, String(s.s));
  const cancel = await c.j('/doc/cancel', { method: 'POST', a, body: { d: doc.d } });
  t('B3c cancel after decline is 409 and keeps declined', cancel.s === 409 && (await kvDoc(doc.d)).status === 'declined', String(cancel.s));
}
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const s = await sign(c, doc);
  t('B4 signer signs, gets a view key and a signed-record fingerprint', s.s === 200 && !!s.viewKey && /^[a-f0-9]{64}$/.test(s.finalHash || ''), String(s.s));
  const other = await sign(c, doc, 'Mallory', png2);
  t('B4b a different second signature is refused and the fingerprint is unchanged', other.s === 410 && (await kvDoc(doc.d)).finalHash === s.finalHash, String(other.s));
  const cancel = await c.j('/doc/cancel', { method: 'POST', a, body: { d: doc.d } });
  t('B4c cancel after sign is 409', cancel.s === 409, String(cancel.s));
  const ver = await c.j('/doc/verify?id=' + doc.d);
  t('B4d public verify shows signed with matching fingerprints', ver.s === 200 && ver.status === 'signed' && ver.finalHash === s.finalHash, ver.s + ' ' + ver.status);
  const del = await c.j('/doc/cancel', { method: 'POST', a, body: { d: doc.d, action: 'delete' } });
  const ver2 = await c.j('/doc/verify?id=' + doc.d);
  const me = await c.j('/account/me', { a });
  t('B5 owner delete of a signed record: verify 404 and list omits it', del.s === 200 && ver2.s === 404 && !me.docs.some(x => x.id === doc.d), del.s + '/' + ver2.s);
}
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const counter = await c.j('/doc/counter', { method: 'POST', body: { d: doc.d, t: doc.t, baseHash: doc.hash, template: 'custom', fields: fields({ price: '150.00' }) } });
  t('B6 signer proposes a revision: version 2 with a new link', counter.s === 200 && counter.version === 2 && !!counter.signUrl, counter.s + ' ' + (counter.error || ''));
  const oldLink = await c.j('/doc/get?d=' + doc.d + '&t=' + doc.t);
  t('B6b the version-1 signing link no longer opens', oldLink.s === 404 || oldLink.s === 410, String(oldLink.s));
  const v2 = { ...link(counter.signUrl), hash: counter.hash };
  const early = await sign(c, v2);
  t('B6c version 2 cannot be signed before the sender approves it', early.s === 409, early.s + ' ' + (early.error || ''));
  const acc = await c.j('/doc/accept', { method: 'POST', a, body: { d: doc.d, hash: counter.hash, sig: png } });
  const fin = await sign(c, v2);
  const hist = await c.j('/doc/history?d=' + doc.d, { a });
  t('B6d sender approves v2, signer signs v2, owner history has create/counter/accept', acc.s === 200 && fin.s === 200 && ['create', 'counter', 'accept'].every(x => hist.history.some(h => h.action === x)), acc.s + '/' + fin.s + ' ' + (hist.history || []).map(h => h.action).join(','));
  const cmp = await c.j('/doc/compare?d=' + doc.d + '&left=' + doc.hash + '&right=' + counter.hash, { a });
  t('B6e owner field comparison lists the price change', cmp.s === 200 && cmp.changes.some(x => /price/i.test(JSON.stringify(x))), String(cmp.s));
}

// ---------- C. concurrency ----------
{
  let bad = 0;
  for (let round = 0; round < 5; round++) {
    const c = client(mf); const a = await acctFor(c);
    const doc = await remoteDoc(c, a);
    const outs = await Promise.all(['Bob', 'Bobby', 'Robert', 'B. Smith', 'Rob'].map((n, i) => sign(c, doc, n, i % 2 ? png2 : png)));
    const wins = outs.filter(o => o.s === 200);
    const stored = await kvDoc(doc.d);
    if (!(wins.length === 1 && stored.status === 'signed' && stored.finalHash === wins[0].finalHash && outs.every(o => o.s === 200 || o.s === 410 || o.s === 409))) { bad++; console.log('  round ' + round + ' ' + outs.map(o => o.s).join(',')); }
  }
  t('C1 five different simultaneous signatures: exactly one wins, KV matches it (5 rounds)', bad === 0, bad + ' bad rounds');
}
{
  let bad = 0;
  for (let round = 0; round < 8; round++) {
    const c = client(mf); const a = await acctFor(c);
    const doc = await remoteDoc(c, a);
    const [s, x] = await Promise.all([sign(c, doc), c.j('/doc/cancel', { method: 'POST', a, body: { d: doc.d } })]);
    const stored = await kvDoc(doc.d);
    const st = await c.j('/doc/status?d=' + doc.d, { a });
    const consistent = (s.s === 200 && x.s !== 200 && stored.status === 'signed' && st.status === 'signed') || (x.s === 200 && s.s !== 200 && stored.status === 'cancelled' && st.status === 'cancelled');
    if (!consistent) { bad++; console.log('  round ' + round + ' sign ' + s.s + ' cancel ' + x.s + ' kv ' + stored.status + ' status ' + st.status); }
  }
  t('C2 sign racing cancel: one authoritative outcome in responses, KV and status (8 rounds)', bad === 0, bad + ' bad rounds');
}

{
  // GAP-E-RACE-1 regression: same signature image, different typed names, sent at once with one link.
  let bad = 0;
  for (let round = 0; round < 20; round++) {
    const c = client(mf); const a = await acctFor(c);
    const doc = await remoteDoc(c, a);
    const names = ['Bob', 'Bobby', 'Robert', 'Bo', 'Rob', 'Roberto'];
    const outs = await Promise.all(names.map(n => sign(c, doc, n, png)));
    const wins = outs.map((o, i) => ({ ...o, name: names[i] })).filter(o => o.s === 200);
    const stored = await kvDoc(doc.d);
    const v = await c.j('/doc/verify?id=' + doc.d);
    if (!(wins.length === 1 && stored.signerName === wins[0].name && stored.finalHash === wins[0].finalHash && v.s === 200)) { bad++; console.log('  round ' + round + ' ' + outs.map(o => o.s).join(',') + ' stored ' + stored.signerName + ' verify ' + v.s); }
  }
  t('C3 same image, different names at once: one success, stored name is the winner, record still verifies (20 rounds)', bad === 0, bad + ' bad rounds');
}
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const outs = await Promise.all([0, 1, 2].map(() => sign(c, doc)));
  const keys = new Set(outs.filter(o => o.s === 200).map(o => o.viewKey));
  t('C4 an identical double-submit still returns the same view key to each copy (retry semantics kept)', outs.every(o => o.s === 200) && keys.size === 1, outs.map(o => o.s).join(','));
}

// ---------- D. access control ----------
{
  const c = client(mf); const a = await acctFor(c); const b = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const s = await sign(c, doc);
  const owner = await pdfOf(c, doc.d, { a });
  const otherAcct = await pdfOf(c, doc.d, { a: b });
  const anon = await pdfOf(c, doc.d);
  const viewer = await pdfOf(c, doc.d, { v: s.viewKey });
  const wrongView = await pdfOf(c, doc.d, { v: 'x'.repeat(32) });
  const tokenAsView = await pdfOf(c, doc.d, { v: doc.t });
  t('D1 PDF: owner and view key get a PDF; other account, no auth, wrong key, signing token all 404',
    owner.s === 200 && viewer.s === 200 && otherAcct.s === 404 && anon.s === 404 && wrongView.s === 404 && tokenAsView.s === 404,
    [owner, viewer, otherAcct, anon, wrongView, tokenAsView].map(r => r.s).join(','));
  const ver = await c.req('/doc/verify?id=' + doc.d).then(r => r.text());
  t('D2 public verify does not expose the change text, price, contact or signature images', !/shut-off valve|120\.00|bob@example|data:image/i.test(ver));
  const x1 = await c.j('/doc/cancel', { method: 'POST', a: b, body: { d: doc.d, action: 'delete' } });
  t('D3 another account cannot delete the record (404) and it stays signed', x1.s === 404 && (await kvDoc(doc.d)).status === 'signed', String(x1.s));
  const h1 = await c.j('/doc/history?d=' + doc.d, { a: b });
  const h2 = await c.j('/doc/compare?d=' + doc.d + '&left=' + doc.hash + '&right=' + doc.hash, { a: b });
  const st = await c.j('/doc/status?d=' + doc.d, { a: b });
  t('D4 another account gets 404 for history, compare and status', h1.s === 404 && h2.s === 404 && st.s === 404, [h1.s, h2.s, st.s].join(','));
}
{
  const c = client(mf); const a = await acctFor(c);
  const doc = await remoteDoc(c, a);
  const x = await c.j('/doc/cancel', { method: 'POST', body: { d: doc.d } });
  t('D5 cancel without an account key is refused and the link still works', (x.s === 401 || x.s === 404) && (await kvDoc(doc.d)).status === 'pending', String(x.s));
}

// ---------- E. integrity ----------
async function signedFixture(c, extra) { const a = await acctFor(c); const doc = await remoteDoc(c, a, extra); const s = await sign(c, doc); return { a, doc, s }; }
{
  const c = client(mf); const { a, doc } = await signedFixture(c);
  const body = await kvDoc(doc.d); body.fields.price = '1.00'; await KV.put('doc:' + doc.d, JSON.stringify(body));
  const v = await c.j('/doc/verify?id=' + doc.d); const p = await pdfOf(c, doc.d, { a });
  t('E1 edited amount in a signed record: verify and PDF return 409', v.s === 409 && p.s === 409, v.s + '/' + p.s);
}
{
  const c = client(mf); const { a, doc } = await signedFixture(c);
  const body = await kvDoc(doc.d); body.otherSig = png2; await KV.put('doc:' + doc.d, JSON.stringify(body));
  const v = await c.j('/doc/verify?id=' + doc.d); const p = await pdfOf(c, doc.d, { a });
  t('E2 swapped signer signature image: verify and PDF return 409', v.s === 409 && p.s === 409, v.s + '/' + p.s);
}
{
  const c = client(mf); const { a, doc } = await signedFixture(c);
  const body = await kvDoc(doc.d); body.signedAt = '2020-01-01T00:00:00.000Z'; await KV.put('doc:' + doc.d, JSON.stringify(body));
  const v = await c.j('/doc/verify?id=' + doc.d);
  t('E3 back-dated signing time: verify returns 409', v.s === 409, String(v.s));
}
{
  const c = client(mf); const { a, doc } = await signedFixture(c, { attachments: [png] });
  const body = await kvDoc(doc.d); const key = 'att:' + doc.d + ':h:' + body.atts[0].hash;
  t('E4a photo is stored content-addressed under att:{id}:h:{sha256}', !!(await KV.get(key)));
  await KV.put(key, png2);
  const v = await c.j('/doc/verify?id=' + doc.d); const p = await pdfOf(c, doc.d, { a });
  t('E4 replaced photo bytes: verify and PDF return 409', v.s === 409 && p.s === 409, v.s + '/' + p.s);
}

// ---------- F. V1 / old-record compatibility ----------
{
  // Shape written by origin/main (production code): v3 remote signed, photos at att:{id}:{index}, no content-addressed key.
  const c = client(mf); const { a, doc } = await signedFixture(c, { attachments: [png] });
  const body = await kvDoc(doc.d); const h = body.atts[0].hash;
  const blob = await KV.get('att:' + doc.d + ':h:' + h);
  await KV.delete('att:' + doc.d + ':h:' + h); await KV.put('att:' + doc.d + ':0', blob);
  const v = await c.j('/doc/verify?id=' + doc.d); const p = await pdfOf(c, doc.d, { a });
  t('F1 old index-keyed photo (att:{id}:0) still verifies and renders', v.s === 200 && p.s === 200, v.s + '/' + p.s);
  t('F1b the old photo is copied to its content-addressed key; the index key is kept', !!(await KV.get('att:' + doc.d + ':h:' + h)) && !!(await KV.get('att:' + doc.d + ':0')));
}
{
  // Non-v3 in-person document created through the current API (any client that omits v:3).
  const c = client(mf); const a = await acctFor(c);
  const r = await c.j('/doc/create', { method: 'POST', a, body: { template: 'custom', mode: 'inperson', creatorSig: png, otherSig: png, fields: fields() } });
  const stored = await kvDoc(r.id);
  const v = await c.j('/doc/verify?id=' + r.id); const p = await pdfOf(c, r.id, { a });
  t('F2 non-v3 in-person record created now has signature fingerprints and verifies', r.s === 200 && !!stored.otherSigHash && !!stored.finalHash && v.s === 200 && p.s === 200, 'create ' + r.s + ' verify ' + v.s + ' pdf ' + p.s);
}
{
  // Record shape already written by origin/main for a non-v3 in-person document: signed, otherSig, no otherSigHash / finalHash.
  const c = client(mf); const a = await acctFor(c);
  const r = await c.j('/doc/create', { method: 'POST', a, body: { template: 'custom', mode: 'inperson', creatorSig: png, otherSig: png, fields: fields() } });
  const legacy = await kvDoc(r.id); delete legacy.otherSigHash; delete legacy.finalHash; delete legacy.creatorSigHash; legacy.created = '2026-11-01T10:00:00.000Z'; await KV.put('doc:' + r.id, JSON.stringify(legacy));
  const v = await c.j('/doc/verify?id=' + r.id);
  // R10 (owner decision t318u): legacy records are NOT rewritten and NOT given invented fingerprints; they are labelled.
  t('F3 legacy non-v3 in-person record without fingerprints is served and labelled legacy-unverifiable (not a false integrity failure)', v.s === 200 && v.integrity === 'legacy-unverifiable' && /cannot be cryptographically verified/.test(v.integrityNote || ''), 'verify ' + v.s + ' ' + v.integrity);
  const p = await pdfOf(c, r.id, { a });
  t('F3a the owner PDF of a legacy record is produced (label drawn in the PDF)', p.s === 200 && p.raw === '%PDF-1.7'.slice(0, 8), 'pdf ' + p.s);
  t('F3b the legacy record body is not modified by reading it', JSON.stringify(await kvDoc(r.id)) === JSON.stringify(legacy));
  // Guard rails: the legacy label must not hide tampering or a missing fingerprint on a newer record.
  const tampered = { ...legacy, fields: { ...legacy.fields, desc: legacy.fields.desc + ' (edited)' } }; await KV.put('doc:' + r.id, JSON.stringify(tampered));
  const vt = await c.j('/doc/verify?id=' + r.id);
  t('F3c a legacy-shaped record whose text was changed is still an integrity failure (409)', vt.s === 409, 'verify ' + vt.s);
  const recent = { ...legacy, created: new Date().toISOString() }; await KV.put('doc:' + r.id, JSON.stringify(recent));
  const vr = await c.j('/doc/verify?id=' + r.id);
  t('F3d a record created after the cutoff without fingerprints is an integrity failure (409), not legacy', vr.s === 409, 'verify ' + vr.s);
  await KV.put('doc:' + r.id, JSON.stringify(legacy));
  const fresh = await c.j('/doc/verify?id=' + r.id);
  t('F3e a current fingerprinted record reports integrity "verified"', (await c.j('/doc/verify?id=' + (await c.j('/doc/create', { method: 'POST', a, body: { template: 'custom', mode: 'inperson', creatorSig: png, otherSig: png, fields: fields() } })).id)).integrity === 'verified' && fresh.integrity === 'legacy-unverifiable');
}

await mf.dispose();
console.log(`${counts.PASS}/${counts.PASS + counts.FAIL} passed, ${counts.XFAIL} known defect(s) recorded`);
process.exit(counts.FAIL ? 1 : 0);
