// Safety check that runs BEFORE every real deploy. It reads the version that is LIVE right now (not "the latest upload",
// which can be a stale broken one) and compares it with wrangler.deploy.json. It stops the deploy if anything important
// would change by accident: wrong storage, lost secrets, different compatibility date, a half-finished rollout.
// It only reads. It never prints secret values (Cloudflare does not return them anyway).
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../wrangler.deploy.json', import.meta.url), 'utf8'));
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: acct } = process.env;
const API = process.env.CF_API_BASE || 'https://api.cloudflare.com'; // overridable only so the check itself can be tested
if (!token || !acct) { console.error('Missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ACCOUNT_ID.'); process.exit(1); }

const base = `${API}/client/v4/accounts/${acct}/workers/scripts/${cfg.name}`;
async function get(path) {
  const r = await fetch(base + path, { headers: { Authorization: 'Bearer ' + token } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) { console.error(`STOP Could not read ${path} from Cloudflare:`, r.status, JSON.stringify(j.errors || j).slice(0, 300)); process.exit(1); }
  return j.result || {};
}

const dep = await get('/deployments');
const active = (dep.deployments || [])[0];
const versions = (active && active.versions) || [];
if (versions.length !== 1 || Number(versions[0].percentage) !== 100) {
  console.error('STOP The Worker has no single live version at 100% (gradual rollout or no deployment). Finish that first.'); process.exit(1);
}
const vid = versions[0].version_id;
const ver = await get('/versions/' + vid);
const res = ver.resources || {};
const bindings = res.bindings || [];
const rt = res.script_runtime || {};
console.log('LIVE VERSION (note this id: it is your rollback target): ' + vid);

const problems = [], notes = [];
const find = (name, type) => bindings.find(b => b.name === name && (!type || b.type === type));

const kv = find('PAYMENTS', 'kv_namespace'), want = cfg.kv_namespaces[0];
if (!kv) problems.push('Live version has no PAYMENTS KV binding.');
else if (kv.namespace_id !== want.id) problems.push(`PAYMENTS points to a DIFFERENT KV namespace live (${kv.namespace_id}) than wrangler.deploy.json (${want.id}).`);
else notes.push('PAYMENTS storage matches.');

const dobj = find('GIFT_LOCK', 'durable_object_namespace');
if (!dobj || dobj.class_name !== 'GiftLock') problems.push('Live version has no GIFT_LOCK -> GiftLock Durable Object binding.');
else notes.push('GIFT_LOCK matches.');

if (rt.compatibility_date !== cfg.compatibility_date) problems.push(`Compatibility date differs: live ${rt.compatibility_date}, repo ${cfg.compatibility_date}.`);
else notes.push('Compatibility date matches.');
if ((rt.compatibility_flags || []).length) problems.push('Live version uses compatibility flags (' + rt.compatibility_flags.join(', ') + ') that wrangler.deploy.json does not list.');

for (const s of ['PAYPAL_CLIENT_SECRET', 'TOKEN_SECRET']) if (!find(s, 'secret_text')) problems.push('Secret missing on the live version: ' + s);
const need = ['CURRENCY', 'PAYPAL_API', 'PAYPAL_CLIENT_ID', 'PAYPAL_VERIFY_URL', 'PAYPAL_WEBHOOK_ID', 'RECEIVER_EMAIL', 'SITE_ORIGIN', 'SUB_PLAN_ID', 'SUB_PLAN_ID_YEARLY', 'SUB_PRICE', 'YEAR_PRICE'];
for (const v of need) if (!find(v, 'plain_text')) problems.push('Variable missing on the live version: ' + v);
const val = n => (find(n, 'plain_text') || {}).text;
if (val('SUB_PRICE') !== '5.00') problems.push(`SUB_PRICE is ${val('SUB_PRICE')} live, expected 5.00.`);
if (val('YEAR_PRICE') !== '49.00') problems.push(`YEAR_PRICE is ${val('YEAR_PRICE')} live, expected 49.00.`);

console.log('Live bindings (names only): ' + bindings.map(b => b.name + ':' + b.type).join(', '));
notes.forEach(n => console.log('OK   ' + n));
problems.forEach(p => console.error('STOP ' + p));
if (problems.length) { console.error('\nNothing was deployed. Fix the items above and run again.'); process.exit(1); }
console.log('\nPreflight passed.');
