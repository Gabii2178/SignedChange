const MONEY = new Set(['price', 'currency', 'priceDir', 'taxRate', 'origAmount']);
const SCHEDULE = new Set(['newDate', 'daysAdded', 'date', 'contractDate']);
function flat(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(row => ((row && row.d) || '') + ' ' + ((row && row.a) || '')).join('\n').trim();
  return String(value).trim();
}
export function compareFields(before, after) {
  const left = before || {};
  const right = after || {};
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
  const changes = [];
  for (const field of keys) {
    const from = flat(left[field]);
    const to = flat(right[field]);
    if (from === to) continue;
    const kind = !from ? 'added' : !to ? 'removed' : 'changed';
    changes.push({ field, kind, from, to, money: MONEY.has(field), schedule: SCHEDULE.has(field) });
  }
  return changes;
}
