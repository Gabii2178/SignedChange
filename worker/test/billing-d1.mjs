import { Miniflare } from 'miniflare';
import esbuild from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const bundled = await esbuild.build({
  entryPoints: [new URL('../src/billing/d1-repo.js', import.meta.url).pathname],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});
const bundleDir = mkdtempSync(join(tmpdir(), 'sc-d1-bundle-'));
const bundleFile = join(bundleDir, 'd1-repo.mjs');
writeFileSync(bundleFile, bundled.outputFiles[0].text);
const { applyMigration, applyChargeback, applyDispute, applyRefund, createPayment, getEntitlement, getPayment, getRefund, grantEntitlement, listAudit, listDisputeCases, listNotices, listOutbox, processReceiptEvent, reverseRefund } = await import(pathToFileURL(bundleFile).href);

const sqlFiles = ['0001_billing.sql', '0002_subscriptions.sql'].map(name => readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'));
const sql = sqlFiles.join('\n');
const persist = mkdtempSync(join(tmpdir(), 'sc-d1-'));
const results = [];
const t = (name, ok) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name); };
const at = '2026-11-14T02:00:00.000Z';

function mfOptions() {
  return {
    modules: true,
    script: 'export default { async fetch() { return new Response("ok") } }',
    d1Databases: { BILLING: 'signedchange-billing-test' },
    d1Persist: persist,
  };
}

async function open() {
  const mf = new Miniflare(mfOptions());
  const db = await mf.getD1Database('BILLING');
  await applyMigration(db, sql);
  return { mf, db };
}

let opened = await open();
let db = opened.db;

let constraintFailed = false;
try { await createPayment(db, { providerPaymentId: 'bad', accountId: 'a', amount: '-1.00', currency: 'USD', status: 'succeeded', at }); }
catch { constraintFailed = true; }
t('1 schema constraints reject a negative amount', constraintFailed);
const tables = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'payments'").first();
t('1 schema creates the payments table', !!tables);

await createPayment(db, { providerPaymentId: 'pay-1', accountId: 'acct', amount: '49.00', currency: 'USD', status: 'succeeded', sessionId: 'sess', at });
const stored = await getPayment(db, 'pay-1');
t('2 durable payment creation and retrieval', stored && stored.amount_cents === 4900 && stored.refunded_cents === 0 && stored.account_id === 'acct');

await grantEntitlement(db, { accountId: 'acct', source: 'payment', sourceId: 'pay-1', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-grant', at });
await grantEntitlement(db, { accountId: 'acct', source: 'payment', sourceId: 'pay-1', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-grant', at });
const grants = (await listAudit(db, 'acct')).filter(row => row.action === 'grant' && row.event_id === 'evt-grant');
t('3 duplicate webhook event does not grant twice', grants.length === 1);
t('12 entitlement grant is idempotent', (await getEntitlement(db, 'acct', 'payment', 'pay-1')).offer_code === 'pro-lifetime' && grants.length === 1);

await applyRefund(db, { accountId: 'acct', providerPaymentId: 'pay-1', providerRefundId: 'rf-1', amount: '10.00', currency: 'USD', eventId: 'evt-rf-1', at });
await applyRefund(db, { accountId: 'acct', providerPaymentId: 'pay-1', providerRefundId: 'rf-1', amount: '10.00', currency: 'USD', eventId: 'evt-rf-1b', at });
t('4 duplicate refund does not increase the total twice', (await getPayment(db, 'pay-1')).refunded_cents === 1000);

await Promise.all([
  applyRefund(db, { accountId: 'acct', providerPaymentId: 'pay-1', providerRefundId: 'rf-a', amount: '5.00', currency: 'USD', eventId: 'evt-a', at }),
  applyRefund(db, { accountId: 'acct', providerPaymentId: 'pay-1', providerRefundId: 'rf-b', amount: '4.00', currency: 'USD', eventId: 'evt-b', at }),
]);
t('5 concurrent partial refunds both count and stay within the payment', (await getPayment(db, 'pay-1')).refunded_cents === 1900);

const beforeExcess = (await getPayment(db, 'pay-1')).refunded_cents;
await applyRefund(db, { accountId: 'acct', providerPaymentId: 'pay-1', providerRefundId: 'rf-over', amount: '40.00', currency: 'USD', eventId: 'evt-over', at });
t('6 a refund past the payment amount is kept and not counted', (await getPayment(db, 'pay-1')).refunded_cents === beforeExcess && (await getRefund(db, 'rf-over')).linkage_error === 'refund-exceeds-payment');

await applyRefund(db, { accountId: 'acct', providerPaymentId: 'pay-1', providerRefundId: 'rf-xaf', amount: '1.00', currency: 'XAF', eventId: 'evt-xaf', at });
t('7 a currency mismatch is kept and not counted', (await getPayment(db, 'pay-1')).refunded_cents === beforeExcess && (await getRefund(db, 'rf-xaf')).linkage_error === 'currency-mismatch');

await createPayment(db, { providerPaymentId: 'pay-cb', accountId: 'cb', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(db, { accountId: 'cb', source: 'payment', sourceId: 'pay-cb', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-cb-grant', at });
await applyChargeback(db, { accountId: 'cb', providerPaymentId: 'pay-cb', providerChargebackId: 'cb-1', eventId: 'evt-cb', at });
t('8 a chargeback is not a refund', (await getPayment(db, 'pay-cb')).status === 'charged-back' && (await getPayment(db, 'pay-cb')).refunded_cents === 0 && (await getEntitlement(db, 'cb', 'payment', 'pay-cb')).reason === 'charged-back');

await createPayment(db, { providerPaymentId: 'pay-d', accountId: 'disp', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(db, { accountId: 'disp', source: 'payment', sourceId: 'pay-d', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-d-grant', at });
await applyDispute(db, { accountId: 'disp', providerPaymentId: 'pay-d', providerDisputeId: 'case-1', providerCaseEventId: 'c1-open', eventType: 'open', policy: 'hold', eventId: 'evt-c1', at });
await applyDispute(db, { accountId: 'disp', providerPaymentId: 'pay-d', providerDisputeId: 'case-2', providerCaseEventId: 'c2-open', eventType: 'open', policy: 'hold', eventId: 'evt-c2', at });
await applyDispute(db, { accountId: 'disp', providerPaymentId: 'pay-d', providerDisputeId: 'case-1', providerCaseEventId: 'c1-win', eventType: 'won', eventId: 'evt-c1w', at });
const cases = await listDisputeCases(db, 'pay-d');
t('9 two dispute cases stay independent when one is won', cases.find(row => row.provider_dispute_id === 'case-2').status === 'open' && (await getPayment(db, 'pay-d')).status === 'disputed');
await applyDispute(db, { accountId: 'disp', providerPaymentId: 'pay-d', providerDisputeId: 'case-1', providerCaseEventId: 'c1-reopen', eventType: 'open', eventId: 'evt-re', at });
await applyDispute(db, { accountId: 'disp', providerPaymentId: 'pay-d', providerDisputeId: 'case-1', providerCaseEventId: 'c1-reopen', eventType: 'open', eventId: 'evt-re-dup', at });
const events = await db.prepare('SELECT COUNT(*) AS n FROM dispute_events WHERE provider_dispute_id = ?').bind('case-1').first();
t('10 reopening adds one new event and a duplicate delivery does not', (await listDisputeCases(db, 'pay-d')).find(row => row.provider_dispute_id === 'case-1').status === 'open' && events.n === 3);

await createPayment(db, { providerPaymentId: 'pay-rev', accountId: 'rev', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(db, { accountId: 'rev', source: 'payment', sourceId: 'pay-rev', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-rev-g', at });
await applyRefund(db, { accountId: 'rev', providerPaymentId: 'pay-rev', providerRefundId: 'rf-rev', amount: '10.00', currency: 'USD', eventId: 'evt-rev-rf', at });
await reverseRefund(db, { providerReversalId: 'rv-1', providerRefundId: 'rf-rev', at });
t('11 a reversal references the refund and does not revoke or restore access', (await getPayment(db, 'pay-rev')).refunded_cents === 0 && !(await getEntitlement(db, 'rev', 'payment', 'pay-rev')).revoked_at && (await db.prepare('SELECT provider_refund_id FROM refund_reversals WHERE provider_reversal_id = ?').bind('rv-1').first()).provider_refund_id === 'rf-rev');

await createPayment(db, { providerPaymentId: 'pay-full', accountId: 'full', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(db, { accountId: 'full', source: 'payment', sourceId: 'pay-full', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-full-g', at });
await applyRefund(db, { accountId: 'full', providerPaymentId: 'pay-full', providerRefundId: 'rf-full', amount: '49.00', currency: 'USD', eventId: 'evt-full', at });
t('13 a full refund revokes the entitlement', (await getPayment(db, 'pay-full')).status === 'refunded' && (await getEntitlement(db, 'full', 'payment', 'pay-full')).reason === 'payment-refunded');

await createPayment(db, { providerPaymentId: 'pay-win', accountId: 'win', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(db, { accountId: 'win', source: 'payment', sourceId: 'pay-win', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-win-g', at });
await applyDispute(db, { accountId: 'win', providerPaymentId: 'pay-win', providerDisputeId: 'case-w', providerCaseEventId: 'w-open', eventType: 'open', policy: 'revoke', eventId: 'evt-w-open', at });
await applyRefund(db, { accountId: 'win', providerPaymentId: 'pay-win', providerRefundId: 'rf-win', amount: '5.00', currency: 'USD', eventId: 'evt-w-rf', at });
await applyDispute(db, { accountId: 'win', providerPaymentId: 'pay-win', providerDisputeId: 'case-w', providerCaseEventId: 'w-win', eventType: 'won', eventId: 'evt-w-win', at });
const wonEnt = await getEntitlement(db, 'win', 'payment', 'pay-win');
t('14 a dispute win does not restore access after an accepted refund', wonEnt.revoked_at && !wonEnt.reinstated_at && (await getPayment(db, 'pay-win')).refunded_cents === 500);

await createPayment(db, { providerPaymentId: 'pay-crash', accountId: 'crash', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(db, { accountId: 'crash', source: 'payment', sourceId: 'pay-crash', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-crash-g', at });
await applyRefund(db, { accountId: 'crash', providerPaymentId: 'pay-crash', providerRefundId: 'rf-crash', amount: '3.00', currency: 'USD', eventId: 'evt-crash', at }, { skipReceipt: true });
t('15 financial rows commit before the receipt and a retry does not recount', (await getPayment(db, 'pay-crash')).refunded_cents === 300 && !(await db.prepare('SELECT event_id FROM receipts WHERE event_id = ?').bind('evt-crash').first()));
await applyRefund(db, { accountId: 'crash', providerPaymentId: 'pay-crash', providerRefundId: 'rf-crash', amount: '3.00', currency: 'USD', eventId: 'evt-crash', at });
t('15 retry finalizes the receipt once', (await getPayment(db, 'pay-crash')).refunded_cents === 300 && (await db.prepare('SELECT stage FROM receipts WHERE event_id = ?').bind('evt-crash').first()).stage === 'final');

t('16 audit and reconciliation rows persist', (await listAudit(db, 'acct')).length > 0 && (await listNotices(db, 'pay-1')).some(row => row.linkage_error === 'refund-exceeds-payment'));
const outbox = await listOutbox(db, 'pay-1');
t('17 an outbox row is written with the refund and not duplicated', outbox.filter(row => row.idempotency_key === 'refund:rf-1').length === 1);

await opened.mf.dispose();
opened = await open();
db = opened.db;
t('18 a new repository on the same local database still sees the payment', (await getPayment(db, 'pay-1')).amount_cents === 4900);

await createPayment(db, { providerPaymentId: 'pay-a', accountId: 'gap-a', amount: '49.00', currency: 'USD', status: 'succeeded', at });
let rolledBack = false;
try { await applyRefund(db, { accountId: 'gap-a', providerPaymentId: 'pay-a', providerRefundId: 'rf-a-fail', amount: '10.00', currency: 'USD', eventId: 'evt-a-fail', at }, { failInBatch: true }); }
catch { rolledBack = true; }
t('A failed statement rolls the financial batch back', rolledBack && !(await getRefund(db, 'rf-a-fail')) && (await getPayment(db, 'pay-a')).refunded_cents === 0);
await applyRefund(db, { accountId: 'gap-a', providerPaymentId: 'pay-a', providerRefundId: 'rf-a-ok', amount: '10.00', currency: 'USD', eventId: 'evt-a-ok', at });
t('A a valid retry after rollback counts once', (await getPayment(db, 'pay-a')).refunded_cents === 1000 && (await getRefund(db, 'rf-a-ok')).counted === 1);

const gapPersist = mkdtempSync(join(tmpdir(), 'sc-d1-gap-'));
async function openAt(dir) {
  const mf = new Miniflare({ modules: true, script: 'export default { async fetch() { return new Response("ok") } }', d1Databases: { BILLING: 'signedchange-billing-test' }, d1Persist: dir });
  const database = await mf.getD1Database('BILLING');
  await applyMigration(database, sql);
  return { mf, database };
}
let gap = await openAt(gapPersist);
await createPayment(gap.database, { providerPaymentId: 'pay-b', accountId: 'gap-b', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(gap.database, { accountId: 'gap-b', source: 'payment', sourceId: 'pay-b', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-b-grant', at });
const refundInput = { kind: 'refund', accountId: 'gap-b', providerPaymentId: 'pay-b', providerRefundId: 'rf-b', amount: '7.00', currency: 'USD', eventId: 'evt-b', attemptId: 'attempt-a', now: 1_000, at };
await processReceiptEvent(gap.database, refundInput, { stopBeforeReceipt: true });
await gap.mf.dispose();
gap = await openAt(gapPersist);
const recovered = await processReceiptEvent(gap.database, { ...refundInput, attemptId: 'attempt-b', now: 40_000 });
const stale = await processReceiptEvent(gap.database, refundInput);
t('B retry after reinitialization does not double count and finishes the receipt', recovered.code === 'accepted' && (await getPayment(gap.database, 'pay-b')).refunded_cents === 700 && recovered.receipt.stage === 'final' && recovered.receipt.attempt_id === 'attempt-b');
t('B a stale attempt cannot overwrite the finished receipt', stale.code === 'duplicate' && stale.receipt.attempt_id === 'attempt-b' && stale.receipt.result_code === 'accepted');

const again = await processReceiptEvent(gap.database, { ...refundInput, attemptId: 'attempt-c', now: 80_000 });
t('C a duplicate provider event id creates no second financial effect', again.code === 'duplicate' && (await getPayment(gap.database, 'pay-b')).refunded_cents === 700);
await gap.mf.dispose();
gap = await openAt(gapPersist);
const afterRestart = await processReceiptEvent(gap.database, { ...refundInput, attemptId: 'attempt-d', now: 120_000 });
t('C the duplicate stays a duplicate after reinitialization', afterRestart.code === 'duplicate' && (await getPayment(gap.database, 'pay-b')).refunded_cents === 700);
await gap.mf.dispose();

const concurrentPersist = mkdtempSync(join(tmpdir(), 'sc-d1-con-'));
const left = await openAt(concurrentPersist);
const right = await openAt(concurrentPersist);
await createPayment(left.database, { providerPaymentId: 'pay-con', accountId: 'con', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await Promise.all([
  applyRefund(left.database, { accountId: 'con', providerPaymentId: 'pay-con', providerRefundId: 'rf-left', amount: '30.00', currency: 'USD', eventId: 'evt-left', at }),
  applyRefund(right.database, { accountId: 'con', providerPaymentId: 'pay-con', providerRefundId: 'rf-right', amount: '30.00', currency: 'USD', eventId: 'evt-right', at }),
]);
const concurrent = await getPayment(left.database, 'pay-con');
const leftRefund = await getRefund(left.database, 'rf-left');
const rightRefund = await getRefund(right.database, 'rf-right');
const accepted = [leftRefund, rightRefund].filter(row => row && row.accepted === 1);
const unaccepted = [leftRefund, rightRefund].filter(row => row && row.accepted === 0);
t('D separate repositories keep the refund total within the payment', concurrent.refunded_cents === 3000 && concurrent.refunded_cents <= concurrent.amount_cents && accepted.length === 1 && unaccepted.length === 1);
await left.mf.dispose();
await right.mf.dispose();

await createPayment(db, { providerPaymentId: 'pay-e', accountId: 'gap-e', amount: '49.00', currency: 'USD', status: 'succeeded', at });
await grantEntitlement(db, { accountId: 'gap-e', source: 'payment', sourceId: 'pay-e', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-e-grant', at });
const stopped = await processReceiptEvent(db, { kind: 'refund', accountId: 'gap-e', providerPaymentId: 'pay-e', providerRefundId: 'rf-e', amount: '49.00', currency: 'USD', eventId: 'evt-e', attemptId: 'e1', now: 1_000, at }, { stopBeforeEntitlement: true });
t('E the financial commit can finish before the entitlement update', stopped.code === 'stopped-before-entitlement' && (await getPayment(db, 'pay-e')).status === 'refunded' && !(await getEntitlement(db, 'gap-e', 'payment', 'pay-e')).revoked_at);
const recoveredEnt = await processReceiptEvent(db, { kind: 'refund', accountId: 'gap-e', providerPaymentId: 'pay-e', providerRefundId: 'rf-e', amount: '49.00', currency: 'USD', eventId: 'evt-e', attemptId: 'e1', now: 2_000, at });
const third = await processReceiptEvent(db, { kind: 'refund', accountId: 'gap-e', providerPaymentId: 'pay-e', providerRefundId: 'rf-e', amount: '49.00', currency: 'USD', eventId: 'evt-e', attemptId: 'e2', now: 80_000, at });
const finalEnt = await getEntitlement(db, 'gap-e', 'payment', 'pay-e');
t('E retry revokes once and does not restore access', recoveredEnt.code === 'accepted' && third.code === 'duplicate' && (await getPayment(db, 'pay-e')).refunded_cents === 4900 && finalEnt.revoked_at && !finalEnt.reinstated_at);
const grantStopped = await processReceiptEvent(db, { kind: 'grant', accountId: 'gap-g', source: 'payment', sourceId: 'pay-g', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-g', attemptId: 'g1', now: 1_000, at }, { stopBeforeEntitlement: true });
const beforeGrant = await getEntitlement(db, 'gap-g', 'payment', 'pay-g');
const grantDone = await processReceiptEvent(db, { kind: 'grant', accountId: 'gap-g', source: 'payment', sourceId: 'pay-g', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-g', attemptId: 'g1', now: 2_000, at });
const grantAgain = await processReceiptEvent(db, { kind: 'grant', accountId: 'gap-g', source: 'payment', sourceId: 'pay-g', offerCode: 'pro-lifetime', activeUntil: null, eventId: 'evt-g', attemptId: 'g2', now: 80_000, at });
t('E an interrupted grant retries once', grantStopped.code === 'stopped-before-entitlement' && !beforeGrant && grantDone.code === 'accepted' && grantAgain.code === 'duplicate' && (await getEntitlement(db, 'gap-g', 'payment', 'pay-g')).offer_code === 'pro-lifetime');

await opened.mf.dispose();

const failed = results.filter(row => !row.ok);
console.log(results.filter(row => row.ok).length + '/' + results.length);
if (failed.length) process.exit(1);
