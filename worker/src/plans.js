// Subscription plans: Pro Monthly and Pro Yearly. No imports, so it can be tested with plain Node.
//   SUB_PLAN_ID          monthly PayPal plan id(s), comma-separated (current first, older ones after so old subscribers keep working)
//   SUB_PLAN_ID_YEARLY   yearly PayPal plan id(s), comma-separated
//   SUB_PRICE / YEAR_PRICE   current prices, e.g. "5.00" and "49.00"
//   SUB_PRICE_OLD        older monthly prices that are still honoured, comma-separated, e.g. "9.00"
const DAY = 86400e3;
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

// How long Pro stays on after the next billing date PayPal reports, per plan.
export const PLAN = {
  monthly: { label: 'Pro Monthly', maxAhead: 40 * DAY, ipnDays: 32, ipnPeriod: '1 M' },
  yearly: { label: 'Pro Yearly', maxAhead: 400 * DAY, ipnDays: 370, ipnPeriod: '1 Y' },
};

// 'monthly' | 'yearly' | null for a PayPal plan id.
export function planOf(env, planId) {
  const id = String(planId || '');
  if (!id) return null;
  if (list(env.SUB_PLAN_ID_YEARLY).includes(id)) return 'yearly';
  if (list(env.SUB_PLAN_ID).includes(id)) return 'monthly';
  return null;
}

const monthlyPrices = env => [env.SUB_PRICE, ...list(env.SUB_PRICE_OLD)].filter(Boolean);

// Which plan a PayPal payment amount belongs to (null if it matches neither price).
export function planByAmount(env, amount) {
  const a = String(amount || '');
  if (!a) return null;
  if (env.YEAR_PRICE && a === env.YEAR_PRICE) return 'yearly';
  if (monthlyPrices(env).includes(a)) return 'monthly';
  return null;
}

// Which plan an old-style PayPal subscription signup (amount3 + period3) belongs to.
export function planBySignup(env, amount3, period3) {
  const plan = planByAmount(env, amount3);
  return plan && PLAN[plan].ipnPeriod === period3 ? plan : null;
}
