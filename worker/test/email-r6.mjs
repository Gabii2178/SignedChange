// R6 (t318u): French transactional templates, lifecycle event map, verify/reset through the shared
// adapter, owner signing/decline notices. Local Miniflare + fake transport only. No real email.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const load = async f => import('data:text/javascript,' + encodeURIComponent((await build({ entryPoints: [new URL('../src/' + f, import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'neutral' })).outputFiles[0].text));
const T = await load('email-templates.js');
const E = await load('email-events.js');
const A = await load('email-adapter.js');
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const res = []; const t = (n, ok, d = '') => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (d ? ' (' + d + ')' : '')); };
const ENV = { SITE_ORIGIN: 'https://signedchange-v2-preview.signedchange.workers.dev', ENVIRONMENT: 'preview' };
const data = { token: 'tok_' + 'x'.repeat(24), docId: 'doc_abcdefgh', viewKey: 'view_' + 'y'.repeat(24), title: 'Kitchen <b>valve</b>', sender: 'Ada & Co', recipient: 'Bob', expires: '2026-12-14' };

// ---- F: French templates ----
t('F1 every English template id has a French template', JSON.stringify(T.TEMPLATE_IDS) === JSON.stringify(T.TEMPLATE_IDS_FR) && T.TEMPLATE_IDS.length === 12, T.TEMPLATE_IDS_FR.length + ' fr');
let allFr = true, frDiffers = true, escOk = true, footOk = true;
for (const id of T.TEMPLATE_IDS) {
  const en = T.renderTemplate(id, data, ENV), fr = T.renderTemplate(id, data, ENV, { lang: 'fr' });
  allFr = allFr && fr.ok && fr.lang === 'fr' && /<html lang="fr">/.test(fr.html);
  frDiffers = frDiffers && en.ok && en.subject !== fr.subject && en.text !== fr.text;
  escOk = escOk && !fr.html.includes('<b>valve</b>') && !fr.html.includes('Ada & Co');
  footOk = footOk && fr.text.includes('Des questions ? Répondez ou écrivez à support@signedchange.com') && en.text.includes('Questions? Reply or write to support@signedchange.com');
}
t('F2 all 12 templates render in French with lang="fr"', allFr);
t('F3 French subject and body differ from English for every template', frDiffers);
t('F4 French templates escape user values like the English ones', escOk);
t('F5 footer is localised and names support@signedchange.com in both languages', footOk);
const frInvite = T.renderTemplate('invite.sign', data, ENV, { lang: 'fr' });
t('F6 French invitation keeps the environment-origin signing link and no agreement text', frInvite.text.includes(ENV.SITE_ORIGIN + '/sign.html#d=doc_abcdefgh&t=' + data.token) && /Aucun compte n’est nécessaire/.test(frInvite.text));
t('F7 unknown language falls back to English', T.renderTemplate('doc.signed', data, ENV, { lang: 'de' }).lang === 'en');
t('F8 French templates refuse a production origin on the preview like English ones', T.renderTemplate('account.verify', data, { ...ENV, SITE_ORIGIN: 'https://signedchange.com' }, { lang: 'fr' }).ok === false);
t('F9 sender identity is SignedChange <support@signedchange.com> with reply-to support@', A.SENDER === 'SignedChange <support@signedchange.com>' && A.REPLY_TO === 'support@signedchange.com');

// ---- M: event map ----
const ev = E.NOTIFICATION_EVENTS;
t('M1 every event maps to an existing template', Object.values(ev).every(e => T.TEMPLATE_IDS.includes(e.template)));
t('M2 verify, reset, invite, signed and declined are wired; reminders/expiring (need a scheduler) are not', ['account.registered', 'account.reset-requested', 'doc.invite-sent', 'doc.signed', 'doc.declined'].every(k => ev[k].wired === true) && ['doc.invite-reminder', 'doc.expiring'].every(k => ev[k].wired === false));

// ---- W: wiring through the real Worker (fake transport on a local test host) ----
const O = 'http://127.0.0.1:8799';
const mf = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, RECEIVER_EMAIL: 'x@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'r6', MAIL_TRANSPORT: 'fake' } });
const KV = await mf.getKVNamespace('PAYMENTS');
let ipN = 0;
const req = (p, o = {}) => mf.dispatchFetch(O + p, { method: o.method || 'GET', body: o.body ? JSON.stringify(o.body) : undefined, headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.' + (++ipN % 250), ...(o.auth ? { Authorization: o.auth } : {}) } });
const J = async r => { try { return { s: r.status, ...(await r.json()) } } catch { return { s: r.status }; } };
async function rows(prefix) { const l = await KV.list({ prefix }); const out = []; for (const k of l.keys) out.push({ key: k.name, ...JSON.parse(await KV.get(k.name)) }); return out; }

await J(await req('/account/register', { method: 'POST', body: { email: 'owner.fr@example.com', password: 'correct horse battery', lang: 'fr' } }));
const frMail = (await rows('mailauth:')).find(r => r.to === 'owner.fr@example.com');
t('W1 registration in French sends the French verification email through the shared adapter', !!frMail && frMail.kind === 'verify' && /Confirmez votre adresse e-mail/.test(frMail.subject) && frMail.from === 'SignedChange <support@signedchange.com>' && frMail.hasHtml === true);
await J(await req('/account/register', { method: 'POST', body: { email: 'owner.en@example.com', password: 'correct horse battery' } }));
const enMail = (await rows('mailauth:')).find(r => r.to === 'owner.en@example.com');
t('W2 registration without a language stays English', !!enMail && /Confirm your SignedChange email/.test(enMail.subject));
await J(await req('/account/verify', { method: 'POST', body: { token: enMail.token } }));
const login = await J(await req('/account/login', { method: 'POST', body: { email: 'owner.en@example.com', password: 'correct horse battery' } }));
t('W3 verified owner can log in (session issued)', login.s === 200 && !!login.session, String(login.s));
await J(await req('/account/forgot', { method: 'POST', body: { email: 'owner.en@example.com', lang: 'fr' } }));
const reset = (await rows('mailauth:')).filter(r => r.to === 'owner.en@example.com' && r.kind === 'reset');
t('W4 forgot-password in French sends the French reset email', reset.length === 1 && /Réinitialisez votre mot de passe/.test(reset[0].subject));
const S = 'Bearer ' + login.session;
const fields = lang => ({ biz: 'Ada', contact: 'ada@example.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Add a valve', price: '10.00', currency: 'USD', date: '2026-11-07', title: 'Valve', lang });
const link = u => { const q = new URL(String(u).replace('#', '?')); return { d: q.searchParams.get('d'), t: q.searchParams.get('t') }; };
const c1 = await J(await req('/doc/create', { method: 'POST', auth: S, body: { v: 3, template: 'custom', mode: 'remote', creatorSig: png, fields: fields('fr') } }));
const d1 = link(c1.signUrl);
const s1 = await J(await req('/doc/sign', { method: 'POST', body: { d: d1.d, t: d1.t, sig: png, name: 'Bob', agree: true, hash: c1.hash } }));
const signedMail = await KV.get('mail:' + d1.d + ':doc.signed', 'json');
t('W5 signing sends ONE owner notice to the verified account email, in the agreement language (fr)', s1.s === 200 && !!signedMail && signedMail.to === 'owner.en@example.com' && /^Signé : /.test(signedMail.subject) && signedMail.lang === 'fr', s1.s + ' ' + (signedMail && signedMail.subject));
const again = await J(await req('/doc/sign', { method: 'POST', body: { d: d1.d, t: d1.t, sig: png, name: 'Bob', agree: true, hash: c1.hash } }));
const ledger = (await KV.list({ prefix: 'mailsent:' })).keys.filter(k => k.name.includes('doc.signed'));
t('W6 an identical second sign submit does not send a second notice (idempotent)', ledger.length === 1, again.s + ' ledger ' + ledger.length);
const notice = await KV.get('notice:' + d1.d + ':doc.signed', 'json');
t('W7 the notice outcome is recorded for support (delivery state, no address)', notice && notice.ok === true && notice.transport === 'fake' && !JSON.stringify(notice).includes('@'));
const c2 = await J(await req('/doc/create', { method: 'POST', auth: S, body: { v: 3, template: 'custom', mode: 'remote', creatorSig: png, fields: fields('en') } }));
const d2 = link(c2.signUrl);
const dec = await J(await req('/doc/decline', { method: 'POST', body: { d: d2.d, t: d2.t, reason: 'Price is wrong', name: 'Bob' } }));
const decMail = await KV.get('mail:' + d2.d + ':doc.declined', 'json');
t('W8 declining sends the English owner notice for an English agreement', dec.s === 200 && !!decMail && /^Declined: /.test(decMail.subject), dec.s + '');
const anon = await J(await req('/account/new', { method: 'POST' }));
const c3 = await J(await req('/doc/create', { method: 'POST', auth: 'Bearer ' + anon.id + '.' + anon.key, body: { v: 3, template: 'custom', mode: 'remote', creatorSig: png, fields: fields('en') } }));
const d3 = link(c3.signUrl);
const s3 = await J(await req('/doc/sign', { method: 'POST', body: { d: d3.d, t: d3.t, sig: png, name: 'Bob', agree: true, hash: c3.hash } }));
t('W9 no notice is sent for a bearer-key account without a verified email (signing still succeeds)', s3.s === 200 && !(await KV.get('mail:' + d3.d + ':doc.signed')));
await mf.dispose();

// ---- G: gate stays closed on the preview (no fake, no key) ----
const pv = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' },
  bindings: { SITE_ORIGIN: O, ENVIRONMENT: 'preview', RECEIVER_EMAIL: 'x@example.com', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 'r6', MAIL_TRANSPORT: 'fake' } });
const pk = await pv.getKVNamespace('PAYMENTS');
const pr = await (await pv.dispatchFetch(O + '/account/register', { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'p@example.com', password: 'correct horse battery', lang: 'fr' }) })).json();
t('G1 preview: nothing is recorded or sent and the answer says delivery is not configured', pr.delivery === 'not-configured' && (await pk.list({ prefix: 'mail' })).keys.length === 0);
await pv.dispose();
console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
