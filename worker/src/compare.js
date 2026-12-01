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

// R12 rendered side-by-side comparison. Read-only: built from the stored field snapshots of two
// existing versions (lifecycle history). It never writes, never touches signatures, and never
// changes a signed record. Rows follow the agreement sheet order, one row per section, so the two
// versions can be read next to each other with changed sections marked.
export const SHEET_ORDER = ['title', 'biz', 'bizCo', 'bizRole', 'contact', 'client', 'clientCo', 'clientRole', 'clientContact', 'job', 'contractDate', 'date',
  'desc', 'lines', 'priceDir', 'price', 'origAmount', 'taxRate', 'currency', 'newDate', 'daysAdded', 'payTerms', 'payCustom', 'payMethod'];
const LABELS = {
  en: { title: 'Title', biz: 'From', bizCo: 'From (company)', bizRole: 'From (role)', contact: 'From (contact)', client: 'Other party', clientCo: 'Other party (company)', clientRole: 'Other party (role)', clientContact: 'Other party (contact)', job: 'Job / contract', contractDate: 'Original agreement date', date: 'Date', desc: 'Change', lines: 'Price lines', priceDir: 'Price change', price: 'Amount', origAmount: 'Original amount', taxRate: 'Tax rate', currency: 'Currency', newDate: 'New completion date', daysAdded: 'Days added', payTerms: 'Payment terms', payCustom: 'Payment terms (custom)', payMethod: 'Payment method' },
  fr: { title: 'Titre', biz: 'De', bizCo: 'De (entreprise)', bizRole: 'De (fonction)', contact: 'De (contact)', client: 'Autre partie', clientCo: 'Autre partie (entreprise)', clientRole: 'Autre partie (fonction)', clientContact: 'Autre partie (contact)', job: 'Travail / contrat', contractDate: 'Date de l’accord initial', date: 'Date', desc: 'Modification', lines: 'Lignes de prix', priceDir: 'Variation du prix', price: 'Montant', origAmount: 'Montant initial', taxRate: 'Taux de taxe', currency: 'Devise', newDate: 'Nouvelle date de fin', daysAdded: 'Jours ajoutés', payTerms: 'Conditions de paiement', payCustom: 'Conditions de paiement (personnalisées)', payMethod: 'Moyen de paiement' },
};
export function sideBySide(before, after, lang = 'en') {
  const left = before || {}, right = after || {};
  const L = LABELS[lang === 'fr' ? 'fr' : 'en'];
  const extra = [...new Set([...Object.keys(left), ...Object.keys(right)])].filter(k => !SHEET_ORDER.includes(k) && k !== 'lang').sort();
  const rows = [];
  for (const field of [...SHEET_ORDER, ...extra]) {
    const from = flat(left[field]), to = flat(right[field]);
    if (!from && !to) continue;
    rows.push({ field, label: L[field] || field, left: from, right: to, kind: from === to ? 'same' : !from ? 'added' : !to ? 'removed' : 'changed', money: MONEY.has(field), schedule: SCHEDULE.has(field) });
  }
  return rows;
}
