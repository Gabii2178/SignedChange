import { Miniflare } from 'miniflare';
import esbuild from 'esbuild';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const bundled = await esbuild.build({
  stdin: {
    contents: `
      export { OFFERS, chargeCents, getOffer, invitedSignerNeedsPro, toCents } from './src/billing/offers.js';
      export { createStore } from './src/billing/store.js';
      export { createSession } from './src/billing/ingress.js';
      export { FREE_DOCS, FREE_PER_IP_MONTH } from './src/docs.js';
      export * from './src/billing/d1-repo.js';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
    sourcefile: 'phase5-entry.js',
    loader: 'js',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});
const bundleDir = mkdtempSync(join(tmpdir(), 'sc-p5-'));
const bundleFile = join(bundleDir, 'api.mjs');
writeFileSync(bundleFile, bundled.outputFiles[0].text);
const api = await import(pathToFileURL(bundleFile).href);
const { OFFERS, chargeCents, invitedSignerNeedsPro, toCents, createSession, createStore, FREE_DOCS, FREE_PER_IP_MONTH, applyChargeback, applyDispute, applyMigration, applyRefund, cancelSubscription, createPayment, getEntitlement, getPayment, recordFailedRenewal, recordVerifiedPeriod, resolveDurable } = api;

const NOW = 1_700_000_000_000;
const MONTH_END = 1_702_592_000_000;
const YEAR_END = 1_731_536_000_000;
const at = '2026-11-14T02:40:00.000Z';
const sql = readdirSync(new URL('../migrations/', import.meta.url)).filter(name => name.endsWith('.sql')).sort().map(name => readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8')).join('\n');
const persist = mkdtempSync(join(tmpdir(), 'sc-p5-d1-'));
const mf = new Miniflare({ modules: true, script: 'export default { async fetch() { return new Response("ok") } }', d1Databases: { BILLING: 'phase5' }, d1Persist: persist });
const db = await mf.getD1Database('BILLING');
await applyMigration(db, sql);
const results = [];
const t = (name, ok) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name); };
const env = { PAYMENTS: { async get() { return null; } } };

const codes = Object.keys(OFFERS).sort();
t('1 new catalog contains monthly and yearly only', codes.join() === 'pro-monthly,pro-yearly' && OFFERS['pro-monthly'].amount === '5.00' && OFFERS['pro-yearly'].amount === '49.00');
let rejected = false;
try { await createSession(createStore(), { accountId: 'new', offerCode: 'pro-lifetime', now: NOW }); } catch (error) { rejected = error.code === 'bad-offer'; }
let recorded = false;
try { await recordVerifiedPeriod(db, { accountId: 'new', offerCode: 'pro-lifetime', subscriptionId: 'nope', paymentId: 'nope', amount: '49.00', periodEnd: YEAR_END, eventId: 'nope', at }); } catch (error) { recorded = error.message === 'bad-offer'; }
t('2 new lifetime purchases are rejected', rejected && recorded);

await createPayment(db, { providerPaymentId: 'old-pay', accountId: 'legacy', amount: '49.00', currency: 'USD', status: 'succeeded', at });
const { grantEntitlement } = api;
await grantEntitlement(db, { accountId: 'legacy', source: 'payment', sourceId: 'old-pay', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-old', at });
const legacyPlan = await resolveDurable(db, env, { id: 'legacy', pro: null }, NOW);
t('3 existing lifetime entitlement remains valid', legacyPlan.plan === 'lifetime' && legacyPlan.pro === true);
const legacyRow = await getEntitlement(db, 'legacy', 'payment', 'old-pay');
const legacySub = await db.prepare('SELECT provider_subscription_id FROM subscriptions WHERE account_id = ?').bind('legacy').first();
t('4 existing lifetime customer is not converted to a subscription', legacyRow.offer_code === 'pro-lifetime' && legacyRow.active_until == null && !legacySub);

await createPayment(db, { providerPaymentId: 'pay-m', accountId: 'month', amount: '5.00', currency: 'USD', status: 'succeeded', subscriptionId: 'sub-m', at });
t('5 monthly has no access before the verified period', (await resolveDurable(db, env, { id: 'month', pro: null }, NOW)).pro === false);
await recordVerifiedPeriod(db, { accountId: 'month', offerCode: 'pro-monthly', subscriptionId: 'sub-m', paymentId: 'pay-m', sessionId: 'sess-m', amount: '5.00', periodEnd: MONTH_END, eventId: 'evt-m', at });
t('5 monthly grants access after the verified payment', (await resolveDurable(db, env, { id: 'month', pro: null }, NOW)).plan === 'monthly');
t('7 monthly period end is the supplied timestamp', (await getEntitlement(db, 'month', 'subscription', 'sub-m')).active_until === MONTH_END);

await createPayment(db, { providerPaymentId: 'pay-y', accountId: 'year', amount: '49.00', currency: 'USD', status: 'succeeded', subscriptionId: 'sub-y', at });
t('6 yearly has no access before the verified period', (await resolveDurable(db, env, { id: 'year', pro: null }, NOW)).pro === false);
await recordVerifiedPeriod(db, { accountId: 'year', offerCode: 'pro-yearly', subscriptionId: 'sub-y', paymentId: 'pay-y', sessionId: 'sess-y', amount: '49.00', periodEnd: YEAR_END, eventId: 'evt-y', at });
t('6 yearly grants access after the verified payment', (await resolveDurable(db, env, { id: 'year', pro: null }, NOW)).plan === 'yearly');
t('8 yearly period end is the supplied timestamp', (await getEntitlement(db, 'year', 'subscription', 'sub-y')).active_until === YEAR_END);

const failed = await recordFailedRenewal(db, { accountId: 'month', subscriptionId: 'sub-m', offerCode: 'pro-monthly', eventId: 'evt-fail', at });
t('9 a failed renewal does not extend access', failed.before === MONTH_END && failed.after === MONTH_END && (await getEntitlement(db, 'month', 'subscription', 'sub-m')).active_until === MONTH_END);

await cancelSubscription(db, { accountId: 'month', subscriptionId: 'sub-m', eventId: 'evt-cancel', at });
t('10 cancellation keeps access until the paid-through date', (await resolveDurable(db, env, { id: 'month', pro: null }, MONTH_END - 1)).plan === 'monthly' && (await db.prepare('SELECT cancel_at_period_end FROM subscriptions WHERE provider_subscription_id = ?').bind('sub-m').first()).cancel_at_period_end === 1);
t('11 expiration removes subscription access and keeps the row', (await resolveDurable(db, env, { id: 'month', pro: null }, MONTH_END)).pro === false && (await getEntitlement(db, 'month', 'subscription', 'sub-m')).active_until === MONTH_END);

const beforeDup = (await getEntitlement(db, 'year', 'subscription', 'sub-y')).active_until;
await recordVerifiedPeriod(db, { accountId: 'year', offerCode: 'pro-yearly', subscriptionId: 'sub-y', paymentId: 'pay-y', amount: '49.00', periodEnd: YEAR_END, eventId: 'evt-y', at });
const periods = await db.prepare('SELECT COUNT(*) AS n FROM subscription_periods WHERE event_id = ?').bind('evt-y').first();
t('12 a duplicate renewal does not extend twice', (await getEntitlement(db, 'year', 'subscription', 'sub-y')).active_until === beforeDup && periods.n === 1);

await recordVerifiedPeriod(db, { accountId: 'year', offerCode: 'pro-yearly', subscriptionId: 'sub-y', paymentId: 'pay-y2', amount: '49.00', periodEnd: YEAR_END - 86400000, eventId: 'evt-old', at });
t('13 an older period end does not restore or shorten the newer period', (await getEntitlement(db, 'year', 'subscription', 'sub-y')).active_until === YEAR_END && (await resolveDurable(db, env, { id: 'year', pro: null }, YEAR_END)).pro === false);

await applyRefund(db, { accountId: 'year', providerPaymentId: 'pay-y', providerRefundId: 'rf-year', amount: '49.00', currency: 'USD', eventId: 'evt-rf-year', at });
t('14 a full refund revokes the yearly entitlement', (await getEntitlement(db, 'year', 'subscription', 'sub-y')).reason === 'initial-payment-refunded');

await createPayment(db, { providerPaymentId: 'pay-part', accountId: 'part', amount: '5.00', currency: 'USD', status: 'succeeded', subscriptionId: 'sub-part', at });
await recordVerifiedPeriod(db, { accountId: 'part', offerCode: 'pro-monthly', subscriptionId: 'sub-part', paymentId: 'pay-part', amount: '5.00', periodEnd: MONTH_END, eventId: 'evt-part', at });
await applyRefund(db, { accountId: 'part', providerPaymentId: 'pay-part', providerRefundId: 'rf-part', amount: '1.00', currency: 'USD', eventId: 'evt-rf-part', at });
t('15 a partial refund does not revoke', !(await getEntitlement(db, 'part', 'subscription', 'sub-part')).revoked_at && (await getPayment(db, 'pay-part')).refunded_cents === 100);

await createPayment(db, { providerPaymentId: 'pay-disp', accountId: 'disp', amount: '5.00', currency: 'USD', status: 'succeeded', at });
await createPayment(db, { providerPaymentId: 'pay-cb', accountId: 'disp', amount: '5.00', currency: 'USD', status: 'succeeded', at });
await api.grantEntitlement(db, { accountId: 'disp', source: 'payment', sourceId: 'pay-disp', offerCode: 'pro-monthly', activeUntil: MONTH_END, eventId: 'evt-disp-g', at });
await api.grantEntitlement(db, { accountId: 'disp', source: 'payment', sourceId: 'pay-cb', offerCode: 'pro-monthly', activeUntil: MONTH_END, eventId: 'evt-cb-g', at });
await applyDispute(db, { accountId: 'disp', providerPaymentId: 'pay-disp', providerDisputeId: 'case-d', providerCaseEventId: 'd-loss', eventType: 'lost', eventId: 'evt-d-loss', at });
await applyChargeback(db, { accountId: 'disp', providerPaymentId: 'pay-cb', providerChargebackId: 'cb-p5', eventId: 'evt-cb-p5', at });
t('16 dispute loss and chargeback stay distinct from refunds', (await getPayment(db, 'pay-disp')).status === 'dispute-lost' && (await getPayment(db, 'pay-disp')).refunded_cents === 0 && (await getPayment(db, 'pay-cb')).status === 'charged-back' && (await getPayment(db, 'pay-cb')).refunded_cents === 0);

await applyRefund(db, { accountId: 'legacy', providerPaymentId: 'old-pay', providerRefundId: 'rf-legacy', amount: '49.00', currency: 'USD', eventId: 'evt-rf-legacy', at });
const legacyAfter = await getEntitlement(db, 'legacy', 'payment', 'old-pay');
const legacyHistory = await db.prepare("SELECT COUNT(*) AS n FROM entitlement_history WHERE account_id = 'legacy'").first();
t('17 a full refund of a historical lifetime purchase revokes it and keeps the history', legacyAfter.reason === 'payment-refunded' && legacyAfter.offer_code === 'pro-lifetime' && legacyHistory.n >= 1);

t('18 invited signers do not need Pro', invitedSignerNeedsPro() === false);
t('19 free limits stay 3 documents and 10 per network', FREE_DOCS === 3 && FREE_PER_IP_MONTH === 10);
t('20 historical entitlement rows remain readable after expiry', (await getEntitlement(db, 'month', 'subscription', 'sub-m')).active_until === MONTH_END);

let wrongAmount = false;
try { await recordVerifiedPeriod(db, { accountId: 'month', offerCode: 'pro-monthly', subscriptionId: 'sub-ref', paymentId: 'pay-ref', amount: '9.00', periodEnd: MONTH_END, eventId: 'evt-ref', at }); } catch (error) { wrongAmount = error.message === 'amount-not-catalog'; }
t('21 reference prices are not transaction amounts', wrongAmount && chargeCents('pro-monthly') === 500 && chargeCents('pro-yearly') === 4900 && toCents(OFFERS['pro-monthly'].reference.amount) !== chargeCents('pro-monthly') && toCents(OFFERS['pro-yearly'].reference.amount) !== chargeCents('pro-yearly'));

const owned = await recordVerifiedPeriod(db, { accountId: 'intruder', offerCode: 'pro-monthly', subscriptionId: 'sub-m', paymentId: 'pay-intrude', amount: '5.00', periodEnd: MONTH_END + 1, eventId: 'evt-intrude', at });
t('22 an unverified account cannot take over a subscription', owned.code === 'account-conflict' && !(await getEntitlement(db, 'intruder', 'subscription', 'sub-m')));

await mf.dispose();
console.log(results.filter(Boolean).length + '/' + results.length);
if (results.some(ok => !ok)) process.exit(1);
