// Plain-Node test (no packages needed): node test/plans.mjs
import { readFileSync } from 'node:fs';
// package.json says "commonjs" for plain Node (the Worker bundler doesn't care), so load plans.js as an ES module explicitly.
const src = readFileSync(new URL('../src/plans.js', import.meta.url), 'utf8');
const { planOf, planByAmount, planBySignup, PLAN } = await import('data:text/javascript,' + encodeURIComponent(src));
const env = { SUB_PLAN_ID: 'P-NEWMONTHLY,P-OLDNINE', SUB_PLAN_ID_YEARLY: 'P-YEARLY', SUB_PRICE: '5.00', YEAR_PRICE: '49.00', SUB_PRICE_OLD: '9.00' };
let bad = 0;
const t = (name, ok) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name); };
t('new monthly plan id -> monthly', planOf(env, 'P-NEWMONTHLY') === 'monthly');
t('old $9 plan id still monthly', planOf(env, 'P-OLDNINE') === 'monthly');
t('yearly plan id -> yearly', planOf(env, 'P-YEARLY') === 'yearly');
t('unknown plan id rejected', planOf(env, 'P-EVIL') === null);
t('empty plan id rejected', planOf(env, '') === null && planOf(env, undefined) === null);
t('$5.00 -> monthly', planByAmount(env, '5.00') === 'monthly');
t('$9.00 (old price) -> monthly', planByAmount(env, '9.00') === 'monthly');
t('$49.00 -> yearly', planByAmount(env, '49.00') === 'yearly');
t('$1.00 rejected', planByAmount(env, '1.00') === null);
t('signup $5 / 1 M -> monthly', planBySignup(env, '5.00', '1 M') === 'monthly');
t('signup $49 / 1 Y -> yearly', planBySignup(env, '49.00', '1 Y') === 'yearly');
t('signup $49 / 1 M rejected (wrong period)', planBySignup(env, '49.00', '1 M') === null);
t('signup $5 / 1 Y rejected (wrong period)', planBySignup(env, '5.00', '1 Y') === null);
t('yearly Pro window is longer than monthly', PLAN.yearly.maxAhead > 360 * 86400e3 && PLAN.monthly.maxAhead < 60 * 86400e3);
const noYear = { SUB_PLAN_ID: 'P-M', SUB_PRICE: '5.00' };
t('no yearly configured: $49 rejected, yearly plan unknown', planByAmount(noYear, '49.00') === null && planOf(noYear, 'P-Y') === null);
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
