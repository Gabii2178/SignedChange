// Phase D browser regression checks for key customer journeys (headless Chrome via Playwright, local server + Miniflare).
// Run: node site/test/phase-d-ui.mjs   (see phase-d-harness.mjs for prerequisites)
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import { start, SITE } from './phase-d-harness.mjs';

const results = [];
const t = (name, ok, info = '') => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !info ? '' : '  -> ' + info)); };
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'test' ? [] : walk(p)) : [p]; });
const pages = walk(SITE).filter(p => p.endsWith('.html') && !/googlef/.test(p));

// ---- static: navigation inventory ----
const EXPECT = ['product.html', 'services.html', 'resources.html', 'pricing.html', 'about.html', 'app.html#account', 'app.html#create'];
const navBad = [], deadLinks = [];
for (const p of pages) {
  const html = readFileSync(p, 'utf8');
  const m = /<nav id="menu"[^>]*>([\s\S]*?)<\/nav>/.exec(html);
  if (m) {
    const hrefs = [...m[1].matchAll(/href="([^"]+)"/g)].map(x => x[1].replace(/^\//, ''));
    if (JSON.stringify(hrefs) !== JSON.stringify(EXPECT)) navBad.push(p.slice(SITE.length) + ' ' + hrefs.join(','));
  }
  for (const [, h] of html.matchAll(/href="([^"#?]*)(?:[#?][^"]*)?"/g)) {
    if (!h || /^(https?:|mailto:|tel:|data:)/.test(h)) continue;
    let f = h.startsWith('/') ? join(SITE, h) : normalize(join(dirname(p), h));
    if (f.endsWith('/')) f = join(f, 'index.html');
    if (!existsSync(f)) deadLinks.push(p.slice(SITE.length) + ' -> ' + h);
  }
}
t('every page with a primary menu has the same 7 destinations, Create goes to app.html#create (' + pages.length + ' pages)', navBad.length === 0, navBad.slice(0, 5).join(' | '));
t('no internal link points to a missing page', deadLinks.length === 0, deadLinks.slice(0, 5).join(' | '));
const appHtml = readFileSync(join(SITE, 'app.html'), 'utf8');
t('PayPal preview-guard anchors in app.html are unchanged', [
  '<div id="ppSub" class="ppsub"><p class="small">Loading secure PayPal / card checkout…</p></div>',
  '<div id="ppLife" class="ppsub"><p class="small">Loading secure PayPal / card checkout…</p></div>',
  'id="paySub" type="button" hidden>', 'id="payLife" type="button" hidden>'].every(a => appHtml.split(a).length === 2));
// R3 (integration): Gatekeeper removed the Apple/Microsoft buttons from app.html; the backend provider code stays
// in worker/src/oauth.js for a later phase. Assert the customer markup is gone and the backend hook is still there.
t('Apple and Microsoft buttons are removed from app.html; backend provider hooks remain in the worker', !/id="oauthApple"/.test(appHtml) && !/id="oauthMicrosoft"/.test(appHtml) && /'apple', 'microsoft'/.test(readFileSync(join(SITE, '../worker/src/oauth.js'), 'utf8')));

const h = await start(8796);
const errors = [];
try {
  // ---- header: not clipped, one row, no sideways scroll ----
  const clip = [], rows = [], overflow = [];
  for (const lang of ['en', 'fr']) for (const width of [390, 820, 1024, 1280, 1440]) for (const path of ['index.html', 'pricing.html', 'app.html', 'verify.html', 'sign.html']) {
    const pg = await h.page({ width, height: 900, lang, mobile: width < 600 });
    await pg.goto(h.ORIGIN + '/' + path, { waitUntil: 'networkidle' });
    const r = await pg.evaluate(() => {
      const hd = document.querySelector('header.site-nav').getBoundingClientRect();
      const a = document.querySelector('#menu .accent');
      let clipped = false;
      if (a && a.getClientRects().length) { const ar = a.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(a); const tr = rg.getBoundingClientRect(); clipped = tr.top < ar.top - 0.5 || tr.bottom > ar.bottom + 0.5 || tr.width > ar.width; }
      return { hh: hd.height, clipped, sw: document.documentElement.scrollWidth, vw: innerWidth };
    });
    if (r.clipped) clip.push(`${lang} ${width} ${path}`);
    if (r.hh > 72) rows.push(`${lang} ${width} ${path} ${r.hh}px`);
    if (r.sw > r.vw + 1) overflow.push(`${lang} ${width} ${path} ${r.sw}`);
    errors.push(...pg.errors.map(e => path + ': ' + e));
    await pg.context().close();
  }
  t('"Create a change record" header text is not clipped (EN/FR, 5 widths, 5 pages)', clip.length === 0, clip.join(' | '));
  t('header stays one row at phone, tablet and desktop widths', rows.length === 0, rows.join(' | '));
  t('no horizontal scrolling on key pages at 390/820/1024/1280/1440', overflow.length === 0, overflow.join(' | '));

  // ---- mobile/tablet menu ----
  for (const width of [390, 820]) {
    const pg = await h.page({ width, height: 900, mobile: width < 600 });
    await pg.goto(h.ORIGIN + '/index.html', { waitUntil: 'networkidle' });
    const burger = pg.locator('#burger');
    const visible = await burger.isVisible();
    if (!visible) { t(`menu button at ${width}px opens all 7 destinations and Escape closes it`, false, 'menu button not shown'); await pg.context().close(); continue; }
    await burger.click();
    const open = await pg.locator('#menu').isVisible();
    const links = await pg.locator('#menu a').evaluateAll(as => as.filter(a => a.getClientRects().length).length);
    await pg.keyboard.press('Escape');
    const closed = !(await pg.locator('#menu').isVisible());
    t(`menu button at ${width}px opens all 7 destinations and Escape closes it`, visible && open && links === 7 && closed, JSON.stringify({ visible, open, links, closed }));
    await pg.locator('#burger').click();
    await pg.locator('#menu a.accent').click();
    await pg.waitForLoadState('networkidle');
    t(`menu "Create a change record" at ${width}px opens the create form`, /app\.html#create$/.test(pg.url()) && await pg.locator('#view-create').isVisible());
    await pg.context().close();
  }

  // ---- language selector ----
  {
    const pg = await h.page({ width: 1280 });
    await pg.goto(h.ORIGIN + '/pricing.html', { waitUntil: 'networkidle' });
    await pg.locator('.lang-btn').click();
    await pg.locator('[data-lang="fr"]').click();
    const nav = await pg.locator('#menu a[href="pricing.html"]').textContent();
    const lang = await pg.evaluate(() => document.documentElement.lang);
    await pg.goto(h.ORIGIN + '/app.html', { waitUntil: 'networkidle' });
    const persisted = await pg.locator('#menu a.accent').textContent();
    t('language selector switches to French and it persists across pages', nav === 'Tarifs' && lang === 'fr' && /Créer/.test(persisted), JSON.stringify({ nav, lang, persisted }));
    await pg.locator('.lang-btn').click();
    await pg.locator('[data-lang="en"]').click();
    t('language selector switches back to English', (await pg.locator('#menu a.accent').textContent()) === 'Create a change record');
    await pg.context().close();
  }

  // ---- theme selector, navy chrome, white agreement sheet; wizard journey to review ----
  {
    const pg = await h.page({ width: 1280 });
    await pg.goto(h.ORIGIN + '/app.html#create', { waitUntil: 'networkidle' });
    const choices = await pg.locator('[data-theme-choice]').evaluateAll(bs => bs.map(b => b.getAttribute('data-theme-choice')).sort().join(','));
    t('theme selector offers Light, Dark and System', choices === 'dark,light,system', choices);
    await pg.locator('.theme-btn').click();
    await pg.locator('[data-theme-choice="dark"]').click();
    const theme = await pg.evaluate(() => document.documentElement.dataset.theme);
    const header = await pg.evaluate(() => getComputedStyle(document.querySelector('header.site-nav')).backgroundColor);
    // Header token: light #123B63, dark #0E1A27 (both dark navy, from sc.css).
    t('dark theme applies and the app chrome stays dark navy', theme === 'dark' && ['rgb(18, 59, 99)', 'rgb(14, 26, 39)'].includes(header), theme + ' ' + header);
    await pg.fill('#desc', 'Add a second valve in the kitchen.');
    await pg.click('#next');
    await pg.fill('#biz', 'Ada Contractor');
    await pg.fill('#client', 'Bob Client');
    await pg.fill('#clientContact', 'bob@example.com');
    await pg.click('#next');
    await pg.fill('#price', '120');
    await pg.click('#next');
    await pg.waitForTimeout(300);
    const sheet = await pg.evaluate(() => { const s = document.getElementById('reviewSheet'); return { vis: !!s.getClientRects().length && !s.closest('[hidden]'), bg: getComputedStyle(s).backgroundColor, text: s.textContent }; });
    t('create journey reaches Review with the agreement on a white sheet in dark theme', sheet.vis && sheet.bg === 'rgb(255, 255, 255)' && /second valve/.test(sheet.text) && /Bob Client/.test(sheet.text), JSON.stringify({ vis: sheet.vis, bg: sheet.bg }));
    t('"Email the link" (no mail transport) is not offered', await pg.evaluate(() => getComputedStyle(document.getElementById('emailLink')).display === 'none'));
    errors.push(...pg.errors.map(e => 'wizard: ' + e));
    await pg.context().close();
  }

  // ---- account page: only working sign-in options, no identity check ----
  for (const [lang, width] of [['en', 1280], ['fr', 390]]) {
    const pg = await h.page({ width, lang, mobile: width < 600 });
    await pg.goto(h.ORIGIN + '/app.html#account', { waitUntil: 'networkidle' });
    const r = await pg.evaluate(() => {
      const vis = id => { const el = document.getElementById(id); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'; };
      const hasIdText = [...document.querySelectorAll('h2, h3, button, label')].some(e => e.getClientRects().length && /identity|identité/i.test(e.textContent));
      return { google: vis('oauthGoogle'), apple: vis('oauthApple'), ms: vis('oauthMicrosoft'), idv: vis('idv') || vis('idvStart'), hasIdText, email: vis('authEmail'), pw: vis('authPassword') };
    });
    t(`account (${lang}, ${width}px): no Apple/Microsoft buttons, no identity check, email sign-in and Google remain`, !r.apple && !r.ms && !r.idv && !r.hasIdText && r.google && r.email && r.pw, JSON.stringify(r));
    await pg.context().close();
  }

  // ---- French coverage on key screens (visible text, placeholders, dynamic account text) ----
  {
    const leftovers = [];
    for (const path of ['index.html', 'pricing.html', 'product.html', 'app.html', 'app.html#create', 'app.html#account', 'verify.html', 'sign.html']) {
      const pg = await h.page({ width: 1280, lang: 'fr' });
      await pg.goto(h.ORIGIN + '/' + path, { waitUntil: 'networkidle' });
      await pg.waitForTimeout(300);
      const hits = await pg.evaluate(() => {
        const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) { const el = n.parentElement; if (!el || el.closest('script,style,.sheet,.english-original,[data-keep],option')) continue; const s = n.nodeValue.replace(/\s+/g, ' ').trim(); if (s.length >= 4 && /\b(the|and|your|you|this|with|is|are|not|for|to|of|Rates)\b/.test(s) && el.getClientRects().length) out.push(s.slice(0, 80)); }
        document.querySelectorAll('input[placeholder]').forEach(e => { if (e.getClientRects().length && /\b(Title|name|status|Created)\b/.test(e.placeholder)) out.push((e.closest('#buy') ? '[pending-approval #buy] ' : '[ph] ') + e.placeholder); });
        const tb = document.querySelector('.theme-btn'); if (tb && /^Theme/.test(tb.getAttribute('aria-label') || '')) out.push('[aria] ' + tb.getAttribute('aria-label'));
        return out;
      });
      leftovers.push(...hits.map(x => path + ': ' + x));
      await pg.context().close();
    }
    const pending = leftovers.filter(x => x.includes('[pending-approval #buy]'));
    const real = leftovers.filter(x => !x.includes('[pending-approval #buy]'));
    pending.forEach(x => console.log('KNOWN (inside #buy, needs coordinator approval, not counted) ' + x));
    t('French key screens show no leftover English interface text outside the #buy card', real.length === 0, real.join(' | '));
  }

  // ---- verify page uses the standard chrome ----
  {
    const pg = await h.page({ width: 1280 });
    await pg.goto(h.ORIGIN + '/verify.html', { waitUntil: 'networkidle' });
    const r = await pg.evaluate(() => ({ links: document.querySelectorAll('#menu a').length, foot: !!document.querySelector('footer.site-foot a[href="privacy.html"]') }));
    t('verify page has the standard menu and a footer', r.links === 7 && r.foot, JSON.stringify(r));
    await pg.context().close();
  }
  t('no uncaught page errors on the pages visited', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally { await h.stop(); }
const pass = results.filter(Boolean).length;
console.log(`${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
