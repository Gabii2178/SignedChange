// Safety check that runs BEFORE every real deploy. It compares the live Worker with wrangler.deploy.json and stops
// the deploy if anything important would change by accident (wrong storage, lost secrets, different compatibility date).
// It only reads. It never prints secret values (Cloudflare does not return them anyway).
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../wrangler.deploy.json', import.meta.url), 'utf8'));
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: acct } = process.env;
if (!token || !acct) { console.error('Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID.'); process.exit(1); }

const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acct}/workers/scripts/${cfg.name}/settings`, { headers: { Authorization: 'Bearer ' + token } });
const j = await r.json().catch(() => ({}));
if (!r.ok || !j.success) { console.error('Could not read the live Worker settings:', r.status, JSON.stringify(j.errors || j).slice(0, 300)); process.exit(1); }
const live = j.result || {};
const bindings = live.bindings || [];
const problems = [], notes = [];
const find = (name, type) => bindings.find(b => b.name === name && (!type || b.type === type));

// 1) storage must be the same namespace
const kv = find('PAYMENTS', 'kv_namespace'), want = cfg.kv_namespaces[0];
if (!kv) problems.push('Live Worker has no PAYMENTS KV binding.');
else if (kv.namespace_id !== want.id) problems.push(`PAYMENTS points to a DIFFERENT KV namespace live (${kv.namespace_id}) than wrangler.deploy.json (${want.id}). Fix wrangler.deploy.json first.`);
else notes.push('PAYMENTS storage matches.');

// 2) durable object must exist
const dobj = find('GIFT_LOCK', 'durable_object_namespace');
if (!dobj || dobj.class_name !== 'GiftLock') problems.push('Live Worker has no GIFT_LOCK -> GiftLock Durable Object binding.');
else notes.push('GIFT_LOCK matches.');

// 3) compatibility date and flags
if (live.compatibility_date !== cfg.compatibility_date) problems.push(`Compatibility date differs: live ${live.compatibility_date}, repo ${cfg.compatibility_date}. Set the repo to the live value.`);
else notes.push('Compatibility date matches.');
if ((live.compatibility_flags || []).length) problems.push('Live Worker uses compatibility flags (' + live.compatibility_flags.join(', ') + ') that wrangler.deploy.json does not list.');

// 4) secrets and variables that must survive (kept by --keep-vars)
for (const s of ['PAYPAL_CLIENT_SECRET', 'TOKEN_SECRET']) if (!find(s, 'secret_text')) problems.push('Secret missing on the live Worker: ' + s);
const need = ['CURRENCY', 'PAYPAL_API', 'PAYPAL_CLIENT_ID', 'PAYPAL_VERIFY_URL', 'PAYPAL_WEBHOOK_ID', 'RECEIVER_EMAIL', 'SITE_ORIGIN', 'SUB_PLAN_ID', 'SUB_PLAN_ID_YEARLY', 'SUB_PRICE', 'YEAR_PRICE'];
for (const v of need) if (!find(v, 'plain_text')) problems.push('Variable missing on the live Worker: ' + v);
const val = n => (find(n, 'plain_text') || {}).text;
if (val('SUB_PRICE') !== '5.00') problems.push(`SUB_PRICE is ${val('SUB_PRICE')} live, expected 5.00.`);
if (val('YEAR_PRICE') !== '49.00') problems.push(`YEAR_PRICE is ${val('YEAR_PRICE')} live, expected 49.00.`);
if (find('PRICE')) notes.push('Live PRICE variable still exists: harmless (Lifetime is off unless LIFETIME_ENABLED=1).');

console.log('Live bindings (names only): ' + bindings.map(b => b.name + ':' + b.type).join(', '));
notes.forEach(n => console.log('OK   ' + n));
problems.forEach(p => console.error('STOP ' + p));
if (problems.length) { console.error('\nNothing was deployed. Fix the items above and run again.'); process.exit(1); }
console.log('\nPreflight passed.');
