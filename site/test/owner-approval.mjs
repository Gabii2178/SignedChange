// Phase G (GAP-INT-2): owner approval UI for an invited person's counter-proposal (POST /doc/accept), English and French.
// Real app.js in headless Chrome (Playwright, local server + Miniflare Worker). No network, no real mail, no payment page.
import { start } from './phase-d-harness.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { artifactDir } from '../../scripts/browser-env.mjs';
const png = 'data:image/png;base64,' + readFileSync(new URL('../../worker/test/sig.png', import.meta.url)).toString('base64');
const results = [];
const t = (name, ok, info = '') => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !info ? '' : '  -> ' + info)); };
const h = await start(8802);
const api = async (path, { method, body, a } = {}) => {
  const r = await fetch(h.ORIGIN + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(a ? { Authorization: 'Bearer ' + a.id + '.' + a.key } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch { /* not json */ }
  return { s: r.status, ...j };
};
const fields = (x = {}) => ({ biz: 'Ada Builds', contact: 'ada@example.com', client: 'Bob Client', clientContact: 'bob@example.com', job: 'Kitchen', desc: 'Add an extra valve', price: '120.00', currency: 'USD', date: '2026-12-02', title: 'Extra valve', ...x });
async function scenario() {
  const a = await api('/account/new', { method: 'POST' });
  const made = await api('/doc/create', { a, body: { v: 3, template: 'custom', fields: fields(), creatorSig: png, mode: 'remote' } });
  const token = new URL(made.signUrl.replace('#', '?')).searchParams.get('t');
  const counter = await api('/doc/counter', { body: { d: made.id, t: token, baseHash: made.hash, template: 'custom', fields: fields({ price: '175.00', desc: 'Add an extra valve and a drain' }) } });
  const newToken = new URL(counter.signUrl.replace('#', '?')).searchParams.get('t');
  return { a, id: made.id, v1hash: made.hash, v2hash: counter.hash, newToken };
}
async function openDetail(pg, a) {
  await pg.goto(h.ORIGIN + '/app.html', { waitUntil: 'networkidle' });
  await pg.evaluate(acct => localStorage.setItem('sc_acct', JSON.stringify(acct)), { id: a.id, key: a.key });
  await pg.goto(h.ORIGIN + '/app.html#docs', { waitUntil: 'networkidle' });
  await pg.reload({ waitUntil: 'networkidle' });
  await pg.waitForSelector('#history .hdoc', { timeout: 15000 });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  for (const lang of ['en', 'fr']) {
    const S = await scenario();
    const pg = await h.page({ width: 1100, height: 1000, lang });
    await openDetail(pg, S.a);
    const card = await pg.evaluate(() => { const c = document.querySelector('#history .hdoc'); const p = c && c.querySelector('[data-awaiting]'); return { badge: p ? p.textContent : '', buttons: [...c.querySelectorAll('button')].map(b => b.textContent) }; });
    const wantBadge = lang === 'en' ? /Waiting for your approval/ : /En attente de votre approbation/;
    const wantBtn = lang === 'en' ? 'Review and approve' : 'Examiner et approuver';
    t(`[${lang}] the document list flags the row and offers "${wantBtn}"`, wantBadge.test(card.badge) && card.buttons.includes(wantBtn), JSON.stringify(card));
    await pg.locator('#history .hdoc button', { hasText: wantBtn }).click();
    await pg.waitForSelector('#detailApprove', { timeout: 15000 });
    const view = await pg.evaluate(() => ({ title: document.getElementById('approveTitle').textContent, explain: document.getElementById('approveExplain').textContent, agree: document.querySelector('label[for=approveAgree]').textContent, btn: document.getElementById('approveBtn').textContent, hash: document.getElementById('detailApprove').dataset.hash, compare: !!document.getElementById('detailCompare'), changes: (document.getElementById('detailCompare') || {}).innerText || '' }));
    const wantTitle = lang === 'en' ? 'This change needs your approval' : 'Cette modification attend votre approbation';
    t(`[${lang}] the approval panel is shown in the right language with the invited person's name and version number`, view.title === wantTitle && /Bob Client/.test(view.explain) && / 2/.test(view.explain) && !/\{n\}|\{name\}/.test(view.explain + view.agree), JSON.stringify(view));
    await pg.locator('#detailApprove').screenshot({ path: join(artifactDir(), `owner-approval-panel-${lang}.png`) });
    t(`[${lang}] the panel is bound to the CURRENT version hash and sits beside the "what changed" comparison`, view.hash === S.v2hash && view.compare && /175/.test(view.changes), view.hash + ' vs ' + S.v2hash);
    // 1. No agreement, no signature: nothing is sent.
    await pg.click('#approveBtn'); await sleep(200);
    const m1 = await pg.textContent('#approveMsg');
    t(`[${lang}] approving without ticking the box is refused client-side`, m1.length > 5 && (await api('/doc/history?d=' + S.id, { a: S.a })).history.every(v => v.action !== 'accept'), m1);
    await pg.check('#approveAgree'); await pg.click('#approveBtn'); await sleep(200);
    const m2 = await pg.textContent('#approveMsg');
    t(`[${lang}] approving without a signature is refused client-side`, m2.length > 5 && m2 !== m1, m2);
    // 2. Sign by typing the business name, approve.
    await pg.click('#typeApprove');
    const signed = await pg.evaluate(() => { const c = document.getElementById('sigApprove'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) ink++; return ink; });
    t(`[${lang}] typing the name draws a real signature on the approval pad`, signed > 200, String(signed));
    // Sign link of version 2 cannot be used yet.
    const early = await api('/doc/sign', { body: { d: S.id, t: S.newToken, sig: png, name: 'Bob Client', agree: true, hash: S.v2hash } });
    t(`[${lang}] before approval the invited person cannot sign version 2 (409)`, early.s === 409, String(early.s));
    await pg.click('#approveBtn');
    await pg.waitForFunction(() => !document.getElementById('detailApprove'), null, { timeout: 15000 });
    const hist = await api('/doc/history?d=' + S.id, { a: S.a });
    const accepted = (hist.history || []).filter(v => v.action === 'accept');
    t(`[${lang}] the approval was recorded by the server for the current version only`, accepted.length === 1 && accepted[0].hash === S.v2hash && accepted[0].by === 'owner' && hist.version === 2, JSON.stringify(accepted));
    const row = ((await api('/account/me', { a: S.a })).docs || []).find(x => x.id === S.id) || {};
    t(`[${lang}] the list row no longer awaits approval`, row.awaitingApproval === false, String(row.awaitingApproval));
    const after = await api('/doc/sign', { body: { d: S.id, t: S.newToken, sig: png, name: 'Bob Client', agree: true, hash: S.v2hash } });
    t(`[${lang}] after approval the invited person can sign exactly version 2 (200)`, after.s === 200, String(after.s));
    t(`[${lang}] no page errors`, pg.errors.length === 0, pg.errors.join(' | '));
    await pg.context().close();
  }
  // Stale approval: the proposal changes while the panel is open. The server must refuse and the UI must say so; nothing is approved.
  {
    const S = await scenario();
    const pg = await h.page({ width: 1100, height: 1000, lang: 'en' });
    await openDetail(pg, S.a);
    await pg.locator('#history .hdoc button', { hasText: 'Review and approve' }).click();
    await pg.waitForSelector('#detailApprove', { timeout: 15000 });
    const again = await api('/doc/counter', { body: { d: S.id, t: S.newToken, baseHash: S.v2hash, template: 'custom', fields: fields({ price: '999.00' }) } });
    await pg.check('#approveAgree'); await pg.click('#typeApprove'); await pg.click('#approveBtn'); await sleep(800);
    const msg = await pg.textContent('#approveMsg');
    const hist = await api('/doc/history?d=' + S.id, { a: S.a });
    t('a newer proposal arrives while the panel is open: approving the old version is refused and nothing is approved', again.ok === true && /changed/.test(msg) && (hist.history || []).every(v => v.action !== 'accept'), msg + ' / ' + JSON.stringify((hist.history || []).map(v => v.action)));
    await pg.context().close();
  }
  // The approval panel never appears for versions the owner proposed or already approved, or to the invited person.
  {
    const a = await api('/account/new', { method: 'POST' });
    const made = await api('/doc/create', { a, body: { v: 3, template: 'custom', fields: fields(), creatorSig: png, mode: 'remote' } });
    const pg = await h.page({ width: 1100, height: 1000, lang: 'en' });
    await openDetail(pg, a);
    await pg.locator('#history .hdoc > button').first().click();
    await pg.waitForSelector('#detailTrail', { timeout: 15000 });
    t('an untouched pending document shows no approval panel and no awaiting flag', (await pg.locator('#detailApprove').count()) === 0 && (await pg.locator('#history [data-awaiting]').count()) === 0);
    await pg.context().close();
    const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
    const fn = /function renderOwnerApproval[\s\S]*?\n\/\/ R12/.exec(source)[0];
    t('the approval panel code never writes HTML from data (textContent only, no innerHTML)', !/innerHTML/.test(fn));
  }
} finally { await h.stop(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
