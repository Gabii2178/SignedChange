// Local browser harness: the proposed-routing Worker (temporary patched copy) under Miniflare
// on 127.0.0.1, with fake billing rows and fake staff. Writes /tmp/sc-ops-browser.json with
// the URL and locally signed Access-style JWTs, then serves until killed.
// Run from worker/: node src/ops/tests/ops-browser-server.mjs   (local only; nothing deployed)
import { execFileSync } from 'node:child_process';
import esbuild from 'esbuild';
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Miniflare } from 'miniflare';

const workerDir = new URL('../../../', import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), 'sc-ops-browser-'));
cpSync(join(workerDir, 'src'), join(tmp, 'worker/src'), { recursive: true });
execFileSync('git', ['apply', join(workerDir, '../docs/V2_PHASE_F_PROPOSED_INDEX_ROUTING.diff')], { cwd: tmp });
const out = join(tmp, 'worker.mjs');
await esbuild.build({ entryPoints: [join(tmp, 'worker/src/index.js')], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent', nodePaths: [join(workerDir, 'node_modules')], external: ['node:*', 'cloudflare:*'] });

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1' };
const b64u = b => Buffer.from(b).toString('base64url');
async function jwt(email) {
  const sec = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1' })); const p = b64u(JSON.stringify({ aud: ['aud-local'], iss: 'https://team.cloudflareaccess.com', email, iat: sec, exp: sec + 3600 }));
  return h + '.' + p + '.' + b64u(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p))));
}
const port = Number(process.env.PORT || 8791);
const mf = new Miniflare({
  modules: true, script: readFileSync(out, 'utf8'), compatibilityDate: '2024-09-23', port, host: '127.0.0.1',
  bindings: { SITE_ORIGIN: `http://127.0.0.1:${port}`, TOKEN_SECRET: 'local-test-only', PAYPAL_API: 'http://127.0.0.1:9/', PAYPAL_VERIFY_URL: 'http://127.0.0.1:9/', PRICE: '49.00', SUB_PRICE: '9.00', CURRENCY: 'USD',
    ENVIRONMENT: 'preview', OPS_CONSOLE: 'preview-enabled', OPS_ALLOWED_HOSTS: '127.0.0.1', OPS_ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', OPS_ACCESS_AUD: 'aud-local' },
  kvNamespaces: ['PAYMENTS'], durableObjects: { GIFT_LOCK: 'GiftLock' }, d1Databases: { OPS_DB: 'ops', OPS_BILLING_DB: 'billing' }, d1Persist: mkdtempSync(join(tmpdir(), 'sc-ops-browser-d1-')),
  outboundService: req => req.url === 'https://team.cloudflareaccess.com/cdn-cgi/access/certs' ? new Response(JSON.stringify({ keys: [jwk] })) : new Response('blocked', { status: 599 }),
});
const url = await mf.ready;
const opsDb = await mf.getD1Database('OPS_DB');
const billing = await mf.getD1Database('OPS_BILLING_DB');
const helper = await esbuild.build({ stdin: { contents: "export { applyOpsSchema } from './src/ops/schema.js'; export { applyMigration } from './src/billing/d1-repo.js';", resolveDir: workerDir, loader: 'js' }, bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
const { applyOpsSchema, applyMigration } = await import('data:text/javascript;base64,' + Buffer.from(helper.outputFiles[0].text).toString('base64'));
await applyOpsSchema(opsDb);
await applyMigration(billing, readdirSync(join(workerDir, 'migrations')).filter(n => n.endsWith('.sql')).sort().map(n => readFileSync(join(workerDir, 'migrations', n), 'utf8')).join('\n'));
await billing.prepare(`INSERT INTO payments (provider, provider_payment_id, account_id, amount_cents, refunded_cents, currency, status, subscription_id, created_at, updated_at) VALUES
  ('fake','pay-1','acct-1',900,0,'USD','succeeded',NULL,'2026-11-01T10:00:00.000Z','2026-11-01T10:00:00.000Z'),
  ('fake','pay-2','<img src=x onerror="window.__xss=1">',4900,0,'USD','succeeded',NULL,'2026-11-02T10:00:00.000Z','2026-11-02T10:00:00.000Z')`).run();
const iso = new Date().toISOString();
for (const [id, email, role] of [['st-viewer', 'viewer@staff.test', 'support_viewer'], ['st-agent', 'agent@staff.test', 'support_agent'], ['st-ops', 'ops@staff.test', 'ops_admin'], ['st-super', 'super@staff.test', 'super_admin']]) {
  await opsDb.prepare('INSERT INTO ops_staff (id, email, role, active, sessions_valid_after, created_at, updated_at) VALUES (?, ?, ?, 1, 0, ?, ?)').bind(id, email, role, iso, iso).run();
}
writeFileSync('/tmp/sc-ops-browser.json', JSON.stringify({ url: url.href, tokens: { support_viewer: await jwt('viewer@staff.test'), support_agent: await jwt('agent@staff.test'), ops_admin: await jwt('ops@staff.test'), super_admin: await jwt('super@staff.test') } }));
console.log('ready ' + url.href);
