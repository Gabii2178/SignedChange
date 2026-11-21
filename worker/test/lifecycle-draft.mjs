// Server drafts and the lifecycle guards around them. Local Miniflare only.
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
const fields = { biz: 'Ada', contact: 'ada@x.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Add a valve', price: '10.00', currency: 'USD', date: '2026-11-06', title: 'Change' };
const A = a => ({ Authorization: `Bearer ${a.id}.${a.key}` });
const body = (extra = {}) => JSON.stringify({ v: 3, template: 'custom', fields, ...extra });

const anon = await req('/doc/draft', { method: 'POST', body: body() });
t('1 a missing session cannot save a draft (' + anon.status + ')', anon.status === 401);
const badKey = await req('/doc/draft', { method: 'POST', headers: { Authorization: 'Bearer notarealaccount000000.' + 'k'.repeat(43) }, body: body() });
t('1 a rejected session cannot save a draft (' + badKey.status + ')', badKey.status === 401);

const owner = await J(await req('/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.40' } }));
const other = await J(await req('/account/new', { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.41' } }));
const before = await J(await req('/account/me', { headers: A(owner) }));
const saved = await J(await req('/doc/draft', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.40' }, body: body() }));
t('2 a draft is stored without a signing link', saved.ok === true && saved.status === 'draft' && saved.version === 1 && saved.signUrl == null && saved.hash);
const after = await J(await req('/account/me', { headers: A(owner) }));
t('2 saving a draft does not use a free document', before.freeLeft === 3 && after.freeLeft === 3);
const hidden = await J(await req('/doc/verify?id=' + saved.id));
t('2 public verification does not reveal an unsent draft', hidden.ok !== true && hidden.history == null && !JSON.stringify(hidden).includes('Add a valve') && !JSON.stringify(hidden).includes('bob@example.com'));
const noToken = await req('/doc/get?d=' + saved.id + '&t=' + 'a'.repeat(32));
t('2 a signing link cannot open an unsent draft (' + noToken.status + ')', noToken.status === 404);

const ownerPdf = await req('/doc/pdf?d=' + saved.id, { headers: A(owner) });
const ownerBytes = Buffer.from(await ownerPdf.arrayBuffer());
const otherPdf = await req('/doc/pdf?d=' + saved.id, { headers: A(other) });
t('3 the owner can download the draft PDF and another account cannot', ownerPdf.status === 200 && ownerBytes.slice(0, 5).toString() === '%PDF-' && otherPdf.status === 404);

const editedFields = { ...fields, desc: 'A smaller valve' };
const edited = await J(await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: saved.id, baseHash: saved.hash, fields: editedFields }) }));
t('4 the owner can edit the unsent draft without a new version', edited.ok === true && edited.version === 1 && edited.hash && edited.hash !== saved.hash && edited.signUrl == null);
const stolen = await req('/doc/draft', { method: 'POST', headers: A(other), body: JSON.stringify({ v: 3, template: 'custom', d: saved.id, baseHash: edited.hash, fields: { ...editedFields, desc: 'Stolen wording' } }) });
const still = await J(await req('/doc/history?d=' + saved.id, { headers: A(owner) }));
t('4 another account cannot edit it and the text stays the owner edit (' + stolen.status + ')', stolen.status === 404 && still.ok === true && still.version === 1 && (still.history || []).some(v => v.fields && v.fields.desc === 'A smaller valve') && !(still.history || []).some(v => v.fields && v.fields.desc === 'Stolen wording'));

const proposed = await req('/doc/counter', { method: 'POST', headers: A(owner), body: JSON.stringify({ d: saved.id, baseHash: edited.hash, template: 'custom', fields: { ...editedFields, desc: 'Too soon' } }) });
t('4 a counterproposal cannot replace an unsent draft (' + proposed.status + ')', proposed.status === 409);

const sent = await J(await req('/doc/send', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.40' }, body: JSON.stringify({ v: 3, template: 'custom', d: saved.id, baseHash: edited.hash, fields: editedFields, creatorSig: png }) }));
const sentUrl = new URL(String(sent.signUrl || 'http://x/#d=&t=').replace('#', '?'));
t('5 sending publishes one signing link for version 1', sent.ok === true && sent.status === 'pending' && sent.version === 1 && sent.hash && sent.hash !== edited.hash && sentUrl.searchParams.get('t'));
const opened = await J(await req('/doc/get?d=' + saved.id + '&t=' + sentUrl.searchParams.get('t')));
t('5 the invited person sees the sent wording, not the earlier draft', opened.ok === true && opened.version === 1 && opened.hash === sent.hash && opened.fields && opened.fields.desc === 'A smaller valve' && opened.fields.desc !== 'Add a valve');
const used = await J(await req('/account/me', { headers: A(owner) }));
t('5 sending uses one free document', used.freeLeft === 2);
const pub = await J(await req('/doc/verify?id=' + saved.id));
t('5 public verification still hides the agreement text and the contact', pub.ok === true && pub.history == null && !JSON.stringify(pub).includes('A smaller valve') && !JSON.stringify(pub).includes('bob@example.com'));

const late = await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: saved.id, baseHash: sent.hash, fields: { ...editedFields, desc: 'Changed after send' } }) });
const again = await J(await req('/doc/get?d=' + saved.id + '&t=' + sentUrl.searchParams.get('t')));
t('6 an edit after send is rejected and the open version is unchanged (' + late.status + ')', late.status === 409 && again.hash === sent.hash && again.fields.desc === 'A smaller valve');
const second = await req('/doc/send', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: saved.id, baseHash: edited.hash, fields: editedFields, creatorSig: png }) });
t('6 a second send does not issue another link (' + second.status + ')', second.status === 409);

const wrong = await req('/doc/sign', { method: 'POST', body: JSON.stringify({ d: saved.id, t: sentUrl.searchParams.get('t'), sig: png, name: 'Bob', agree: true, hash: edited.hash }) });
const pending = await J(await req('/doc/status?d=' + saved.id, { headers: A(owner) }));
t('7 a signature for the old fingerprint is rejected (' + wrong.status + ')', wrong.status === 409 && pending.status === 'pending');
const stranger = await req('/doc/sign', { method: 'POST', body: JSON.stringify({ d: saved.id, t: 'b'.repeat(32), sig: png, name: 'Eve', agree: true, hash: sent.hash }) });
t('7 an unknown signing token cannot sign (' + stranger.status + ')', stranger.status === 404);

const declined = await req('/doc/decline', { method: 'POST', body: JSON.stringify({ d: saved.id, t: sentUrl.searchParams.get('t'), reason: 'Price is wrong', name: 'Bob' }) });
const afterDecline = await J(await req('/doc/status?d=' + saved.id, { headers: A(owner) }));
const declinedSign = await req('/doc/sign', { method: 'POST', body: JSON.stringify({ d: saved.id, t: sentUrl.searchParams.get('t'), sig: png, name: 'Bob', agree: true, hash: sent.hash }) });
t('8 decline closes the version and a later signature does not reopen it', declined.status === 200 && afterDecline.status === 'declined' && declinedSign.status === 410);

const otherDraft = await J(await req('/doc/draft', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.42' }, body: body({ fields: { ...fields, desc: 'Second draft', title: 'Second' } }) }));
const [one, two] = await Promise.all([0, 1].map(() => req('/doc/send', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.42' }, body: JSON.stringify({ v: 3, template: 'custom', d: otherDraft.id, baseHash: otherDraft.hash, fields: { ...fields, desc: 'Second draft', title: 'Second' }, creatorSig: png }) })));
const sendStatuses = [one.status, two.status].sort((a, b) => a - b);
const winner = one.status === 200 ? await J(one) : await J(two);
const winnerUrl = new URL(String(winner.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const loserToken = (one.status === 200 ? await J(two) : await J(one)).signUrl;
t('9 one of two sends publishes the draft (' + sendStatuses.join(',') + ')', sendStatuses[0] === 200 && sendStatuses[1] === 409 && winner.version === 1 && !loserToken);
const winnerOpen = await J(await req('/doc/get?d=' + otherDraft.id + '&t=' + winnerUrl.searchParams.get('t')));
t('9 the published fingerprint is the one the invited person opens', winnerOpen.ok === true && winnerOpen.hash === winner.hash && winnerOpen.fields.desc === 'Second draft');
const cancelled = await req('/doc/cancel', { method: 'POST', headers: A(owner), body: JSON.stringify({ d: otherDraft.id }) });
const cancelledGet = await req('/doc/get?d=' + otherDraft.id + '&t=' + winnerUrl.searchParams.get('t'));
t('9 cancel closes that signing link (' + cancelled.status + '/' + cancelledGet.status + ')', cancelled.status === 200 && cancelledGet.status === 410);

const gone = await req('/doc/cancel', { method: 'POST', headers: A(other), body: JSON.stringify({ d: otherDraft.id, action: 'delete' }) });
const ownerDelete = await req('/doc/cancel', { method: 'POST', headers: A(owner), body: JSON.stringify({ d: otherDraft.id, action: 'delete' }) });
const gonePdf = await req('/doc/pdf?d=' + otherDraft.id, { headers: A(owner) });
const goneVerify = await req('/doc/verify?id=' + otherDraft.id);
t('10 another account cannot delete it, and the owner delete removes the PDF and the public page', gone.status === 404 && ownerDelete.status === 200 && gonePdf.status === 404 && goneVerify.status === 404);

const missing = await J(await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', fields: { ...fields, client: '', desc: '' } }) }));
t('11 an incomplete draft names what is missing', missing.ok === false && /other party|what changed|amount/i.test(missing.error || ''));

const photo = png;
const plain = await J(await req('/doc/draft', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.50' }, body: body({ fields: { ...fields, desc: 'Photo draft', title: 'Photo' } }) }));
const withPhoto = await J(await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: plain.id, baseHash: plain.hash, fields: { ...fields, desc: 'Photo draft', title: 'Photo' }, attachments: [photo] }) }));
const mine = await J(await req('/doc/draft?d=' + plain.id, { headers: A(owner) }));
const theirs = await req('/doc/draft?d=' + plain.id, { headers: A(other) });
const theirBody = await J(theirs);
t('12 the owner can store a draft photo and another account cannot read it', withPhoto.ok === true && withPhoto.version === 1 && withPhoto.photos === 1 && withPhoto.hash !== plain.hash && mine.attachments && mine.attachments[0] === photo && theirs.status === 404 && !JSON.stringify(theirBody).includes('base64'));
const badPhoto = await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: plain.id, baseHash: withPhoto.hash, fields: { ...fields, desc: 'Photo draft', title: 'Photo' }, attachments: ['data:image/png;base64,aaaa'] }) });
const tooMany = await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: plain.id, baseHash: withPhoto.hash, fields: { ...fields, desc: 'Photo draft', title: 'Photo' }, attachments: [photo, photo, photo, photo] }) });
const kept = await J(await req('/doc/draft?d=' + plain.id, { headers: A(owner) }));
t('12 an invalid or extra photo is rejected and the stored photo stays (' + badPhoto.status + '/' + tooMany.status + ')', badPhoto.status === 400 && tooMany.status === 400 && kept.attachments && kept.attachments.length === 1 && kept.attachments[0] === photo);
const doubled = await J(await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: plain.id, baseHash: withPhoto.hash, fields: { ...fields, desc: 'Photo draft', title: 'Photo' }, attachments: [photo, photo] }) }));
t('12 replacing the draft photos changes the fingerprint and stays on version 1', doubled.ok === true && doubled.version === 1 && doubled.photos === 2 && doubled.hash !== withPhoto.hash);
const sentPhoto = await J(await req('/doc/send', { method: 'POST', headers: { ...A(owner), 'CF-Connecting-IP': '203.0.113.50' }, body: JSON.stringify({ v: 3, template: 'custom', d: plain.id, baseHash: doubled.hash, fields: { ...fields, desc: 'Photo draft', title: 'Photo' }, attachments: [photo, photo], creatorSig: png }) }));
const sentPhotoUrl = new URL(String(sentPhoto.signUrl || 'http://x/#d=&t=').replace('#', '?'));
const openedPhoto = await J(await req('/doc/get?d=' + plain.id + '&t=' + sentPhotoUrl.searchParams.get('t')));
const pubPhoto = await J(await req('/doc/verify?id=' + plain.id));
const closedRead = await req('/doc/draft?d=' + plain.id, { headers: A(owner) });
t('13 the published agreement keeps those photos and public verify does not return the file', sentPhoto.ok === true && sentPhoto.version === 1 && openedPhoto.attachments && openedPhoto.attachments.length === 2 && openedPhoto.attachments[0] === photo && openedPhoto.hash === sentPhoto.hash && pubPhoto.attachments && pubPhoto.attachments.length === 2 && pubPhoto.attachments.every(a => a.hash && !a.data) && !JSON.stringify(pubPhoto).includes('base64') && closedRead.status === 404);
const latePhoto = await req('/doc/draft', { method: 'POST', headers: A(owner), body: JSON.stringify({ v: 3, template: 'custom', d: plain.id, baseHash: sentPhoto.hash, fields: { ...fields, desc: 'Photo draft', title: 'Photo' }, attachments: [] }) });
const stillPhoto = await J(await req('/doc/get?d=' + plain.id + '&t=' + sentPhotoUrl.searchParams.get('t')));
t('13 a photo edit after send does not change the open copy (' + latePhoto.status + ')', latePhoto.status === 409 && stillPhoto.attachments && stillPhoto.attachments.length === 2);
const otherPhotoPdf = await req('/doc/pdf?d=' + plain.id, { headers: A(other) });
const ownerPhotoPdf = await req('/doc/pdf?d=' + plain.id, { headers: A(owner) });
const pdfText = Buffer.from(await ownerPhotoPdf.arrayBuffer()).toString('latin1');
t('13 the owner PDF is served only when the photo fingerprint matches, and another account cannot download it', ownerPhotoPdf.status === 200 && pdfText.startsWith('%PDF-') && otherPhotoPdf.status === 404);
const removedPhoto = await req('/doc/cancel', { method: 'POST', headers: A(owner), body: JSON.stringify({ d: plain.id, action: 'delete' }) });
const gonePhoto = await req('/doc/get?d=' + plain.id + '&t=' + sentPhotoUrl.searchParams.get('t'));
const gonePhotoPdf = await req('/doc/pdf?d=' + plain.id, { headers: A(owner) });
t('13 deleting the agreement removes the photo from signing and PDF access', removedPhoto.status === 200 && gonePhoto.status === 404 && gonePhotoPdf.status === 404);

await mf.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
