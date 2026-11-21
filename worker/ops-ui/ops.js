const token = new URLSearchParams(location.search).get('staff') || '';
const view = document.querySelector('#view');
const error = document.querySelector('#error');
const loading = document.querySelector('#loading');
const role = document.querySelector('#role');

async function load(path) {
  error.hidden = true;
  loading.hidden = false;
  view.innerHTML = '';
  const response = await fetch(path, { headers: { Authorization: 'Staff ' + token } });
  const body = await response.json();
  loading.hidden = true;
  if (!response.ok) {
    error.hidden = false;
    error.textContent = body.error || 'Billing records are unavailable.';
    return null;
  }
  role.textContent = body.role || '';
  return body;
}

function table(headers, rows) {
  if (!rows.length) return '<p class="empty">No records.</p>';
  const head = headers.map(header => '<th>' + header[0] + '</th>').join('');
  const body = rows.map(row => '<tr>' + headers.map(header => '<td>' + (row[header[1]] ?? '') + '</td>').join('') + '</tr>').join('');
  return '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
}

function cards(items) {
  return '<div class="cards">' + items.map(item => '<article class="card"><span>' + item[0] + '</span><strong>' + item[1] + '</strong></article>').join('') + '</div>';
}

const screens = {
  async overview() {
    const data = await load('/ops/overview');
    if (!data) return;
    view.innerHTML = cards([
      ['Payments', data.payments],
      ['Payment total', data.paymentTotal],
      ['Refunded', data.refundedTotal],
      ['Monthly', data.monthlySubscriptions],
      ['Yearly', data.yearlySubscriptions],
      ['Historical Lifetime', data.historicalLifetime],
      ['Open disputes', data.openDisputes],
      ['Notices', data.reconciliationNotices],
      ['Stuck receipts', data.stuckReceipts],
    ]);
  },
  async payments() {
    const data = await load('/ops/payments?limit=20&offset=0');
    if (!data) return;
    view.innerHTML = '<div class="panel"><h2>Payments</h2>' + table([['Payment', 'providerPaymentId'], ['Account', 'accountId'], ['Amount', 'amount'], ['Status', 'status'], ['When', 'createdAt']], data.payments) + '</div>';
  },
  async subscriptions() {
    const data = await load('/ops/subscriptions?limit=20&offset=0');
    if (!data) return;
    const lifetime = (data.historicalLifetime || []).map(row => row.label).join(', ') || 'None';
    view.innerHTML = '<div class="panel"><h2>Subscriptions</h2><p class="muted">Historical Lifetime: ' + lifetime + '</p>' + table([['Subscription', 'subscriptionId'], ['Offer', 'offerCode'], ['Status', 'status'], ['Paid through', 'paidThrough']], data.subscriptions) + '</div>';
  },
  async refunds() {
    const data = await load('/ops/refunds?limit=20&offset=0');
    if (!data) return;
    view.innerHTML = '<div class="panel"><h2>Refunds and disputes</h2>' + table([['Refund', 'provider_refund_id'], ['Amount', 'amount'], ['Accepted', 'accepted']], data.refunds) + '</div>';
  },
  async receipts() {
    const data = await load('/ops/receipts?limit=20&offset=0');
    if (!data) return;
    view.innerHTML = '<div class="panel"><h2>Receipts</h2>' + table([['Event', 'event_id'], ['State', 'state'], ['Stage', 'stage'], ['Attempt', 'attempt_id']], data.receipts) + '</div>';
  },
  async reconciliation() {
    const data = await load('/ops/reconciliation?limit=20&offset=0');
    if (!data) return;
    view.innerHTML = '<div class="panel"><h2>Reconciliation</h2>' + table([['Payment', 'provider_payment_id'], ['Notice', 'linkage_error'], ['Severity', 'severity']], data.notices) + '</div>';
  },
  async audit() {
    const data = await load('/ops/audit?limit=20&offset=0');
    if (!data) return;
    view.innerHTML = '<div class="panel"><h2>Audit</h2>' + table([['Action', 'action'], ['Account', 'account_id'], ['Event', 'event_id'], ['When', 'at']], data.audit) + '</div>';
  },
  async health() {
    const data = await load('/ops/health');
    if (!data) return;
    view.innerHTML = cards([['D1', data.d1], ['Schema', (data.schemaVersions || []).join(', ') || 'none'], ['Outbox', data.outboxBacklog], ['Processing', data.processingReceipts]]);
  },
};

document.querySelectorAll('nav button').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach(item => item.setAttribute('aria-current', item === button ? 'true' : 'false'));
    screens[button.dataset.view]();
  });
});
screens.overview();
