// Phase G regression suite (Inspector findings). Local Miniflare only, no network, no real mail.
//  A  V1 create compatibility (no `template` field) and the fingerprint epoch (deploy-time based legacy policy)
//  B  invitation caps: per document and per account per day
//  C  per-IP sub-limits on /doc/pdf and /doc/history|compare (several accounts behind one IP no longer multiply the load)
//  D  /doc/accept contract that the owner approval UI relies on (security rules unchanged)
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const O = 'http://127.0.0.1:8801';
const base = { SITE_ORIGIN: O, RECEIVER_EMAIL: 'x@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'phase-g', MAIL_TRANSPORT: 'fake' };
const mk = extra => new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, bindings: { ...base, ...extra } });
const res = []; const t = (n, ok, d = '') => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && d ? ' (' + d + ')' : '')); };
const J = async r => { try { return await r.json(); } catch { return {}; } };
const call = (m, ip, p, o = {}) => m.dispatchFetch('http://w' + p, { method: o.method || (o.body ? 'POST' : 'GET'), body: o.body ? JSON.stringify(o.body) : undefined, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(o.a ? { Authorization: 'Bearer ' + o.a.id + '.' + o.a.key } : {}) } });
const acct = async (m, ip) => J(await call(m, ip, '/account/new', { method: 'POST' }));
const F = (x = {}) => ({ biz: 'Ada Builds', contact: 'ada@x.com', client: 'Bob Client', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Add an extra valve', price: '120.00', currency: 'USD', date: '2026-12-02', title: 'Change order', ...x });
async function remoteDoc(m, ip, a, extra = {}) {
  const r = await J(await call(m, ip, '/doc/create', { a, body: { v: 3, template: 'custom', fields: F(), creatorSig: png, mode: 'remote', ...extra } }));
  const u = new URL(String(r.signUrl || 'http://x/#d=&t=').replace('#', '?'));
  return { ...r, d: u.searchParams.get('d'), tok: u.searchParams.get('t') };
}

// ---------- A. V1 compatibility + fingerprint epoch ----------
{
  const m = mk({}); const kv = await m.getKVNamespace('PAYMENTS'); const ip = '203.0.113.10';
  const a = await acct(m, ip);
  const v1 = { fields: { biz: 'A', client: 'B', desc: 'x', price: '1', currency: 'USD', date: '2026-12-02' }, creatorSig: png, mode: 'remote' };
  const r = await call(m, ip, '/doc/create', { a, body: v1 }); const j = await J(r);
  t('A1 a V1 create with no template field succeeds (R8 V1 compatibility)', r.status === 200 && j.template === 'custom', r.status + ' ' + JSON.stringify(j).slice(0, 120));
  const r2 = await call(m, ip, '/doc/create', { a, body: { ...v1, template: '' } });
  t('A2 a present-but-blank template is still rejected', r2.status === 400);
  const r2b = await call(m, ip, '/doc/create', { a, body: { ...v1, v: 3 } });
  t('A2b a V3 request with no template is still rejected (R8: the current client must choose a starting point)', r2b.status === 400);
  const r3 = await call(m, ip, '/doc/create', { a, body: { ...v1, template: 'not-a-template' } });
  t('A3 an unknown template is still rejected', r3.status === 400);
  const r4 = await call(m, ip, '/doc/create', { a, body: { ...v1, mode: 'inperson', otherSig: png } }); const j4 = await J(r4);
  t('A4 a V1 in-person create works and gets signature fingerprints', r4.status === 200 && j4.status === 'signed');
  const epochRaw = await kv.get('sc:fp-epoch:v1');
  t('A5 the first in-person create stamped this environment\'s fingerprint epoch (now-ish, ISO)', !!epochRaw && Math.abs(Date.parse(epochRaw) - Date.now()) < 60000, String(epochRaw));
  const stamped = epochRaw;
  const r5 = await call(m, ip, '/doc/create', { a, body: { ...v1, mode: 'inperson', otherSig: png } }); await J(r5);
  t('A6 the epoch is written once and never moved by later activity', (await kv.get('sc:fp-epoch:v1')) === stamped);

  // Simulate the production hazard: the OLD code (no fingerprints) wrote an in-person record on 2 Dec 2026, i.e. AFTER the old fixed
  // cutoff of 2026-12-01, and this code is deployed on 3 Dec 2026.
  await kv.put('sc:fp-epoch:v1', '2026-12-03T00:00:00.000Z');
  const m2 = mk({}); const kv2 = await m2.getKVNamespace('PAYMENTS'); // fresh isolate memo
  await kv2.put('sc:fp-epoch:v1', '2026-12-03T00:00:00.000Z');
  const a2 = await acct(m2, '203.0.113.11');
  const seed = await J(await call(m2, '203.0.113.11', '/doc/create', { a: a2, body: { ...v1, mode: 'inperson', otherSig: png } }));
  const rec = JSON.parse(await kv2.get('doc:' + seed.id)); delete rec.otherSigHash; delete rec.finalHash; delete rec.creatorSigHash; rec.created = '2026-12-02T10:00:00.000Z';
  await kv2.put('doc:' + seed.id, JSON.stringify(rec));
  const vOld = await call(m2, '203.0.113.11', '/doc/verify?id=' + seed.id); const vj = await J(vOld);
  t('A7 an unfingerprinted record written by old code on 2 Dec (before the 3 Dec deploy) is labelled legacy, NOT an integrity failure', vOld.status === 200 && vj.integrity === 'legacy-unverifiable', vOld.status + ' ' + vj.integrity);
  const after = { ...rec, created: '2026-12-03T00:00:01.000Z' }; await kv2.put('doc:' + seed.id, JSON.stringify(after));
  const vNew = await call(m2, '203.0.113.11', '/doc/verify?id=' + seed.id);
  t('A8 a record created after the epoch without fingerprints is still an integrity failure (409)', vNew.status === 409, String(vNew.status));
  await kv2.put('doc:' + seed.id, JSON.stringify({ ...rec, fields: { ...rec.fields, desc: rec.fields.desc + ' edited' } }));
  const vTam = await call(m2, '203.0.113.11', '/doc/verify?id=' + seed.id);
  t('A9 a pre-epoch record whose text was changed is still an integrity failure (409)', vTam.status === 409, String(vTam.status));
  await kv2.put('doc:' + seed.id, JSON.stringify(rec));
  const before = await kv2.get('doc:' + seed.id); await call(m2, '203.0.113.11', '/doc/verify?id=' + seed.id);
  t('A10 reading a legacy record never rewrites it', (await kv2.get('doc:' + seed.id)) === before);
  // Owner pin
  const m3 = mk({ SC_LEGACY_FP_CUTOFF: '2026-11-15T00:00:00.000Z' }); const kv3 = await m3.getKVNamespace('PAYMENTS');
  const a3 = await acct(m3, '203.0.113.12');
  const s3 = await J(await call(m3, '203.0.113.12', '/doc/create', { a: a3, body: { ...v1, mode: 'inperson', otherSig: png } }));
  const r3rec = JSON.parse(await kv3.get('doc:' + s3.id)); delete r3rec.otherSigHash; delete r3rec.finalHash; delete r3rec.creatorSigHash; r3rec.created = '2026-12-02T10:00:00.000Z';
  await kv3.put('doc:' + s3.id, JSON.stringify(r3rec));
  const vPin = await call(m3, '203.0.113.12', '/doc/verify?id=' + s3.id);
  t('A11 SC_LEGACY_FP_CUTOFF still pins the epoch explicitly (and writes no epoch key)', vPin.status === 409 && !(await kv3.get('sc:fp-epoch:v1')), String(vPin.status));
  await m.dispose(); await m2.dispose(); await m3.dispose();
}

// ---------- B. invitation caps ----------
{
  const m = mk({}); const ip = '203.0.113.20'; const a = await acct(m, ip);
  const docs = []; for (let i = 0; i < 2; i++) docs.push(await remoteDoc(m, ip, a));
  const inv = (doc, to, ipx = ip) => call(m, ipx, '/doc/invite', { a, body: { d: doc.d, t: doc.tok, to } });
  const seq = [];
  for (let i = 1; i <= 5; i++) seq.push((await inv(docs[0], `p${i}@example.com`, '203.0.113.2' + i)).status);
  t('B1 five distinct recipients per document are accepted', seq.every(s => s === 200), seq.join(','));
  const six = await inv(docs[0], 'p6@example.com', '203.0.113.26'); const sj = await J(six);
  t('B2 the sixth recipient on one document is refused (429 invite_limit_document)', six.status === 429 && sj.error === 'invite_limit_document', six.status + ' ' + sj.error);
  const dup = await inv(docs[0], 'p1@example.com', '203.0.113.27'); const dj = await J(dup);
  t('B3 re-inviting an address already invited is an idempotent duplicate, not a cap hit', dup.status === 200 && dj.duplicate === true);
  const other = await inv(docs[1], 'q1@example.com', '203.0.113.28');
  t('B4 a second document of the same account still works (the cap is per document)', other.status === 200);
  await m.dispose();
}
{
  const m = mk({ INVITE_PER_DOC_LIMIT: '1', INVITE_PER_ACCOUNT_DAY_LIMIT: '2' }); const ip = '203.0.113.30'; const a = await acct(m, ip);
  const docs = []; for (let i = 0; i < 3; i++) docs.push(await remoteDoc(m, ip, a));
  const inv = (doc, to, ipx) => call(m, ipx, '/doc/invite', { a, body: { d: doc.d, t: doc.tok, to } });
  const s1 = await inv(docs[0], 'a1@example.com', '203.0.113.31');
  const s2 = await inv(docs[0], 'a2@example.com', '203.0.113.32'); const j2 = await J(s2);
  const s3 = await inv(docs[1], 'b1@example.com', '203.0.113.33');
  const s4 = await inv(docs[2], 'c1@example.com', '203.0.113.34'); const j4 = await J(s4);
  t('B5 env INVITE_PER_DOC_LIMIT is honoured', s1.status === 200 && s2.status === 429 && j2.error === 'invite_limit_document', [s1.status, s2.status].join(','));
  t('B6 a document-cap refusal does not spend the account\'s daily allowance', s3.status === 200, String(s3.status));
  t('B7 the per-account daily cap stops the next invitation (429 invite_limit_account)', s4.status === 429 && j4.error === 'invite_limit_account', s4.status + ' ' + j4.error);
  const b = await acct(m, '203.0.113.35'); const bd = await remoteDoc(m, '203.0.113.35', b);
  const sb = await call(m, '203.0.113.36', '/doc/invite', { a: b, body: { d: bd.d, t: bd.tok, to: 'z1@example.com' } });
  t('B8 another account is not affected by the first account\'s daily cap', sb.status === 200, String(sb.status));
  await m.dispose();
}

// ---------- C. per-IP sub-limits ----------
{
  const m = mk({}); const ip = '198.51.100.40';
  const accts = []; for (let i = 0; i < 3; i++) accts.push(await acct(m, '198.51.100.4' + (i + 1)));
  const codes = [];
  for (let i = 0; i < 32; i++) codes.push((await call(m, ip, '/doc/pdf?d=' + 'a'.repeat(18), { a: accts[i % 3] })).status);
  t('C1 three accounts behind one IP share ONE /doc/pdf budget: 30 answered, then 429', codes.slice(0, 30).every(c => c !== 429) && codes[30] === 429 && codes[31] === 429, codes.join(','));
  const ra = await call(m, ip, '/doc/pdf?d=' + 'a'.repeat(18), { a: accts[0] });
  t('C2 the PDF 429 carries Retry-After', ra.status === 429 && Number(ra.headers.get('Retry-After')) >= 1);
  const otherIp = await call(m, '198.51.100.49', '/doc/pdf?d=' + 'a'.repeat(18), { a: accts[0] });
  t('C3 a different IP is unaffected', otherIp.status !== 429, String(otherIp.status));
  const ip2 = '198.51.100.50'; const hc = [];
  const a2 = await acct(m, '198.51.100.51'), a3 = await acct(m, '198.51.100.52'), a4 = await acct(m, '198.51.100.53');
  for (let i = 0; i < 62; i++) hc.push((await call(m, ip2, '/doc/history?d=' + 'b'.repeat(18), { a: [a2, a3, a4][i % 3] })).status);
  t('C4 /doc/history across several accounts on one IP is capped at 60/min (then 429)', hc.slice(0, 60).every(c => c !== 429) && hc[60] === 429, hc.slice(58).join(','));
  await m.dispose();
}

// ---------- D. /doc/accept contract used by the owner approval UI ----------
{
  const m = mk({}); const ip = '203.0.113.60'; const a = await acct(m, ip);
  const d = await remoteDoc(m, ip, a);
  const counter = await J(await call(m, '203.0.113.61', '/doc/counter', { body: { d: d.d, t: d.tok, baseHash: d.hash, template: 'custom', fields: F({ price: '150.00' }) } }));
  t('D1 the invited person can propose a counter version without an account', counter.ok === true && counter.version === 2 && !!counter.signUrl, JSON.stringify(counter).slice(0, 100));
  const hist = await J(await call(m, ip, '/doc/history?d=' + d.d, { a }));
  const last = (hist.history || []).filter(v => v.hash === hist.hash).pop() || {};
  t('D2 the owner\'s history shows the current version was proposed by the invitee (this is what the UI keys on)', hist.ok && last.by === 'invitee' && last.action === 'counter');
  const meRow = ((await J(await call(m, ip, '/account/me', { a }))).docs || []).find(x => x.id === d.d) || {};
  t('D2b the owner\'s document list flags the row as awaiting approval', meRow.awaitingApproval === true, JSON.stringify(meRow.awaitingApproval));
  const sTok = new URL(counter.signUrl.replace('#', '?')).searchParams.get('t');
  const signEarly = await call(m, '203.0.113.62', '/doc/sign', { body: { d: d.d, t: sTok, sig: png, name: 'Bob Client', agree: true, hash: counter.hash } }); await J(signEarly);
  t('D3 the invited person cannot sign their own proposal before the owner approves', signEarly.status === 409, String(signEarly.status));
  const noAuth = await call(m, '203.0.113.63', '/doc/accept', { body: { d: d.d, hash: counter.hash, sig: png } });
  t('D4 accept needs the owner (no credential = 401)', noAuth.status === 401);
  const stranger = await acct(m, '203.0.113.64');
  const strangerTry = await call(m, '203.0.113.64', '/doc/accept', { a: stranger, body: { d: d.d, hash: counter.hash, sig: png } });
  t('D5 another account cannot approve (404)', strangerTry.status === 404, String(strangerTry.status));
  const noSig = await call(m, ip, '/doc/accept', { a, body: { d: d.d, hash: counter.hash } });
  t('D6 approval without a signature is refused (409)', noSig.status === 409);
  const stale = await call(m, ip, '/doc/accept', { a, body: { d: d.d, hash: d.hash, sig: png } });
  t('D7 approving an older hash is refused (409): only the current version can be approved', stale.status === 409);
  const ok = await call(m, ip, '/doc/accept', { a, body: { d: d.d, hash: counter.hash, sig: png } }); const oj = await J(ok);
  t('D8 the owner approves the current version with a signature (200, version 2)', ok.status === 200 && oj.ok === true && oj.version === 2 && oj.hash === counter.hash, ok.status + ' ' + JSON.stringify(oj));
  const meAfter = ((await J(await call(m, ip, '/account/me', { a }))).docs || []).find(x => x.id === d.d) || {};
  t('D8b once approved, the row no longer awaits approval', meAfter.awaitingApproval === false, JSON.stringify(meAfter.awaitingApproval));
  const sign = await call(m, '203.0.113.65', '/doc/sign', { body: { d: d.d, t: sTok, sig: png, name: 'Bob Client', agree: true, hash: counter.hash } });
  t('D9 after approval the invited person can sign exactly that version', sign.status === 200, String(sign.status));
  await m.dispose();
}
// ---------- E. French mail has no leaked English fallback line ----------
{
  const esbuild = (await import('esbuild')).default;
  const { mkdtempSync, writeFileSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const { pathToFileURL } = await import('node:url');
  const out = await esbuild.build({ entryPoints: [new URL('../src/email-templates.js', import.meta.url).pathname], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  const file = join(mkdtempSync(join(tmpdir(), 'sc-pg-mail-')), 'tpl.mjs'); writeFileSync(file, out.outputFiles[0].text);
  const { renderTemplate, TEMPLATE_IDS_FR } = await import(pathToFileURL(file).href);
  const env = { SITE_ORIGIN: 'https://signedchange-v2-preview.signedchange.workers.dev', ENVIRONMENT: 'preview' };
  const data = { token: 'a'.repeat(40), docId: 'D'.repeat(18), sender: 'Ada', title: 'Avenant', viewKey: 'v'.repeat(30) };
  const bad = [];
  for (const id of TEMPLATE_IDS_FR) { const r = renderTemplate(id, data, env, { lang: 'fr' }); if (!r.ok) continue; if (/If the button does not work/.test(r.html)) bad.push(id); }
  const en = renderTemplate('account.verify', data, env, { lang: 'en' }); const fr = renderTemplate('account.verify', data, env, { lang: 'fr' });
  t('E1 no French template still contains the English "If the button does not work" line (' + TEMPLATE_IDS_FR.length + ' French templates checked)', bad.length === 0, bad.join(','));
  t('E2 the French link-fallback line is French and the English one is unchanged', /Si le bouton ne fonctionne pas, copiez ce lien/.test(fr.html) && /If the button does not work, copy this link/.test(en.html));
}
console.log(`${res.filter(Boolean).length}/${res.length} passed`);
process.exit(res.every(Boolean) ? 0 : 1);
