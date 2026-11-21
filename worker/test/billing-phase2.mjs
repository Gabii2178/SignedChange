import esbuild from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const built = await esbuild.build({
  stdin: {
    contents: `
      export { BillingError } from './src/billing/errors.js';
      export { OFFERS, getOffer } from './src/billing/offers.js';
      export { createStore } from './src/billing/store.js';
      export { createFakeAdapter } from './src/billing/fake-adapter.js';
      export { casReceipt } from './src/billing/receipt.js';
      export { createSession, markPending, handleWebhook, readPayment } from './src/billing/ingress.js';
      export { resolveEntitlement } from './src/billing/resolve.js';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
    sourcefile: 'billing-entry.js',
    loader: 'js',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'silent',
});
const dir = mkdtempSync(join(tmpdir(), 'sc-bill-'));
const file = join(dir, 'api.mjs');
writeFileSync(file, built.outputFiles[0].text);
const api = await import(pathToFileURL(file).href);
const { BillingError, OFFERS, createStore, createFakeAdapter, createSession, markPending, handleWebhook, readPayment, resolveEntitlement, casReceipt } = api;

const results = [];
const t = (name, ok) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) console.log('  expected true'); };
const now = 1_700_000_000_000;
const secretAdapter = () => createFakeAdapter({ secret: 'phase2-test' });

async function fire(store, adapter, event, extra = {}) {
  const signed = await adapter.sign(event, extra.signAt ?? extra.now ?? now);
  try {
    const res = await handleWebhook(store, adapter, { ...signed, now: extra.now ?? now, attemptId: extra.attemptId, crashAfter: extra.crashAfter, disputePolicy: extra.disputePolicy });
    return { threw: null, res };
  } catch (error) {
    return { threw: error, res: null };
  }
}

async function lifetime(store, adapter, accountId, patch = {}) {
  const session = await createSession(store, { accountId, offerCode: 'pro-monthly', now });
  const checkout = await adapter.createCheckout({ session });
  await markPending(store, session, checkout.providerRef, now);
  const id = patch.id || 'pay-' + accountId;
  const subId = 'sub-' + id;
  adapter.seedSubscription({ id: subId, status: 'active', offerCode: 'pro-monthly', accountId: patch.accountId || accountId, sessionId: session.id, initialPaymentId: id, currentPeriodEnd: now + 30 * 86400000 });
  const payment = { id, status: 'succeeded', amount: patch.amount || '5.00', currency: patch.currency || 'USD', accountId: patch.accountId || accountId, sessionId: session.id, subscriptionId: subId };
  adapter.seedPayment(payment);
  const event = { eventId: patch.eventId || 'evt-' + payment.id, type: 'payment.succeeded', objectId: payment.id, payment };
  const out = await fire(store, adapter, event, patch);
  return { session, payment, event, ...out };
}

function payments(rows) {
  return { PAYMENTS: { async get(key, type) { const value = rows[key]; if (value == null) return null; return type === 'json' ? value : JSON.stringify(value); } } };
}

async function audits(store, accountId) {
  const meta = await store.read('acct:' + accountId, 'auditMeta');
  const rows = [];
  for (let n = 1; n < (meta ? meta.next : 1); n++) rows.push(await store.read('acct:' + accountId, 'audit:' + String(n).padStart(8, '0')));
  return rows;
}

const store = createStore();
const adapter = secretAdapter();
const badOffer = await createSession(store, { accountId: 'a1', offerCode: 'no-such-plan', now }).then(() => null, error => error.code);
t('unknown offer is bad-offer', badOffer === 'bad-offer');
const discontinued = await createSession(store, { accountId: 'a1', offerCode: 'pro-lifetime', now }).then(() => null, error => error.code);
t('a new lifetime purchase is rejected', discontinued === 'bad-offer');
const session = await createSession(store, { accountId: 'a1', offerCode: 'pro-monthly', now });
t('catalog amount ignores nothing and stores 5.00', session.amount === '5.00' && session.currency === 'USD' && OFFERS['pro-monthly'].amount === '5.00' && OFFERS['pro-monthly'].reference.amount === '9.00' && OFFERS['pro-monthly'].reference.charged === false);
const again = await Promise.all([
  createSession(store, { accountId: 'a2', offerCode: 'pro-monthly', now }),
  createSession(store, { accountId: 'a2', offerCode: 'pro-monthly', now }),
]);
t('concurrent session create returns one id', again[0].id === again[1].id);

const life = await lifetime(store, adapter, 'a1');
t('monthly grant accepted', life.res && life.res.code === 'accepted' && life.res.grantCount === 1);
const dup = await fire(store, adapter, life.event);
t('duplicate event does not grant again', dup.res && dup.res.code === 'duplicate' && dup.res.grantCount === 0);
const second = await fire(store, adapter, { ...life.event, eventId: 'evt-a1-again' });
t('second event for the same payment does not grant again', second.res && second.res.grantCount === 0);
const ent = await store.read('acct:a1', 'entindex');
t('entitlement index has the subscription row', ent.items.length === 1 && ent.items[0].source === 'subscription');
const resolved = await resolveEntitlement(payments({}), { id: 'a1', pro: null }, store, now);
t('resolver sees monthly from the new row', resolved.plan === 'monthly' && resolved.pro === true);
const historical = createStore();
await historical.begin('acct:old').then(async tx => { tx.put('entindex', { schema: 1, accountId: 'old', items: [{ source: 'payment', sourceId: 'old-life', addedAt: '2020-01-01T00:00:00.000Z' }] }); tx.put('ent:payment:old-life', { schema: 1, accountId: 'old', source: 'payment', sourceId: 'old-life', offerCode: 'pro-lifetime', activeUntil: null, revokedAt: null }); await tx.commit(); });
const historicalPlan = await resolveEntitlement(payments({}), { id: 'old', pro: null }, historical, now);
t('a stored historical lifetime row still resolves as lifetime', historicalPlan.plan === 'lifetime');

const mismatchAdapter = secretAdapter();
const mismatchStore = createStore();
const mismatch = await lifetime(mismatchStore, mismatchAdapter, 'owner', { accountId: 'other', id: 'pay-mis', eventId: 'evt-mis' });
const mismatchRow = await readPayment(mismatchStore, 'pay-mis');
t('account mismatch keeps the payment and assigns no account', mismatch.res && mismatch.res.grantCount === 0 && mismatchRow && mismatchRow.accountId == null && mismatchRow.linkageError === 'account-mismatch' && mismatchRow.status === 'captured-unlinked');
const recon = await mismatchStore.read('recon:fake:pay-mis', 'notices');
t('mismatch is discoverable', recon && recon.items.some(item => item.linkageError === 'account-mismatch'));
t('mismatch grants neither account', !(await mismatchStore.read('acct:owner', 'entindex')) && !(await mismatchStore.read('acct:other', 'entindex')));

const monthStore = createStore();
const monthAdapter = secretAdapter();
const monthSession = await createSession(monthStore, { accountId: 'm1', offerCode: 'pro-monthly', now });
await markPending(monthStore, monthSession, (await monthAdapter.createCheckout({ session: monthSession })).providerRef, now);
const periodEnd = now + 400 * 86400000;
monthAdapter.seedSubscription({ id: 'sub-m', status: 'active', offerCode: 'pro-monthly', accountId: 'm1', sessionId: monthSession.id, initialPaymentId: 'pay-m', currentPeriodEnd: periodEnd });
monthAdapter.seedPayment({ id: 'pay-m', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'm1', sessionId: monthSession.id, subscriptionId: 'sub-m' });
const monthEvent = { eventId: 'evt-m', type: 'payment.succeeded', objectId: 'pay-m', payment: { id: 'pay-m', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'm1', sessionId: monthSession.id, subscriptionId: 'sub-m' } };
const month = await fire(monthStore, monthAdapter, monthEvent);
const monthEnt = await monthStore.read('acct:m1', 'ent:subscription:sub-m');
const monthSub = await monthStore.read('sub:fake:sub-m', 'subscription');
t('monthly grant uses currentPeriodEnd and not null', month.res && month.res.grantCount === 1 && monthEnt && monthEnt.activeUntil === periodEnd && monthEnt.activeUntil != null);
t('subscription row does not itself get read as the entitlement', monthSub && monthSub.initialPaymentId === 'pay-m' && monthSub.entitlementGranted == null);
const monthResolve = await resolveEntitlement(payments({}), { id: 'm1', pro: null }, monthStore, now);
t('monthly resolve is monthly', monthResolve.plan === 'monthly');

const badMonth = createStore();
const badAdapter = secretAdapter();
const badSession = await createSession(badMonth, { accountId: 'm2', offerCode: 'pro-monthly', now });
await markPending(badMonth, badSession, 'ref', now);
badAdapter.seedPayment({ id: 'pay-bad', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'm2', sessionId: badSession.id, subscriptionId: null });
const missingSub = await fire(badMonth, badAdapter, { eventId: 'evt-bad', type: 'payment.succeeded', objectId: 'pay-bad', payment: { id: 'pay-bad', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'm2', sessionId: badSession.id, subscriptionId: null } });
const badPay = await readPayment(badMonth, 'pay-bad');
const badSess = await badMonth.read('acct:m2', 'sess:' + badSession.id);
t('missing subscription id does not grant and is reviewable', missingSub.res && missingSub.res.grantCount === 0 && badPay.linkageError === 'missing-subscription-id' && badPay.status === 'captured-unlinked' && badSess.status === 'needs-review');

const crashStore = createStore();
const crashAdapter = secretAdapter();
const crashed = await lifetime(crashStore, crashAdapter, 'c1', { crashAfter: 'account-committed-before-receipt-stage', attemptId: 'old', id: 'pay-c', eventId: 'evt-c' });
t('crash after account commit leaves receipt short of entitlement-stored', crashed.threw && crashed.threw.code === 'crash' && (await crashStore.read('event:fake:evt-c', 'receipt')).stage !== 'entitlement-stored' && (await crashStore.read('acct:c1', 'applied:evt-c')));
const resume = await lifetime(crashStore, crashAdapter, 'c1', { attemptId: 'new', id: 'pay-c', eventId: 'evt-c', now: now + 31000 });
t('resume after account commit does not grant again', resume.res && resume.res.grantCount === 0 && (await crashStore.read('event:fake:evt-c', 'receipt')).stage === 'final');
const stale = await casReceipt(crashStore, 'fake', 'evt-c', 'old', receipt => ({ ...receipt, stage: 'final', state: 'accepted' }));
t('old attempt cannot finalize after takeover', stale === 'stale-attempt');
const grantAudits = (await audits(crashStore, 'c1')).filter(row => row.action === 'grant');
t('exactly one grant audit', grantAudits.length === 1);

const sigStore = createStore();
const sigAdapter = secretAdapter();
const unsigned = await handleWebhook(sigStore, sigAdapter, { rawBody: new TextEncoder().encode('{"eventId":"nope","type":"payment.succeeded"}'), headers: new Headers(), now });
t('bad signature has no event id and no receipt', unsigned.code === 'bad-signature' && unsigned.eventId == null && !(await sigStore.read('event:fake:nope', 'receipt')));
const unsigned2 = await handleWebhook(sigStore, sigAdapter, { rawBody: new TextEncoder().encode('{"eventId":"nope","type":"payment.succeeded"}'), headers: new Headers(), now });
t('repeat bad signature increments the reject counter', (await sigStore.read('reject:' + unsigned.payloadHash, 'notice')).count === 2 && unsigned2.eventId == null);
const staleSigned = await sigAdapter.sign({ eventId: 'old', type: 'payment.succeeded' }, now - 400000);
const staleRes = await handleWebhook(sigStore, sigAdapter, { ...staleSigned, now });
t('stale timestamp is rejected', staleRes.code === 'stale-timestamp' && staleRes.eventId == null);

const downStore = createStore();
const downAdapter = secretAdapter();
downAdapter.failFetch = true;
const downSession = await createSession(downStore, { accountId: 'd1', offerCode: 'pro-monthly', now });
await markPending(downStore, downSession, 'ref', now);
downAdapter.seedPayment({ id: 'pay-d', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'd1', sessionId: downSession.id, subscriptionId: 'sub-d' });
const down = await fire(downStore, downAdapter, { eventId: 'evt-d', type: 'payment.succeeded', objectId: 'pay-d', payment: { id: 'pay-d', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'd1', sessionId: downSession.id, subscriptionId: 'sub-d' } }, { attemptId: 'down' });
t('provider down grants nothing', down.threw && down.threw.code === 'provider-down' && !(await downStore.read('acct:d1', 'entindex')));
downAdapter.failFetch = false;
downAdapter.seedSubscription({ id: 'sub-d', status: 'active', offerCode: 'pro-monthly', accountId: 'd1', sessionId: downSession.id, initialPaymentId: 'pay-d', currentPeriodEnd: now + 86400000 });
const downRetry = await fire(downStore, downAdapter, { eventId: 'evt-d', type: 'payment.succeeded', objectId: 'pay-d', payment: { id: 'pay-d', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'd1', sessionId: downSession.id, subscriptionId: 'sub-d' } }, { attemptId: 'down' });
t('retry after provider down grants once', downRetry.res && downRetry.res.grantCount === 1);

async function refund(store, adapter, accountId, paymentId, refundId, amount, eventId) {
  return fire(store, adapter, { eventId, type: 'payment.refunded', objectId: paymentId, refund: { providerRefundId: refundId, providerPaymentId: paymentId, amount, currency: 'USD' } });
}
const refundStore = createStore();
const refundAdapter = secretAdapter();
await lifetime(refundStore, refundAdapter, 'r1', { id: 'pay-r', eventId: 'evt-r' });
const partA = await   refund(refundStore, refundAdapter, 'r1', 'pay-r', 'rf-1', '1.00', 'evt-rf1');
const partB = await refund(refundStore, refundAdapter, 'r1', 'pay-r', 'rf-2', '1.00', 'evt-rf2');
const both = await Promise.all([
  refund(refundStore, refundAdapter, 'r1', 'pay-r', 'rf-3', '0.50', 'evt-rf3'),
  refund(refundStore, refundAdapter, 'r1', 'pay-r', 'rf-4', '0.40', 'evt-rf4'),
]);
const refundRow = await readPayment(refundStore, 'pay-r');
t('partial refunds sum without revoking', partA.res && partB.res && refundRow.refundedAmount === '2.90' && refundRow.status === 'partially-refunded');
t('concurrent partials are both counted', both.every(item => item.res) && (await readPayment(refundStore, 'pay-r')).refundedAmount === '2.90');
const dupRefund = await refund(refundStore, refundAdapter, 'r1', 'pay-r', 'rf-1', '1.00', 'evt-rf1b');
t('same refund id is not counted twice', dupRefund.res && (await readPayment(refundStore, 'pay-r')).refundedAmount === '2.90');
const tooMuch = await refund(refundStore, refundAdapter, 'r1', 'pay-r', 'rf-x', '3.00', 'evt-rfx');
t('excess refund is kept and not applied', tooMuch.res && (await readPayment(refundStore, 'pay-r')).refundedAmount === '2.90' && (await refundStore.read('refund:fake:rf-x', 'refund')).linkageError === 'refund-exceeds-payment');
const wrongCcy = await fire(refundStore, refundAdapter, { eventId: 'evt-ccy', type: 'payment.refunded', objectId: 'pay-r', refund: { providerRefundId: 'rf-ccy', providerPaymentId: 'pay-r', amount: '1.00', currency: 'XAF' } });
t('currency mismatch is kept and not applied', wrongCcy.res && (await readPayment(refundStore, 'pay-r')).refundedAmount === '2.90');
const finish = await refund(refundStore, refundAdapter, 'r1', 'pay-r', 'rf-rest', '2.10', 'evt-rest');
const revoked = await refundStore.read('acct:r1', 'ent:subscription:sub-pay-r');
t('completing refund revokes', finish.res && (await readPayment(refundStore, 'pay-r')).status === 'refunded' && revoked.revokedAt && revoked.reason === 'initial-payment-refunded');
const late = await fire(refundStore, refundAdapter, { eventId: 'evt-late', type: 'payment.succeeded', objectId: 'pay-r', payment: { id: 'pay-r', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'r1', sessionId: (await readPayment(refundStore, 'pay-r')).sessionId, subscriptionId: 'sub-pay-r' } });
t('delayed success does not restore a refund', late.res && (await readPayment(refundStore, 'pay-r')).status === 'refunded' && late.res.grantCount === 0);

const win = await fire(refundStore, refundAdapter, { eventId: 'evt-win', type: 'payment.dispute-won', objectId: 'pay-r', payment: { id: 'pay-r' }, dispute: { providerDisputeId: 'case-r', providerCaseEventId: 'case-r-win', policy: 'revoke' } });
t('win after refund does not reinstate', win.res && (await refundStore.read('acct:r1', 'ent:subscription:sub-pay-r')).revokedAt && !(await audits(refundStore, 'r1')).some(row => row.action === 'reinstate'));

const dStore = createStore();
const dAdapter = secretAdapter();
await lifetime(dStore, dAdapter, 'dA', { id: 'pay-dA', eventId: 'evt-dA' });
await fire(dStore, dAdapter, { eventId: 'evt-o1', type: 'payment.disputed', objectId: 'pay-dA', dispute: { providerDisputeId: 'case-1', providerCaseEventId: 'c1-open', policy: 'hold' }, payment: { id: 'pay-dA' } });
await fire(dStore, dAdapter, { eventId: 'evt-o2', type: 'payment.disputed', objectId: 'pay-dA', dispute: { providerDisputeId: 'case-2', providerCaseEventId: 'c2-open', policy: 'hold' }, payment: { id: 'pay-dA' } });
await fire(dStore, dAdapter, { eventId: 'evt-w1', type: 'payment.dispute-won', objectId: 'pay-dA', dispute: { providerDisputeId: 'case-1', providerCaseEventId: 'c1-win', policy: 'hold' }, payment: { id: 'pay-dA' } });
const afterWin = await readPayment(dStore, 'pay-dA');
t('winning one dispute leaves the other open', afterWin.openDisputeIds.includes('case-2') && afterWin.status === 'disputed');
const loss = await fire(dStore, dAdapter, { eventId: 'evt-loss', type: 'payment.dispute-lost', objectId: 'pay-dA', dispute: { providerDisputeId: 'case-2', providerCaseEventId: 'c2-loss', policy: 'hold' }, payment: { id: 'pay-dA' } });
const lostRow = await readPayment(dStore, 'pay-dA');
const lostEnt = await dStore.read('acct:dA', 'ent:subscription:sub-pay-dA');
t('dispute loss is not a refund', loss.res && lostRow.status === 'dispute-lost' && lostRow.refundedAmount === '0.00' && lostEnt.reason === 'dispute-lost');
const cb = await fire(dStore, dAdapter, { eventId: 'evt-cb', type: 'payment.charged-back', objectId: 'pay-dA', chargebackId: 'cb-1', payment: { id: 'pay-dA' } });
t('chargeback is its own state and does not change the refund sum', cb.res && (await readPayment(dStore, 'pay-dA')).status === 'charged-back' && (await readPayment(dStore, 'pay-dA')).refundedAmount === '0.00');

const hStore = createStore();
const hAdapter = secretAdapter();
await lifetime(hStore, hAdapter, 'h1', { id: 'pay-h', eventId: 'evt-h' });
await fire(hStore, hAdapter, { eventId: 'evt-hopen', type: 'payment.disputed', objectId: 'pay-h', dispute: { providerDisputeId: 'case-h', providerCaseEventId: 'h-open', policy: 'revoke' }, payment: { id: 'pay-h' } });
t('revoke dispute removes access', (await hStore.read('acct:h1', 'ent:subscription:sub-pay-h')).reason === 'dispute-open');
await fire(hStore, hAdapter, { eventId: 'evt-hwin', type: 'payment.dispute-won', objectId: 'pay-h', dispute: { providerDisputeId: 'case-h', providerCaseEventId: 'h-win', policy: 'revoke' }, payment: { id: 'pay-h' } });
t('win reinstates only that dispute', !(await hStore.read('acct:h1', 'ent:subscription:sub-pay-h')).revokedAt && (await audits(hStore, 'h1')).some(row => row.action === 'reinstate'));
await fire(hStore, hAdapter, { eventId: 'evt-hre', type: 'payment.disputed', objectId: 'pay-h', dispute: { providerDisputeId: 'case-h', providerCaseEventId: 'h-reopen', policy: 'hold' }, payment: { id: 'pay-h' } });
t('reopen uses a new case event and does not erase the win', ((await hStore.read('dispute:fake:case-h', 'case')).eventIds || []).length === 3);

const legacy = await resolveEntitlement(payments({ 'txn:TX1': { revoked: false } }), { id: 'leg', pro: { type: 'life', ref: 'TX1' } }, createStore(), now);
t('legacy lifetime still resolves without new rows', legacy.plan === 'lifetime');
const legacyOff = await resolveEntitlement(payments({ 'sub:SUB': { revoked: false, status: 'ended', paidThrough: now - 1000 } }), { id: 'leg2', pro: { type: 'sub', ref: 'SUB' } }, createStore(), now);
t('expired legacy monthly is not Pro', legacyOff.pro === false);

const revStore = createStore();
const revAdapter = secretAdapter();
await lifetime(revStore, revAdapter, 'v1', { id: 'pay-v', eventId: 'evt-v' });
await refund(revStore, revAdapter, 'v1', 'pay-v', 'rf-v', '10.00', 'evt-vr');
await fire(revStore, revAdapter, { eventId: 'evt-vrev', type: 'refund.reversal', objectId: 'pay-v', reversal: { providerReversalId: 'rev-1', providerRefundId: 'rf-v' } });
const reversed = await readPayment(revStore, 'pay-v');
t('reversal reduces the sum and does not clear a revoke that was not set', reversed.refundedAmount === '0.00' && !(await revStore.read('acct:v1', 'ent:subscription:sub-pay-v')).revokedAt);

const rcStore = createStore();
const rcAdapter = secretAdapter();
await lifetime(rcStore, rcAdapter, 'rc', { id: 'pay-rc', eventId: 'evt-rc' });
const rowCrash = await fire(rcStore, rcAdapter, { eventId: 'evt-rc-rf', type: 'payment.refunded', objectId: 'pay-rc', refund: { providerRefundId: 'rf-rc', providerPaymentId: 'pay-rc', amount: '5.00', currency: 'USD' } }, { crashAfter: 'refund-row', attemptId: 'rc' });
t('crash after the refund row leaves the sum unchanged', rowCrash.threw && rowCrash.threw.code === 'crash' && (await readPayment(rcStore, 'pay-rc')).refundedAmount === '0.00' && (await rcStore.read('refund:fake:rf-rc', 'refund')).counted === false);
const rowResume = await fire(rcStore, rcAdapter, { eventId: 'evt-rc-rf', type: 'payment.refunded', objectId: 'pay-rc', refund: { providerRefundId: 'rf-rc', providerPaymentId: 'pay-rc', amount: '5.00', currency: 'USD' } }, { attemptId: 'rc' });
t('refund resume counts the amount once', rowResume.res && (await readPayment(rcStore, 'pay-rc')).refundedAmount === '5.00' && (await audits(rcStore, 'rc')).filter(row => row.action === 'revoke').length === 1);
const sumStore = createStore();
const sumAdapter = secretAdapter();
await lifetime(sumStore, sumAdapter, 'sum', { id: 'pay-sum', eventId: 'evt-sum' });
const sumCrash = await fire(sumStore, sumAdapter, { eventId: 'evt-sum-rf', type: 'payment.refunded', objectId: 'pay-sum', refund: { providerRefundId: 'rf-sum', providerPaymentId: 'pay-sum', amount: '1.00', currency: 'USD' } }, { crashAfter: 'refund-sum', attemptId: 'sum' });
const sumResume = await fire(sumStore, sumAdapter, { eventId: 'evt-sum-rf', type: 'payment.refunded', objectId: 'pay-sum', refund: { providerRefundId: 'rf-sum', providerPaymentId: 'pay-sum', amount: '1.00', currency: 'USD' } }, { attemptId: 'sum' });
t('crash after the refund sum does not count it twice', sumCrash.threw && sumCrash.threw.code === 'crash' && sumResume.res && (await readPayment(sumStore, 'pay-sum')).refundedAmount === '1.00');

const holdStore = createStore();
const holdAdapter = secretAdapter();
const held = await lifetime(holdStore, holdAdapter, 'hold', { id: 'pay-hold', eventId: 'evt-hold', crashAfter: 'receipt-created', attemptId: 'holder' });
const blocked = await lifetime(holdStore, holdAdapter, 'hold', { id: 'pay-hold', eventId: 'evt-hold', attemptId: 'other' });
t('a live lease returns in progress', held.threw && held.threw.code === 'crash' && blocked.res && blocked.res.code === 'in-progress');

const formStore = createStore();
const formAdapter = secretAdapter();
const formSession = await createSession(formStore, { accountId: 'form', offerCode: 'pro-monthly', now });
await markPending(formStore, formSession, 'ref', now);
formAdapter.seedSubscription({ id: 'sub-form', status: 'active', offerCode: 'pro-monthly', accountId: 'form', sessionId: formSession.id, initialPaymentId: 'pay-form' });
formAdapter.seedPayment({ id: 'pay-form', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'form', sessionId: formSession.id, subscriptionId: 'sub-form' });
const formed = await fire(formStore, formAdapter, { eventId: 'evt-form', type: 'payment.succeeded', objectId: 'pay-form', payment: { id: 'pay-form', status: 'succeeded', amount: '5.00', currency: 'USD', accountId: 'form', sessionId: formSession.id, subscriptionId: 'sub-form' } });
t('malformed subscription is stored and not granted', formed.res && formed.res.grantCount === 0 && (await readPayment(formStore, 'pay-form')).linkageError === 'malformed-subscription');

console.log(results.filter(Boolean).length + '/' + results.length);
if (results.some(ok => !ok)) process.exit(1);
