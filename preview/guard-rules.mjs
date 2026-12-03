// SignedChange preview guard: shared rules for the preview build, its tests and the worker check.
// Production files (site/, worker/src/index.js) are never modified by these rules; they only
// describe what must NOT appear in a preview build.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

export const GUARD_ID = 'sc-preview-guard/1';
export const MARKER_FILE = 'preview-build.json';
export const PROD_API = 'https://signedchange-unlock.signedchange.workers.dev';
export const LEGACY_SITE = 'https://signedchange-app.surge.sh';
export const TEXT_EXT = /\.(html|js|mjs|css|json|webmanifest|xml|txt|svg)$/i;

// Generic patterns: catch the current integration and any re-introduced variant of it.
export const FORBIDDEN = [
  { id: 'paypal-host', re: /paypal(?:objects)?\.com/i, why: 'reference to a PayPal host (SDK, hosted checkout, CSP allowance)' },
  { id: 'paypal-sdk-query', re: /sdk\/js\?client-id=/i, why: 'PayPal JS SDK loader URL' },
  { id: 'paypal-buttons', re: /\.Buttons\s*\(/, why: 'PayPal Smart Buttons render call' },
  { id: 'subscription-create', re: /subscription\.create\s*\(/, why: 'client-side PayPal subscription creation' },
  { id: 'create-order-handler', re: /createOrder\s*:/, why: 'PayPal createOrder checkout handler' },
  { id: 'hosted-checkout', re: /cgi-bin\/webscr|_xclick/, why: 'legacy PayPal hosted checkout form' },
  { id: 'payment-api-route', re: /\/account\/paypal-(?:order|capture|sub)\b/, why: 'call to a payment API route' },
  { id: 'paypal-plan-id', re: /\bP-[0-9A-Z]{20,}\b/, why: 'PayPal subscription plan ID shape' },
  { id: 'prod-api-origin', re: /signedchange-unlock\.signedchange\.workers\.dev/, why: 'production API Worker origin' },
  { id: 'legacy-return-site', re: /signedchange-app\.surge\.sh/, why: 'legacy production checkout return site' },
];

// The live identifiers are read from the production source at run time so they are never
// copied into this repository a second time (and never printed: findings show the rule id only).
export function productionIdentifiers(siteDir) {
  const ids = [];
  try {
    const js = readFileSync(join(siteDir, 'app.js'), 'utf8');
    const c = /PP_CLIENT\s*=\s*'([^']{20,})'/.exec(js); if (c) ids.push({ id: 'prod-paypal-client-id', value: c[1] });
    const p = /PP_PLAN\s*=\s*'([^']{10,})'/.exec(js); if (p) ids.push({ id: 'prod-paypal-plan-id', value: p[1] });
  } catch { /* site not present: generic rules still apply */ }
  return ids;
}

export function walk(dir, out = []) {
  for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p, out); else out.push(p); }
  return out;
}

// Returns [{file, rule}] for every forbidden hit in a built public directory. Values are never returned.
export function scanPublic(publicDir, siteDir) {
  const ids = productionIdentifiers(siteDir);
  const hits = [];
  for (const f of walk(publicDir)) {
    const rel = relative(publicDir, f);
    if (!TEXT_EXT.test(rel)) continue;
    const t = readFileSync(f, 'utf8');
    for (const r of FORBIDDEN) if (r.re.test(t)) hits.push({ file: rel, rule: r.id });
    for (const r of ids) if (t.includes(r.value)) hits.push({ file: rel, rule: r.id });
  }
  return hits;
}

// Phase G: sha256 over every file under dir (sorted relative path + bytes), excluding the build marker itself.
// The marker stores this so a checker can prove the assets it sees are the assets that were built.
export function contentHash(dir) {
  const h = createHash('sha256');
  for (const p of walk(dir).map(f => relative(dir, f).split('\\').join('/')).filter(r => r !== MARKER_FILE).sort()) { h.update(p + '\0'); h.update(readFileSync(join(dir, p))); h.update('\0'); }
  return h.digest('hex');
}
