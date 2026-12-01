// Real headless screenshots of key screens. Usage: node site/test/phase-d-shots.mjs <outdir> <label>
import { mkdirSync } from 'node:fs';
import { start } from './phase-d-harness.mjs';
const [out = '/tmp/phase-d-shots', label = 'shot'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const screens = [['home', 'index.html'], ['pricing', 'pricing.html'], ['product', 'product.html'], ['app', 'app.html'], ['create', 'app.html#create'], ['account', 'app.html#account'], ['verify', 'verify.html'], ['sign', 'sign.html']];
const vps = { desktop: [1440, 900, false], tablet: [820, 1180, false], mobile: [390, 844, true] };
const runs = [];
for (const v of Object.keys(vps)) runs.push([v, 'en', 'light']);
runs.push(['desktop', 'fr', 'light'], ['mobile', 'fr', 'light'], ['desktop', 'en', 'dark']);
const h = await start(8792);
let n = 0;
try {
  for (const [v, lang, theme] of runs) {
    const [width, height, mobile] = vps[v];
    for (const [name, path] of screens) {
      if (theme === 'dark' && !['app', 'create', 'account', 'home'].includes(name)) continue;
      const pg = await h.page({ width, height, lang, theme, mobile });
      await pg.goto(h.ORIGIN + '/' + path, { waitUntil: 'networkidle' }).catch(() => {});
      await pg.waitForTimeout(400);
      const file = `${out}/${label}-${name}-${v}-${lang}${theme === 'dark' ? '-dark' : ''}.png`;
      await pg.screenshot({ path: file, fullPage: name !== 'create' && name !== 'account' ? false : true });
      if (name === 'app' && v === 'desktop') await pg.locator('header.site-nav').screenshot({ path: `${out}/${label}-header-app-desktop-${lang}${theme === 'dark' ? '-dark' : ''}.png` });
      n++;
      await pg.context().close();
    }
  }
} finally { await h.stop(); }
console.log('screenshots', n, '->', out);
