// Crash window for draft photos: new bytes can exist before the draft record changes.
// Local Miniflare only. SC_TEST_FAULT is a binding on one instance, not the shell.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const pngB = png.slice(0, 90) + 'B' + png.slice(91);
const O = 'https://signedchange-app.surge.sh';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
function mf(extra = {}) {
  return new Miniflare({
    scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'],
    durableObjects: { GIFT_LOCK: 'GiftLock' },
    bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't', ...extra },
  });
}
const J = async r => { try { return await r.json(); } catch { return {}; } };
const req = (m, p, o = {}) => m.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', ...(o.headers || {}) } });
const fields = { biz: 'Ada', contact: 'ada@x.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Private valve wording', price: '10.00', currency: 'USD', date: '2026-11-06', title: 'Change' };
const A = a => ({ Authorization: `Bearer ${a.id}.${a.key}` });

const live = mf();
const owner = await J(await req(live, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.80' } }));
const draft = await J(await req(live, '/doc/draft', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.80' }, body: JSON.stringify({ v: 3, template: 'custom', fields, attachments: [png] }) }));
const kv = await live.getKVNamespace('PAYMENTS');
const stored = JSON.parse(await kv.get('doc:' + draft.id));
const oldHash = stored.atts[0].hash;
const orphan = 'ab'.repeat(32);
await kv.put('att:' + draft.id + ':h:' + orphan, 'orphan-bytes');
await kv.put('att:' + draft.id + ':staged', JSON.stringify([orphan, oldHash]));
const kept = await J(await req(live, '/doc/draft?d=' + draft.id, { headers: A(owner) }));
const orphanLeft = await kv.get('att:' + draft.id + ':h:' + orphan);
const oldLeft = await kv.get('att:' + draft.id + ':h:' + oldHash);
t('1 an abandoned photo blob does not replace the saved draft', kept.attachments && kept.attachments[0] === png && kept.hash === draft.hash && orphanLeft == null && oldLeft === png);
const inflight = 'cd'.repeat(32);
await kv.put('att:' + draft.id + ':h:' + inflight, 'inflight-bytes');
await kv.put('att:' + draft.id + ':staged', JSON.stringify([{ hash: inflight, at: Date.now() }]));
const during = await J(await req(live, '/doc/draft?d=' + draft.id, { headers: A(owner) }));
const inflightLeft = await kv.get('att:' + draft.id + ':h:' + inflight);
t('1 a photo staged moments ago is left until the record commits or the grace passes', during.attachments && during.attachments[0] === png && inflightLeft === 'inflight-bytes');

const fault = mf({ SC_TEST_FAULT: 'kv-put-fail' });
const owner2 = await J(await req(fault, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.81' } }));
const first = await J(await req(fault, '/doc/draft', { method: 'POST', headers: { ...A(owner2), 'CF-Connecting-IP': '203.0.113.81' }, body: JSON.stringify({ v: 3, template: 'custom', fields, attachments: [png] }) }));
const broken = await req(fault, '/doc/draft', { method: 'POST', headers: A(owner2), body: JSON.stringify({ v: 3, template: 'custom', d: first.id, baseHash: first.hash, fields, attachments: [pngB] }) });
const still = await J(await req(fault, '/doc/draft?d=' + first.id, { headers: A(owner2) }));
t('2 a thrown record write keeps the previous photo (' + broken.status + ')', broken.status === 503 && still.attachments && still.attachments[0] === png && still.hash === first.hash && still.status === 'draft');
const recovered = await J(await req(fault, '/doc/draft', { method: 'POST', headers: A(owner2), body: JSON.stringify({ v: 3, template: 'custom', d: first.id, baseHash: first.hash, fields, attachments: [pngB] }) }));
const now = await J(await req(fault, '/doc/draft?d=' + first.id, { headers: A(owner2) }));
t('2 the same draft accepts the new photo on retry', recovered.ok === true && recovered.hash !== first.hash && now.attachments && now.attachments[0] === pngB && now.hash === recovered.hash);
const sent = await J(await req(fault, '/doc/send', { method: 'POST', headers: { ...A(owner2), 'CF-Connecting-IP': '203.0.113.82' }, body: JSON.stringify({ v: 3, template: 'custom', d: first.id, baseHash: recovered.hash, fields, attachments: [pngB], creatorSig: png }) }));
const opened = await J(await req(fault, '/doc/get?d=' + first.id + '&t=' + new URL(String(sent.signUrl || 'http://x/#d=&t=').replace('#', '?')).searchParams.get('t')));
t('2 publication after retry serves the recovered photo', sent.ok === true && sent.status === 'pending' && opened.hash === sent.hash && opened.attachments && opened.attachments[0] === pngB);
const other = await J(await req(fault, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.83' } }));
t('2 another account cannot read the published photo', (await req(fault, '/doc/pdf?d=' + first.id, { headers: A(other) })).status === 404);

const old = mf();
const owner3 = await J(await req(old, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.84' } }));
const kv3 = await old.getKVNamespace('PAYMENTS');
async function relocate(id) {
  const rec = JSON.parse(await kv3.get('doc:' + id));
  const hash = rec.atts[0].hash;
  const bytes = await kv3.get('att:' + id + ':h:' + hash);
  await kv3.delete('att:' + id + ':h:' + hash);
  await kv3.put('att:' + id + ':0', bytes);
  return { hash, bytes };
}
const legacyDraft = await J(await req(old, '/doc/draft', { method: 'POST', headers: { ...A(owner3), 'CF-Connecting-IP': '203.0.113.84' }, body: JSON.stringify({ v: 3, template: 'custom', fields, attachments: [png] }) }));
await relocate(legacyDraft.id);
const legacyRead = await J(await req(old, '/doc/draft?d=' + legacyDraft.id, { headers: A(owner3) }));
const legacyIndex = await kv3.get('att:' + legacyDraft.id + ':0');
const legacyHash = JSON.parse(await kv3.get('doc:' + legacyDraft.id)).atts[0].hash;
const legacyCopied = await kv3.get('att:' + legacyDraft.id + ':h:' + legacyHash);
t('3 a pre-Phase-5 index photo is readable and the index key stays', legacyRead.attachments && legacyRead.attachments[0] === png && legacyRead.hash === legacyDraft.hash && legacyIndex === png && legacyCopied === png);
const mismatch = await J(await req(old, '/doc/draft', { method: 'POST', headers: { ...A(owner3), 'CF-Connecting-IP': '203.0.113.85' }, body: JSON.stringify({ v: 3, template: 'custom', fields: { ...fields, title: 'Mismatch' }, attachments: [png] }) }));
const mismatchHash = JSON.parse(await kv3.get('doc:' + mismatch.id)).atts[0].hash;
await kv3.delete('att:' + mismatch.id + ':h:' + mismatchHash);
await kv3.put('att:' + mismatch.id + ':0', 'not-the-photo');
const refused = await req(old, '/doc/draft?d=' + mismatch.id, { headers: A(owner3) });
const refusedHash = await kv3.get('att:' + mismatch.id + ':h:' + mismatchHash);
t('3 an old key whose bytes do not match the fingerprint is refused (' + refused.status + ')', refused.status === 409 && (await kv3.get('att:' + mismatch.id + ':0')) === 'not-the-photo' && refusedHash == null);
const published = await J(await req(old, '/doc/send', { method: 'POST', headers: { ...A(owner3), 'CF-Connecting-IP': '203.0.113.86' }, body: JSON.stringify({ v: 3, template: 'custom', d: legacyDraft.id, baseHash: legacyDraft.hash, fields, attachments: [png], creatorSig: png }) }));
await relocate(published.id || legacyDraft.id);
const token = new URL(String(published.signUrl || 'http://x/#d=&t=').replace('#', '?')).searchParams.get('t');
const invited = await J(await req(old, '/doc/get?d=' + legacyDraft.id + '&t=' + token));
const pub = await J(await req(old, '/doc/verify?id=' + legacyDraft.id));
const ownerPdf = await req(old, '/doc/pdf?d=' + legacyDraft.id, { headers: A(owner3) });
const ownerPdfBytes = Buffer.from(await ownerPdf.arrayBuffer());
const stranger = await J(await req(old, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.87' } }));
const strangerPdf = await req(old, '/doc/pdf?d=' + legacyDraft.id, { headers: A(stranger) });
t('3 an invited person and the owner PDF can open an old-format photo', published.ok === true && invited.attachments && invited.attachments[0] === png && invited.hash === published.hash && pub.attachments && pub.attachments[0] && pub.attachments[0].hash && !pub.attachments[0].data && !JSON.stringify(pub).includes('base64') && ownerPdf.status === 200 && ownerPdfBytes.subarray(0, 5).toString() === '%PDF-' && strangerPdf.status === 404);
const removed = await req(old, '/doc/cancel', { method: 'POST', headers: A(owner3), body: JSON.stringify({ d: legacyDraft.id, action: 'delete' }) });
const afterIndex = await kv3.get('att:' + legacyDraft.id + ':0');
const afterHash = await kv3.get('att:' + legacyDraft.id + ':h:' + legacyHash);
const afterGet = await req(old, '/doc/get?d=' + legacyDraft.id + '&t=' + token);
t('3 deleting the agreement removes the old index key and the hash key', removed.status === 200 && afterIndex == null && afterHash == null && afterGet.status === 404);
const blobFault = mf({ SC_TEST_FAULT: 'photo-put-fail' });
const owner4 = await J(await req(blobFault, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.88' } }));
const bare = await J(await req(blobFault, '/doc/draft', { method: 'POST', headers: { ...A(owner4), 'CF-Connecting-IP': '203.0.113.88' }, body: JSON.stringify({ v: 3, template: 'custom', fields }) }));
const blobMiss = await req(blobFault, '/doc/draft', { method: 'POST', headers: A(owner4), body: JSON.stringify({ v: 3, template: 'custom', d: bare.id, baseHash: bare.hash, fields, attachments: [png] }) });
const bareStill = await J(await req(blobFault, '/doc/draft?d=' + bare.id, { headers: A(owner4) }));
t('4 a failed photo write leaves the saved draft unchanged (' + blobMiss.status + ')', blobMiss.status === 503 && bareStill.hash === bare.hash && (!bareStill.attachments || bareStill.attachments.length === 0));
const blobSaved = await J(await req(blobFault, '/doc/draft', { method: 'POST', headers: A(owner4), body: JSON.stringify({ v: 3, template: 'custom', d: bare.id, baseHash: bare.hash, fields, attachments: [png] }) }));
const blobNow = await J(await req(blobFault, '/doc/draft?d=' + bare.id, { headers: A(owner4) }));
t('4 the same draft stores the photo on retry', blobSaved.ok === true && blobSaved.hash !== bare.hash && blobNow.attachments && blobNow.attachments[0] === png);
await live.dispose();
await blobFault.dispose();
await fault.dispose();
await old.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
