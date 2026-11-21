// Account and document access. Local Miniflare only. Does not print keys.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const O = 'https://signedchange-app.surge.sh';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const mf = new Miniflare({
  scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'],
  durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't' },
});
const J = async r => { try { return await r.json(); } catch { return {}; } };
const req = (p, o = {}) => mf.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', ...(o.headers || {}) } });
const fields = { biz: 'Ada', contact: 'ada@x.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Private valve wording', price: '10.00', currency: 'USD', date: '2026-11-06', title: 'Change' };
const A = a => ({ Authorization: `Bearer ${a.id}.${a.key}` });
const bodyOf = extra => JSON.stringify({ v: 3, template: 'custom', fields, ...extra });

const missing = await req('/account/me');
t('1 a missing credential is rejected (' + missing.status + ')', missing.status === 401);
const malformed = await req('/account/me', { headers: { Authorization: 'Bearer not-a-key' } });
const malformedBody = await malformed.text();
t('1 a malformed credential is rejected and not echoed', malformed.status === 401 && !malformedBody.includes('not-a-key'));

const owner = await J(await req('/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.60' } }));
const other = await J(await req('/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.61' } }));
const wrong = await req('/account/me', { headers: { Authorization: 'Bearer ' + owner.id + '.' + 'k'.repeat(43) } });
const wrongBody = await wrong.text();
t('1 a wrong key is rejected and the stored hash is not returned', wrong.status === 401 && !wrongBody.includes('kh') && !wrongBody.includes('k'.repeat(43)));
const mine = await J(await req('/account/me', { headers: A(owner) }));
t('1 the account list does not return the key or its hash', mine.ok === true && !JSON.stringify(mine).includes(owner.key) && !JSON.stringify(mine).includes('"kh"'));

const made = await J(await req('/doc/create', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.60' }, body: bodyOf({ creatorSig: png, mode: 'remote' }) }));
const link = new URL(String(made.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const id = link.searchParams.get('d');
const token = link.searchParams.get('t');
t('2 other account cannot read status, PDF, history, or delete',
  (await req('/doc/status?d=' + id, { headers: A(other) })).status === 404 &&
  (await req('/doc/pdf?d=' + id, { headers: A(other) })).status === 404 &&
  (await req('/doc/history?d=' + id, { headers: A(other) })).status === 404 &&
  (await req('/doc/cancel', { method: 'POST', headers: A(other), body: JSON.stringify({ d: id, action: 'delete' }) })).status === 404);
const asSigner = await req('/account/me', { headers: { Authorization: 'Bearer ' + token } });
const signerBody = await asSigner.text();
t('2 a signing link is not an account credential', asSigner.status === 401 && !signerBody.includes('Private valve'));
const sendAsSigner = await req('/doc/send', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ d: id }) });
t('2 a signing link cannot publish or edit as the owner (' + sendAsSigner.status + ')', sendAsSigner.status === 401);

const pub = await J(await req('/doc/verify?id=' + id));
const pubText = JSON.stringify(pub);
t('3 public verify hides the agreement text, contact, and photo bytes', pub.ok === true && pub.history == null && !pubText.includes('Private valve') && !pubText.includes('bob@example.com') && !pubText.includes('base64') && !pubText.includes(owner.key));
const opened = await J(await req('/doc/get?d=' + id + '&t=' + token));
t('3 the invited person can open the signing copy without an account', opened.ok === true && opened.fields && opened.fields.desc === 'Private valve wording' && !JSON.stringify(opened).includes(owner.key));

const draft = await J(await req('/doc/draft', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.62' }, body: bodyOf({ fields: { ...fields, desc: 'First draft', title: 'Draft' } }) }));
const edited = await J(await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: draft.id, baseHash: draft.hash, fields: { ...fields, desc: 'Second draft', title: 'Draft' } }) }));
const trail = await J(await req('/doc/history?d=' + draft.id, { headers: A(owner) }));
const actions = (trail.history || []).map(row => row.action);
t('4 the owner audit keeps the create and the draft edit', edited.ok === true && edited.version === 1 && actions.includes('create') && actions.includes('draft') && (trail.history || []).some(row => row.fields && row.fields.desc === 'Second draft'));
const sent = await J(await req('/doc/send', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.62' }, body: JSON.stringify({ v: 3, template: 'custom', d: draft.id, baseHash: edited.hash, fields: { ...fields, desc: 'Second draft', title: 'Draft' }, creatorSig: png }) }));
const sentLink = new URL(String(sent.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const inviteHist = await J(await req('/doc/history?d=' + draft.id + '&t=' + sentLink.searchParams.get('t')));
const inviteText = JSON.stringify(inviteHist);
t('4 the invited audit has no agreement text and no signing token', sent.ok === true && inviteHist.ok === true && (inviteHist.history || []).every(row => !Object.prototype.hasOwnProperty.call(row, 'fields')) && !inviteText.includes('Second draft') && !inviteText.includes(sentLink.searchParams.get('t')));

const declined = await req('/doc/decline', { method: 'POST', body: JSON.stringify({ d: id, t: token, reason: 'Price is wrong', name: 'Bob' }) });
const after = await req('/doc/get?d=' + id + '&t=' + token);
const again = await req('/doc/sign', { method: 'POST', body: JSON.stringify({ d: id, t: token, sig: png, name: 'Bob', agree: true, hash: made.hash }) });
const closedHist = await req('/doc/history?d=' + id + '&t=' + token);
t('5 a declined link cannot be opened, signed again, or used to read history', declined.status === 200 && after.status === 410 && again.status === 410 && closedHist.status === 404);

const kv = await mf.getKVNamespace('PAYMENTS');
const stored = JSON.parse(await kv.get('doc:' + draft.id));
stored.signExp = Date.now() - 1000;
await kv.put('doc:' + draft.id, JSON.stringify(stored));
const expired = await req('/doc/get?d=' + draft.id + '&t=' + sentLink.searchParams.get('t'));
t('5 an expired signing link is rejected (' + expired.status + ')', expired.status === 410);

let last = 0;
for (let i = 0; i < 9; i++) {
  const attempt = await req('/account/me', { headers: { Authorization: 'Bearer ' + owner.id + '.' + 'z'.repeat(43), 'CF-Connecting-IP': '203.0.113.99' } });
  last = attempt.status;
}
t('6 repeated wrong keys are limited (' + last + ')', last === 429);

await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
