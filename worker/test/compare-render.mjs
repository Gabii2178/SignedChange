// R12 rendered side-by-side comparison. Local Miniflare. Proves: rows in agreement-sheet order for two
// existing stored versions, changed sections marked, French labels, owner-only, and that comparing a
// SIGNED record changes nothing (KV body, lifecycle history, verify and fingerprints identical).
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const O = 'http://127.0.0.1:8799';
const mf = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'x@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'cmp' } });
const KV = await mf.getKVNamespace('PAYMENTS');
const res = []; const t = (n, ok, d = '') => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' (' + d + ')' : '')); };
let n = 0;
const j = async (p, o = {}) => { const r = await mf.dispatchFetch(O + p, { method: o.method || 'GET', body: o.body ? JSON.stringify(o.body) : undefined, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.' + (++n % 200), ...(o.a ? { Authorization: 'Bearer ' + o.a.id + '.' + o.a.key } : {}) } }); let b = {}; try { b = await r.json(); } catch {} return { s: r.status, ...b }; };
const fields = x => ({ biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Add a shut-off valve', price: '120.00', currency: 'USD', date: '2026-11-07', title: 'Valve change', ...x });
const link = u => { const q = new URL(String(u).replace('#', '?')); return { d: q.searchParams.get('d'), t: q.searchParams.get('t') }; };

const a = await j('/account/new', { method: 'POST' });
const made = await j('/doc/create', { method: 'POST', a, body: { v: 3, template: 'custom', mode: 'remote', creatorSig: png, fields: fields() } });
const v1 = { ...link(made.signUrl), hash: made.hash };
const counter = await j('/doc/counter', { method: 'POST', body: { d: v1.d, t: v1.t, baseHash: v1.hash, template: 'custom', fields: fields({ price: '150.00', desc: 'Add a shut-off valve\nand a second valve', newDate: '2026-12-20' }) } });
const v2 = { ...link(counter.signUrl), hash: counter.hash };
await j('/doc/accept', { method: 'POST', a, body: { d: v1.d, hash: v2.hash, sig: png } });
const signed = await j('/doc/sign', { method: 'POST', body: { d: v2.d, t: v2.t, sig: png, name: 'Bob', agree: true, hash: v2.hash } });
t('setup: two stored versions and a signed record', made.s === 200 && counter.s === 200 && signed.s === 200, [made.s, counter.s, signed.s].join('/'));

const kvBefore = await KV.get('doc:' + v1.d);
const histBefore = await j('/doc/history?d=' + v1.d, { a });
const verBefore = await j('/doc/verify?id=' + v1.d);
const cmp = await j('/doc/compare?d=' + v1.d + '&left=' + v1.hash + '&right=' + v2.hash, { a });
const rows = cmp.sideBySide || [];
const by = f => rows.find(r => r.field === f) || {};
t('S1 side-by-side rows come back for two existing versions', cmp.s === 200 && rows.length >= 8, String(rows.length));
t('S2 rows follow the agreement sheet order (title before parties before change before amount)', rows.findIndex(r => r.field === 'title') < rows.findIndex(r => r.field === 'client') && rows.findIndex(r => r.field === 'client') < rows.findIndex(r => r.field === 'desc') && rows.findIndex(r => r.field === 'desc') < rows.findIndex(r => r.field === 'price'));
t('S3 the changed amount is marked changed with both values', by('price').kind === 'changed' && by('price').left === '120.00' && by('price').right === '150.00' && by('price').money === true);
t('S4 the multi-line change text is shown in full on both sides', by('desc').kind === 'changed' && by('desc').right.includes('\n') && by('desc').left === 'Add a shut-off valve');
t('S5 an added section is marked added; unchanged sections are marked same', by('newDate').kind === 'added' && by('newDate').left === '' && by('client').kind === 'same' && by('client').left === 'Bob');
t('S6 English section labels by default', by('desc').label === 'Change' && by('client').label === 'Other party');
const fr = await j('/doc/compare?d=' + v1.d + '&left=' + v1.hash + '&right=' + v2.hash + '&lang=fr', { a });
t('S7 French section labels with lang=fr', (fr.sideBySide || []).find(r => r.field === 'desc').label === 'Modification');
t('S8 the field-level comparison is still returned alongside', Array.isArray(cmp.changes) && cmp.changes.some(c => c.field === 'price'));
const histAfter = await j('/doc/history?d=' + v1.d, { a });
const verAfter = await j('/doc/verify?id=' + v1.d);
t('S9 comparing a SIGNED record changes nothing: KV body identical', (await KV.get('doc:' + v1.d)) === kvBefore);
t('S10 ... lifecycle history identical', JSON.stringify(histAfter.history) === JSON.stringify(histBefore.history) && histAfter.version === histBefore.version);
t('S11 ... verification still passes with the same fingerprints', verAfter.s === 200 && verAfter.status === 'signed' && verAfter.finalHash === verBefore.finalHash && verAfter.hash === verBefore.hash);
const stranger = await j('/doc/compare?d=' + v1.d + '&left=' + v1.hash + '&right=' + v2.hash);
const other = await j('/account/new', { method: 'POST' });
const otherCmp = await j('/doc/compare?d=' + v1.d + '&left=' + v1.hash + '&right=' + v2.hash, { a: other });
t('S12 comparison stays owner-only (no auth 401; another account not 200)', stranger.s === 401 && otherCmp.s !== 200, stranger.s + '/' + otherCmp.s);
t('S13 no signature images or signing tokens in the comparison response', !JSON.stringify(cmp).includes('data:image') && !JSON.stringify(cmp).includes(v2.t));
await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
