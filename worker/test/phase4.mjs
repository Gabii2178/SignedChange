// Invitations, version comparison, and draft-photo recovery. Local only. No mail provider is called.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const builtMail = await build({ entryPoints: [new URL('../src/mail.js', import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node' });
const { invitationMessage } = await import('data:text/javascript,' + encodeURIComponent(builtMail.outputFiles[0].text));
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const pngB = png.slice(0, 80) + 'A' + png.slice(81);
const O = 'https://signedchange-app.surge.sh';
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const base = { SITE_ORIGIN: O, RECEIVER_EMAIL: 'termschange@gmail.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't' };
function mf(extra = {}) {
  return new Miniflare({
    scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'],
    durableObjects: { GIFT_LOCK: 'GiftLock' },
    bindings: { ...base, ...extra },
  });
}
const J = async r => { try { return await r.json(); } catch { return {}; } };
const req = (m, p, o = {}) => m.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: O, 'Content-Type': 'application/json', ...(o.headers || {}) } });
const fields = { biz: 'Ada', contact: 'ada@x.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Private valve wording', price: '10.00', currency: 'USD', date: '2026-11-06', title: 'Change' };
const A = a => ({ Authorization: `Bearer ${a.id}.${a.key}` });
const bodyOf = extra => JSON.stringify({ v: 3, template: 'custom', fields, creatorSig: png, mode: 'remote', ...extra });

const sample = invitationMessage({ title: 'Change', sender: 'Ada', link: 'https://example.test/sign.html#d=doc&t=token-sample' });
t('1 invitation text names the sender and title, not the agreement body', sample.subject.includes('Change') && sample.text.includes('Ada') && sample.text.includes('token-sample') && !sample.text.includes('Private valve'));

const live = mf();
const owner = await J(await req(live, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.70' } }));
const other = await J(await req(live, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.71' } }));
const made = await J(await req(live, '/doc/create', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.70' }, body: bodyOf() }));
const link = new URL(String(made.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const id = link.searchParams.get('d');
const token = link.searchParams.get('t');
const denied = await req(live, '/doc/invite', { method: 'POST', headers: A(other), body: JSON.stringify({ d: id, t: token }) });
t('2 another account cannot send the invitation (' + denied.status + ')', denied.status === 404);
const phone = await J(await req(live, '/doc/invite', { method: 'POST', headers: A(owner), body: JSON.stringify({ d: id, t: token, to: '1234567' }) }));
t('2 a phone number is not emailed', phone.ok !== true && /email address/i.test(phone.error || ''));
const unconfigured = await J(await req(live, '/doc/invite', { method: 'POST', headers: A(owner), body: JSON.stringify({ d: id, t: token }) }));
const afterUnconfigured = await J(await req(live, '/doc/status?d=' + id, { headers: A(owner) }));
t('2 without a mail transport the invitation is not claimed as delivered', unconfigured.accepted !== true && unconfigured.emailed !== true && unconfigured.transport === 'none' && afterUnconfigured.status === 'pending');
const pub = JSON.stringify(await J(await req(live, '/doc/verify?id=' + id)));
t('2 public verify does not show the invitation address', !pub.includes('bob@example.com') && !pub.includes('history'));
await live.dispose();

const fake = mf({ MAIL_TRANSPORT: 'fake' });
const owner2 = await J(await req(fake, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.72' } }));
const made2 = await J(await req(fake, '/doc/create', { method: 'POST', headers: { ...A(owner2), 'CF-Connecting-IP': '203.0.113.72' }, body: bodyOf() }));
const link2 = new URL(String(made2.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const id2 = link2.searchParams.get('d');
const token2 = link2.searchParams.get('t');
const sent = await J(await req(fake, '/doc/invite', { method: 'POST', headers: A(owner2), body: JSON.stringify({ d: id2, t: token2 }) }));
const kv = await fake.getKVNamespace('PAYMENTS');
const listed = await kv.list({ prefix: 'mail:' + id2 + ':' });
const mail = listed.keys.length ? JSON.parse(await kv.get(listed.keys[0].name)) : null;
const mailText = JSON.stringify(mail || {});
t('3 the fake adapter records the recipient and not the signing token', sent.accepted === true && sent.emailed === false && sent.transport === 'fake' && sent.to === 'bob@example.com' && mail && mail.to === 'bob@example.com' && mail.subject.includes('Change') && !mailText.includes(token2));
const again = await J(await req(fake, '/doc/invite', { method: 'POST', headers: A(owner2), body: JSON.stringify({ d: id2, t: token2 }) }));
const listed2 = await kv.list({ prefix: 'mail:' + id2 + ':' });
t('3 a repeated invitation does not create a second delivery', again.duplicate === true && again.emailed === false && listed2.keys.length === 1);
const still = await J(await req(fake, '/doc/status?d=' + id2, { headers: A(owner2) }));
t('3 inviting does not publish another version', still.status === 'pending');

const draft = await J(await req(fake, '/doc/draft', { method: 'POST', headers: { ...A(owner2), 'CF-Connecting-IP': '203.0.113.73' }, body: JSON.stringify({ v: 3, template: 'custom', fields: { ...fields, desc: 'First wording', price: '10.00', title: 'Compare' } }) }));
const edited = await J(await req(fake, '/doc/draft', { method: 'POST', headers: A(owner2), body: JSON.stringify({ v: 3, template: 'custom', d: draft.id, baseHash: draft.hash, fields: { ...fields, desc: 'Second wording', price: '12.00', title: 'Compare', newDate: '2026-12-01' } }) }));
const cmp = await J(await req(fake, '/doc/compare?d=' + draft.id + '&left=' + draft.hash + '&right=' + edited.hash, { headers: A(owner2) }));
const desc = (cmp.changes || []).find(row => row.field === 'desc');
const price = (cmp.changes || []).find(row => row.field === 'price');
const day = (cmp.changes || []).find(row => row.field === 'newDate');
t('4 comparison uses the stored fields and does not change the draft', cmp.ok === true && desc && desc.kind === 'changed' && desc.from === 'First wording' && desc.to === 'Second wording' && price && price.money === true && price.to === '12.00' && day && day.kind === 'added' && day.schedule === true && edited.status === 'draft');
const stranger = await req(fake, '/doc/compare?d=' + draft.id + '&left=' + draft.hash + '&right=' + edited.hash);
t('4 comparison requires the owner (' + stranger.status + ')', stranger.status === 401);
await fake.dispose();

const fault = mf({ SC_TEST_FAULT: 'kv-put-fail' });
const owner3 = await J(await req(fault, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.74' } }));
const photoDraft = await J(await req(fault, '/doc/draft', { method: 'POST', headers: { ...A(owner3), 'CF-Connecting-IP': '203.0.113.74' }, body: JSON.stringify({ v: 3, template: 'custom', fields, attachments: [png] }) }));
const broken = await req(fault, '/doc/draft', { method: 'POST', headers: A(owner3), body: JSON.stringify({ v: 3, template: 'custom', d: photoDraft.id, baseHash: photoDraft.hash, fields, attachments: [pngB] }) });
const kept = await J(await req(fault, '/doc/draft?d=' + photoDraft.id, { headers: A(owner3) }));
t('5 a failed photo save keeps the previous photo and fingerprint (' + broken.status + ')', broken.status === 503 && kept.attachments && kept.attachments[0] === png && kept.hash === photoDraft.hash && kept.status === 'draft');
const recovered = await J(await req(fault, '/doc/draft', { method: 'POST', headers: A(owner3), body: JSON.stringify({ v: 3, template: 'custom', d: photoDraft.id, baseHash: photoDraft.hash, fields, attachments: [pngB] }) }));
const now = await J(await req(fault, '/doc/draft?d=' + photoDraft.id, { headers: A(owner3) }));
t('5 retry after the failure saves the new photo', recovered.ok === true && recovered.hash !== photoDraft.hash && now.attachments && now.attachments[0] === pngB);
const published = await J(await req(fault, '/doc/send', { method: 'POST', headers: { ...A(owner3), 'CF-Connecting-IP': '203.0.113.75' }, body: JSON.stringify({ v: 3, template: 'custom', d: photoDraft.id, baseHash: recovered.hash, fields, attachments: [pngB], creatorSig: png }) }));
const opened = await J(await req(fault, '/doc/get?d=' + photoDraft.id + '&t=' + new URL(String(published.signUrl || 'http://x/#d=&t=').replace('#', '?')).searchParams.get('t')));
t('5 publication after recovery uses the recovered photo', published.ok === true && published.status === 'pending' && opened.attachments && opened.attachments[0] === pngB && opened.hash === published.hash);
await fault.dispose();

const down = mf({ MAIL_TRANSPORT: 'fake', MAIL_FAIL: '1' });
const owner4 = await J(await req(down, '/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.76' } }));
const made4 = await J(await req(down, '/doc/create', { method: 'POST', headers: { ...A(owner4), 'CF-Connecting-IP': '203.0.113.76' }, body: bodyOf() }));
const link4 = new URL(String(made4.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const failed = await J(await req(down, '/doc/invite', { method: 'POST', headers: A(owner4), body: JSON.stringify({ d: link4.searchParams.get('d'), t: link4.searchParams.get('t') }) }));
const status4 = await J(await req(down, '/doc/status?d=' + link4.searchParams.get('d'), { headers: A(owner4) }));
t('6 a failing mail adapter does not claim delivery or change the document', failed.accepted === false && failed.emailed === false && failed.transport === 'fake' && status4.status === 'pending');
await down.dispose();

console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
