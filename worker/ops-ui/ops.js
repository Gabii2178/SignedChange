// Operations Console UI. Hiding a button is convenience only: every endpoint
// is authorised on the server. No credentials are kept in the URL or storage;
// identity comes from the Cloudflare Access session on this origin.
const view = document.querySelector('#view');
const error = document.querySelector('#error');
const loading = document.querySelector('#loading');
const roleLabel = document.querySelector('#role');

const esc = value => String(value ?? '').replace(/[&<>"'`=]/g, ch => '&#' + ch.charCodeAt(0) + ';');

async function request(path, options = {}) {
  error.hidden = true;
  loading.hidden = false;
  let response, body = {};
  try {
    response = await fetch(path, { credentials: 'same-origin', ...options });
    body = await response.json();
  } catch {
    response = { ok: false };
  }
  loading.hidden = true;
  if (!response.ok) {
    error.hidden = false;
    error.textContent = body.error || 'Records are unavailable.';
    return null;
  }
  if (body.role) roleLabel.textContent = body.role;
  return body;
}

const load = path => { view.textContent = ''; return request(path); };
const post = (path, payload) => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ops-Request': '1' }, body: JSON.stringify(payload || {}) });

function table(headers, rows) {
  if (!rows || !rows.length) return '<p class="empty">No records.</p>';
  const head = headers.map(h => '<th>' + esc(h[0]) + '</th>').join('');
  const body = rows.map(row => '<tr>' + headers.map(h => '<td>' + esc(row[h[1]]) + '</td>').join('') + '</tr>').join('');
  return '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
}

function cards(items) {
  return '<div class="cards">' + items.map(i => '<article class="card"><span>' + esc(i[0]) + '</span><strong>' + esc(i[1]) + '</strong></article>').join('') + '</div>';
}

const panel = (title, html) => '<div class="panel"><h2>' + esc(title) + '</h2>' + html + '</div>';
// R7: on the preview the server answers billing routes with paymentsDisabled; show only that notice.
const disabled = (title, d) => panel(title, '<p class="empty" id="payments-disabled">' + esc(d.message || 'Payments are disabled in this preview.') + '</p>');
const list = (path, title, cols, key) => async () => { const d = await load(path); if (d) view.innerHTML = d.paymentsDisabled ? disabled(title, d) : panel(title, table(cols, d[key])); };

const screens = {
  async overview() {
    const d = await load('/ops/overview');
    if (!d) return;
    if (d.paymentsDisabled) { view.innerHTML = disabled('Overview', d); return; }
    view.innerHTML = cards([['Payments', d.payments], ['Payment total', d.paymentTotal], ['Refunded', d.refundedTotal], ['Monthly', d.monthlySubscriptions],
      ['Yearly', d.yearlySubscriptions], ['Historical Lifetime', d.historicalLifetime], ['Open disputes', d.openDisputes], ['Notices', d.reconciliationNotices], ['Stuck receipts', d.stuckReceipts]]);
  },
  payments: list('/ops/payments?limit=20&offset=0', 'Payments', [['Payment', 'providerPaymentId'], ['Account', 'accountId'], ['Amount', 'amount'], ['Status', 'status'], ['When', 'createdAt']], 'payments'),
  subscriptions: list('/ops/subscriptions?limit=20&offset=0', 'Subscriptions', [['Subscription', 'subscriptionId'], ['Offer', 'offerCode'], ['Status', 'status'], ['Paid through', 'paidThrough']], 'subscriptions'),
  refunds: list('/ops/refunds?limit=20&offset=0', 'Refunds and disputes', [['Refund', 'provider_refund_id'], ['Amount', 'amount'], ['Accepted', 'accepted']], 'refunds'),
  receipts: list('/ops/receipts?limit=20&offset=0', 'Receipts', [['Event', 'event_id'], ['State', 'state'], ['Stage', 'stage'], ['Attempt', 'attempt_id']], 'receipts'),
  reconciliation: list('/ops/reconciliation?limit=20&offset=0', 'Reconciliation', [['Payment', 'provider_payment_id'], ['Notice', 'linkage_error'], ['Severity', 'severity']], 'notices'),
  audit: list('/ops/audit?limit=20&offset=0', 'Entitlement audit', [['Action', 'action'], ['Account', 'account_id'], ['Event', 'event_id'], ['When', 'at']], 'audit'),
  opsaudit: list('/ops/ops-audit?limit=50&offset=0', 'Console audit', [['When', 'at'], ['Who', 'actor_id'], ['Role', 'actor_role'], ['Action', 'action'], ['Target', 'target_id'], ['Reason', 'reason'], ['Outcome', 'outcome']], 'audit'),
  staff: list('/ops/staff', 'Staff', [['Id', 'id'], ['Email', 'email'], ['Role', 'role'], ['Active', 'active']], 'staff'),
  async account() {
    view.innerHTML = panel('Account lookup', '<form id="lookup"><label>Account id <input name="id" required maxlength="80" autocomplete="off"></label>'
      + '<label>Reason (recorded) <input name="reason" required minlength="10" maxlength="500" autocomplete="off"></label><button type="submit">Look up</button></form><div id="result"></div>');
    document.querySelector('#lookup').addEventListener('submit', async event => {
      event.preventDefault();
      const f = new FormData(event.target);
      const d = await request('/ops/account?' + new URLSearchParams({ id: f.get('id'), reason: f.get('reason') }));
      if (d && d.paymentsDisabled) document.querySelector('#result').innerHTML = disabled('Account lookup', d);
      else if (d) document.querySelector('#result').innerHTML = table([['Payment', 'providerPaymentId'], ['Amount', 'amount'], ['Status', 'status'], ['When', 'createdAt']], d.payments);
    });
  },
  async agreement() {
    view.innerHTML = panel('Agreement status', '<p class="empty">Metadata only: status, timestamps and delivery state. Agreement text, names, contact details, signatures and photos are never shown here.</p>'
      + '<form id="agreementLookup"><label>Agreement id <input name="id" required maxlength="40" autocomplete="off"></label>'
      + '<label>Reason (recorded) <input name="reason" required minlength="10" maxlength="500" autocomplete="off"></label><button type="submit">Look up</button></form><div id="agreementResult"></div>');
    document.querySelector('#agreementLookup').addEventListener('submit', async event => {
      event.preventDefault();
      const f = new FormData(event.target);
      const d = await request('/ops/agreement-status?' + new URLSearchParams({ id: f.get('id'), reason: f.get('reason') }));
      if (!d) return;
      const a = d.agreement;
      document.querySelector('#agreementResult').innerHTML = cards([['Id', a.id], ['Status', a.status], ['Mode', a.mode], ['Version', a.version], ['Created', a.createdAt || '-'], ['Sent', a.sentAt || '-'],
        ['Link expires', a.linkExpiresAt || '-'], ['Signed', a.signedAt || '-'], ['Declined', a.declinedAt || '-'], ['Cancelled', a.cancelledAt || '-'], ['Photos', a.attachmentCount]])
        + table([['When', 'at'], ['Accepted by mail service', 'accepted'], ['Transport', 'transport'], ['Error', 'error']], a.invitationDeliveries);
    });
  },
  async health() {
    const d = await load('/ops/health');
    if (!d) return;
    if (d.paymentsDisabled) { view.innerHTML = disabled('Health', d); return; }
    view.innerHTML = cards([['D1', d.d1], ['Schema', (d.schemaVersions || []).join(', ') || 'none'], ['Outbox', d.outboxBacklog], ['Processing', d.processingReceipts]]);
  },
};

document.querySelector('#signout').addEventListener('click', async () => {
  await post('/ops/session/end');
  location.assign('/cdn-cgi/access/logout');
});

(async () => {
  const me = await request('/ops/me');
  const perms = new Set(me ? me.permissions : []);
  document.querySelectorAll('nav button').forEach(button => {
    button.hidden = !perms.has(button.dataset.perm);
    button.addEventListener('click', () => {
      document.querySelectorAll('nav button').forEach(item => item.setAttribute('aria-current', item === button ? 'true' : 'false'));
      screens[button.dataset.view]();
    });
  });
  if (me) screens.overview();
})();
