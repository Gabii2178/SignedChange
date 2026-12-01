// Phase C: single mail adapter, branded templates, invitation delivery. Local only.
// No real email and no live Resend call: unit tests inject fetch; Miniflare tests intercept all
// outbound requests with outboundService and fail if anything other than api.resend.com is called.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const load = async f => import('data:text/javascript,' + encodeURIComponent((await build({ entryPoints: [new URL('../src/' + f, import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'neutral' })).outputFiles[0].text));
const A = await load('email-adapter.js');
const T = await load('email-templates.js');
const E = await load('email-events.js');
const res = [];
const t = (n, ok) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const FAKE_KEY = 're_test_NOT_A_REAL_KEY_123456';
const PREVIEW = 'https://signedchange-v2-preview.signedchange.workers.dev';
const memKV = () => { const m = new Map(); return { m, get: async (k, type) => { const v = m.get(k); return v == null ? null : type === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, v); }, delete: async k => { m.delete(k); } }; };
const localReq = { url: 'http://w/x' };
const msg = { to: 'bob@example.com', subject: 'Hi', text: 'Body', html: '<p>Body</p>', kind: 'invite.sign' };
function spy(status, body = '{"id":"abc-123"}') { const calls = []; const f = async (url, init) => { calls.push({ url, init }); return new Response(body, { status }); }; f.calls = calls; return f; }
const live = extra => ({ RESEND_API_KEY: FAKE_KEY, MAIL_SEND_ENABLED: 'true', PAYMENTS: memKV(), ...extra });

// ---- U: adapter unit tests (injected fetch; no network) ----
let r = await A.sendMail({ PAYMENTS: memKV() }, msg, { fetch: spy(200) });
t('U1 no key: nothing sent, not-configured', r.ok === false && r.transport === 'none' && r.error === 'not-configured');
let f = spy(200); r = await A.sendMail({ RESEND_API_KEY: FAKE_KEY, PAYMENTS: memKV() }, msg, { fetch: f });
t('U2 key without MAIL_SEND_ENABLED: no provider call, sending-disabled', r.ok === false && r.error === 'sending-disabled' && f.calls.length === 0);
t('U3 fake transport refused on preview, production, and a non-test host', A.mailTransport({ MAIL_TRANSPORT: 'fake', ENVIRONMENT: 'preview' }, localReq) === 'none' && A.mailTransport({ MAIL_TRANSPORT: 'fake', ENVIRONMENT: 'production' }, localReq) === 'none' && A.mailTransport({ MAIL_TRANSPORT: 'fake' }, { url: 'https://signedchange.com/x' }) === 'none' && A.mailTransport({ MAIL_TRANSPORT: 'fake' }, localReq) === 'fake');
f = spy(200); r = await A.sendMail(live(), { ...msg, idempotencyKey: 'k1' }, { fetch: f });
const sent = f.calls[0] ? JSON.parse(f.calls[0].init.body) : {}; const hd = f.calls[0] ? f.calls[0].init.headers : {};
t('U4 Resend request: sender, reply-to, one recipient, html+text, idempotency key, bearer from env', r.ok === true && r.transport === 'resend' && r.id === 'abc-123' && f.calls[0].url === 'https://api.resend.com/emails' && sent.from === 'SignedChange <support@signedchange.com>' && sent.reply_to === 'support@signedchange.com' && sent.to.length === 1 && sent.to[0] === 'bob@example.com' && sent.html && sent.text && /^sc-invite\.sign-[a-f0-9]{48}$/.test(hd['Idempotency-Key']) && hd.Authorization === 'Bearer ' + FAKE_KEY && f.calls[0].init.redirect === 'manual');
const cases = [[422, 'rejected', false], [400, 'rejected', false], [401, 'provider-auth', false], [403, 'provider-auth', false], [429, 'rate-limited', true], [500, 'provider-error', true], [503, 'provider-error', true]];
let allOk = true, leak = false;
for (const [st, code, retry] of cases) { const out = await A.sendMail(live(), msg, { fetch: spy(st, '{"message":"bad ' + FAKE_KEY + ' bob@example.com"}') }); if (out.ok !== false || out.error !== code || out.retryable !== retry) allOk = false; if (JSON.stringify(out).includes(FAKE_KEY) || JSON.stringify(out).includes('message')) leak = true; }
t('U5 provider statuses map to stable codes (422/400 rejected, 401/403 auth, 429/5xx retryable)', allOk);
t('U6 results never carry the API key or the provider body', !leak && !JSON.stringify(r).includes(FAKE_KEY));
r = await A.sendMail(live(), msg, { fetch: async () => { throw new TypeError('fetch failed'); } });
const r2 = await A.sendMail(live(), msg, { fetch: async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; } });
t('U7 network failure and timeout are reported as retryable failures', r.ok === false && r.error === 'network' && r.retryable === true && r2.error === 'timeout' && r2.retryable === true);
f = spy(200); let bad = 0;
for (const to of ['', 'a', 'x@y', 'a@b.com\r\nBcc: z@z.com', 'a@b.com,c@d.com', '<a@b.com>', 'a'.repeat(250) + '@b.com']) { const out = await A.sendMail(live(), { ...msg, to }, { fetch: f }); if (out.error === 'invalid-recipient') bad++; }
t('U8 invalid or injected recipients are refused before any provider call', bad === 7 && f.calls.length === 0);
f = spy(200); await A.sendMail(live(), { ...msg, subject: 'Hi\r\nBcc: evil@x.com' }, { fetch: f });
t('U9 subject line breaks are removed (no header injection)', f.calls.length === 1 && !/[\r\n]/.test(JSON.parse(f.calls[0].init.body).subject));
const env9 = live(); f = spy(200);
const d1 = await A.sendMail(env9, { ...msg, idempotencyKey: 'same' }, { fetch: f }); const d2 = await A.sendMail(env9, { ...msg, idempotencyKey: 'same' }, { fetch: f });
t('U10 same idempotency key sends once; second call is a duplicate', d1.ok && d2.ok && d2.duplicate === true && f.calls.length === 1);
const env10 = live(); await A.sendMail(env10, { ...msg, idempotencyKey: 'retry' }, { fetch: spy(500) }); f = spy(200); const d3 = await A.sendMail(env10, { ...msg, idempotencyKey: 'retry' }, { fetch: f });
t('U11 a failed send is not recorded, so a retry is attempted', d3.ok === true && !d3.duplicate && f.calls.length === 1);
const kvF = memKV(); r = await A.sendMail({ MAIL_TRANSPORT: 'fake', PAYMENTS: kvF }, { ...msg, text: 'secret-token-zzz' }, { req: localReq });
const failF = await A.sendMail({ MAIL_TRANSPORT: 'fake', MAIL_FAIL: '1', PAYMENTS: memKV() }, msg, { req: localReq });
t('U12 fake transport records metadata only (no body) and can simulate failure', r.ok && r.transport === 'fake' && kvF.m.size === 1 && ![...kvF.m.values()].join().includes('secret-token-zzz') && failF.ok === false && failF.error === 'delivery-failed');

// ---- T: templates ----
const envP = { SITE_ORIGIN: PREVIEW, ENVIRONMENT: 'preview' };
const sample = { token: 'tok_' + 'a'.repeat(30), docId: 'd'.repeat(24), viewKey: 'v'.repeat(30), title: 'Kitchen change', sender: 'Ada', recipient: 'Bob', expires: '2026-12-15' };
const rendered = T.TEMPLATE_IDS.map(id => [id, T.renderTemplate(id, sample, envP)]);
t('T1 twelve templates render subject, HTML and plain text (' + T.TEMPLATE_IDS.length + ')', T.TEMPLATE_IDS.length === 12 && rendered.every(([, x]) => x.ok && x.subject && x.html.startsWith('<!doctype html>') && x.text.length > 40));
t('T2 every template is branded and names support@signedchange.com in HTML and text', rendered.every(([, x]) => x.html.includes('SignedChange') && x.html.includes('mailto:support@signedchange.com') && x.text.includes('support@signedchange.com')));
t('T3 every link uses the configured preview origin; none uses production or surge.sh', rendered.every(([, x]) => !x.html.includes('https://signedchange.com') && !x.html.includes('surge.sh') && (x.html.match(/href="https?:\/\/[^"]+"/g) || []).every(h => h.startsWith('href="' + PREVIEW))));
const prod = T.renderTemplate('invite.sign', sample, { SITE_ORIGIN: 'https://signedchange.com', ENVIRONMENT: 'production' });
t('T4 the same template uses the production origin when configured for production', prod.ok && prod.text.includes('https://signedchange.com/sign.html#d=' + sample.docId + '&t=' + sample.token));
t('T5 missing or mismatched origins refuse to render', T.renderTemplate('invite.sign', sample, {}).error === 'no-origin' && T.renderTemplate('invite.sign', sample, { SITE_ORIGIN: 'https://signedchange.com', ENVIRONMENT: 'preview' }).error === 'no-origin' && T.renderTemplate('invite.sign', sample, { SITE_ORIGIN: PREVIEW, ENVIRONMENT: 'production' }).error === 'no-origin' && T.renderTemplate('invite.sign', sample, { SITE_ORIGIN: 'http://evil.example' }).error === 'no-origin' && T.renderTemplate('invite.sign', sample, { SITE_ORIGIN: 'javascript:alert(1)' }).error === 'no-origin');
const xss = T.renderTemplate('invite.sign', { ...sample, title: '<script>alert(1)</script>', sender: '"><img src=x onerror=1>' }, envP);
t('T6 user values are escaped in HTML', xss.ok && !xss.html.includes('<script>') && !xss.html.includes('<img') && xss.html.includes('&lt;script&gt;'));
t('T7 a malformed token or document id gives no link', T.renderTemplate('invite.sign', { ...sample, token: 'short' }, envP).error === 'bad-link' && T.renderTemplate('account.verify', { token: 'x"><a' }, envP).error === 'bad-link' && T.renderTemplate('invite.sign', { ...sample, docId: '../x' }, envP).error === 'bad-link');
const inv = T.renderTemplate('invite.sign', { ...sample, desc: 'PRIVATE AGREEMENT WORDING' }, envP);
t('T8 invitation says no account is needed and carries no agreement text', inv.ok && /do not need an account/i.test(inv.text) && !inv.html.includes('PRIVATE AGREEMENT'));
t('T9 unknown template is refused', T.renderTemplate('nope', sample, envP).error === 'unknown-template');
const evTemplates = Object.values(E.NOTIFICATION_EVENTS).map(e => e.template);
t('T10 notification event map and template inventory match one-to-one', evTemplates.every(x => T.TEMPLATE_IDS.includes(x)) && T.TEMPLATE_IDS.every(x => evTemplates.includes(x)));

// ---- I: integrated /doc/invite through the built worker (outbound intercepted) ----
const png = 'data:image/png;base64,' + readFileSync(new URL('./sig.png', import.meta.url)).toString('base64');
const fields = { biz: 'Ada', contact: 'ada@x.com', client: 'Bob', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Private valve wording', price: '10.00', currency: 'USD', date: '2026-11-06', title: 'Change' };
const base = { SITE_ORIGIN: PREVIEW, RECEIVER_EMAIL: 'preview@invalid.example', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD', PAYPAL_VERIFY_URL: 'http://127.0.0.1:1/', TOKEN_SECRET: 't' };
let outbound = [], stray = [], nextStatus = 200;
function mf(extra) {
  return new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, bindings: { ...base, ...extra },
    outboundService: async request => { const u = new URL(request.url); if (u.host !== 'api.resend.com') { stray.push(request.url); return new Response('blocked', { status: 599 }); }
      outbound.push({ headers: Object.fromEntries(request.headers), body: JSON.parse(await request.text()) }); return new Response(nextStatus < 300 ? '{"id":"msg_1"}' : '{"message":"x"}', { status: nextStatus }); } });
}
const J = async x => { try { return await x.json(); } catch { return {}; } };
const rq = (m, p, o = {}) => m.dispatchFetch('http://w' + p, { method: o.method || 'GET', body: o.body, headers: { Origin: PREVIEW, 'Content-Type': 'application/json', 'CF-Connecting-IP': o.ip || '203.0.113.90', ...(o.headers || {}) } });
const Au = a => ({ Authorization: `Bearer ${a.id}.${a.key}` });
async function newDoc(m, ip) {
  const owner = await J(await rq(m, '/account/new', { method: 'POST', ip }));
  const made = await J(await rq(m, '/doc/create', { method: 'POST', ip, headers: Au(owner), body: JSON.stringify({ v: 3, template: 'custom', fields, creatorSig: png, mode: 'remote' }) }));
  const link = new URL(String(made.signUrl || 'http://x/#d=&t=').replace('#', '?'));
  return { owner, made, d: link.searchParams.get('d'), tok: link.searchParams.get('t') };
}
const w = mf({ RESEND_API_KEY: FAKE_KEY, MAIL_SEND_ENABLED: 'true', ENVIRONMENT: 'preview' });
const kv = await w.getKVNamespace('PAYMENTS');
const a = await newDoc(w, '203.0.113.91');
const inv1 = await rq(w, '/doc/invite', { method: 'POST', headers: Au(a.owner), body: JSON.stringify({ d: a.d, t: a.tok }) }); const inv1b = await J(inv1);
const o1 = outbound[0] || { body: {}, headers: {} };
t('I1 /doc/invite sends through the Resend adapter (' + inv1.status + ')', inv1.status === 200 && inv1b.accepted === true && inv1b.emailed === true && inv1b.transport === 'resend' && outbound.length === 1 && o1.body.from === 'SignedChange <support@signedchange.com>' && o1.body.reply_to === 'support@signedchange.com' && o1.body.to[0] === 'bob@example.com' && !!o1.headers['idempotency-key']);
t('I2 the emailed link is the preview origin signing link with the token', o1.body.text.includes(PREVIEW + '/sign.html#d=' + a.d + '&t=' + a.tok) && o1.body.html.includes(PREVIEW + '/sign.html#d=' + a.d + '&amp;t=' + a.tok) && !o1.body.text.includes('Private valve'));
const allKv = await Promise.all((await kv.list()).keys.map(async k => k.name + (await kv.get(k.name))));
t('I3 the raw signing token is not returned or stored in any mail record', !JSON.stringify(inv1b).includes(a.tok) && !allKv.some(x => x.startsWith('mail') && x.includes(a.tok)) && !allKv.join().includes(FAKE_KEY));
const dup = await J(await rq(w, '/doc/invite', { method: 'POST', headers: Au(a.owner), body: JSON.stringify({ d: a.d, t: a.tok }) }));
t('I4 a repeated invitation is a duplicate and calls Resend no second time', dup.duplicate === true && outbound.length === 1);
const g = await rq(w, '/doc/get?d=' + a.d + '&t=' + a.tok, { ip: '198.51.100.7' }); const gb = await J(g);
const s1 = await rq(w, '/doc/sign', { method: 'POST', ip: '198.51.100.7', body: JSON.stringify({ d: a.d, t: a.tok, sig: png, name: 'Bob', agree: true, hash: gb.hash }) });
const s2 = await rq(w, '/doc/sign', { method: 'POST', ip: '198.51.100.7', body: JSON.stringify({ d: a.d, t: a.tok, sig: png, name: 'Mallory', agree: true, hash: gb.hash }) });
const reopen = await rq(w, '/doc/get?d=' + a.d + '&t=' + a.tok, { ip: '198.51.100.7' }); const reopenB = await J(reopen);
const wrong = await rq(w, '/doc/get?d=' + a.d + '&t=' + 'x'.repeat(32), { ip: '198.51.100.8' });
t('I5 the invited person opens and signs with no account; the link cannot sign again; a wrong token fails (' + [g.status, s1.status, s2.status, reopen.status, reopenB.code, wrong.status].join('/') + ')', g.status === 200 && s1.status === 200 && s2.status === 410 && reopen.status === 410 && reopenB.code === 'used' && wrong.status === 404);
const b = await newDoc(w, '203.0.113.92');
const raw = JSON.parse(await kv.get('doc:' + b.d)); raw.signExp = Date.now() - 1000; await kv.put('doc:' + b.d, JSON.stringify(raw));
const exp = await rq(w, '/doc/get?d=' + b.d + '&t=' + b.tok, { ip: '198.51.100.9' });
t('I6 an expired invitation link is refused (' + exp.status + ')', exp.status === 410);
nextStatus = 422; const c = await newDoc(w, '203.0.113.93');
const f1 = await rq(w, '/doc/invite', { method: 'POST', headers: Au(c.owner), body: JSON.stringify({ d: c.d, t: c.tok }) }); const f1b = await J(f1);
const st = await J(await rq(w, '/doc/status?d=' + c.d, { headers: Au(c.owner) }));
t('I7 a provider rejection is 502, not claimed as delivered, and the document is unchanged (' + f1.status + ')', f1.status === 502 && f1b.accepted === false && f1b.emailed === false && f1b.error === 'rejected' && st.status === 'pending');
nextStatus = 200; const before = outbound.length;
const f2 = await J(await rq(w, '/doc/invite', { method: 'POST', headers: Au(c.owner), body: JSON.stringify({ d: c.d, t: c.tok }) }));
t('I8 after a failure, a retry really sends (not a false duplicate)', f2.accepted === true && f2.duplicate === false && outbound.length === before + 1);
await w.dispose();
outbound = [];
const off = mf({ RESEND_API_KEY: FAKE_KEY, ENVIRONMENT: 'preview', MAIL_TRANSPORT: 'fake' });
const e = await newDoc(off, '203.0.113.94');
const offR = await rq(off, '/doc/invite', { method: 'POST', headers: Au(e.owner), body: JSON.stringify({ d: e.d, t: e.tok }) }); const offB = await J(offR);
const offKv = await off.getKVNamespace('PAYMENTS'); const fakeRows = (await offKv.list({ prefix: 'mail:' })).keys.length;
t('I9 preview with a key but without MAIL_SEND_ENABLED sends nothing, and fake mail cannot run on preview', offR.status === 502 && offB.error === 'sending-disabled' && offB.transport === 'none' && outbound.length === 0 && fakeRows === 0);
await off.dispose();
t('I10 no request left for any host other than api.resend.com (' + stray.length + ')', stray.length === 0);

console.log(res.filter(Boolean).length + '/' + res.length);
process.exit(res.every(Boolean) ? 0 : 1);
