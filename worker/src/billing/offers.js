const MONEY = /^\d{1,12}\.\d{2}$/;

export const OFFERS = Object.freeze({
  'pro-monthly': Object.freeze({
    schema: 1, code: 'pro-monthly', amount: '5.00', currency: 'USD', period: 'month',
    reference: Object.freeze({ amount: '9.00', currency: 'USD', treatment: 'crossed-out', charged: false, historicalTransaction: false }),
  }),
  'pro-yearly': Object.freeze({
    schema: 1, code: 'pro-yearly', amount: '49.00', currency: 'USD', period: 'year',
    reference: Object.freeze({ amount: '60.00', currency: 'USD', treatment: 'crossed-out', charged: false, historicalTransaction: false }),
  }),
});

export function getOffer(code) {
  return OFFERS[code] || null;
}

export function chargeCents(code) {
  const offer = getOffer(code);
  return offer ? toCents(offer.amount) : null;
}

export function invitedSignerNeedsPro() {
  return false;
}

export function moneyOk(value) {
  return typeof value === 'string' && MONEY.test(value);
}

export function toCents(value) {
  if (!moneyOk(value)) return null;
  return Number(value.slice(0, -3)) * 100 + Number(value.slice(-2));
}

export function fromCents(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return sign + whole + '.' + frac;
}

export function addMoney(a, b) {
  const left = toCents(a);
  const right = toCents(b);
  if (left == null || right == null) return null;
  return fromCents(left + right);
}

export function subMoney(a, b) {
  const left = toCents(a);
  const right = toCents(b);
  if (left == null || right == null) return null;
  return fromCents(left - right);
}

export function cmpMoney(a, b) {
  const left = toCents(a);
  const right = toCents(b);
  if (left == null || right == null) return null;
  return left === right ? 0 : left < right ? -1 : 1;
}
