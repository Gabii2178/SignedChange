// Branded SignedChange email templates. Each renders { subject, html, text }.
// Rules: every user-supplied value is HTML-escaped; agreement text is never put in mail;
// links are built only from the configured environment origin (env.SITE_ORIGIN), never hardcoded.
const BRAND = { navy: '#0b2e4f', blue: '#0f4c81', bg: '#eef3f8', muted: '#5b6b7c', foot: '#8494a5' };
const SUPPORT = 'support@signedchange.com';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plain = (s, n = 120) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const TOKEN = /^[\w-]{16,128}$/;
const DOC_ID = /^[\w-]{6,64}$/;
const LOCAL = new Set(['localhost', '127.0.0.1', 'w']);
const PROD_HOSTS = new Set(['signedchange.com', 'www.signedchange.com']);

// The environment origin for links. Returns '' when it is missing or does not match the deployment.
export function mailOrigin(env) {
  let u;
  try { u = new URL(String((env && env.SITE_ORIGIN) || '')); } catch { return ''; }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && LOCAL.has(u.hostname))) return '';
  if (u.username || u.password) return '';
  const name = String((env && (env.ENVIRONMENT || env.SC_ENV)) || '').trim().toLowerCase();
  if (name === 'preview' && PROD_HOSTS.has(u.hostname)) return '';
  if ((name === 'production' || name === 'prod') && (u.hostname.endsWith('.workers.dev') || /preview/.test(u.hostname))) return '';
  return u.origin;
}
export function signLink(origin, docId, token) {
  if (!origin || !DOC_ID.test(docId || '') || !TOKEN.test(token || '')) return '';
  return origin + '/sign.html#d=' + docId + '&t=' + token;
}
function accountLink(origin, kind, token) {
  if (!origin || !TOKEN.test(token || '')) return '';
  return origin + '/app.html#' + kind + '=' + encodeURIComponent(token);
}
function viewLink(origin, docId, viewKey) {
  if (!origin || !DOC_ID.test(docId || '') || !TOKEN.test(viewKey || '')) return '';
  return origin + '/sign.html#d=' + docId + '&v=' + viewKey;
}

const FOOT = { en: 'Questions? Reply or write to', fr: 'Des questions ? Répondez ou écrivez à' };
// Phase G: the "copy this link" fallback line was English in French mail. Wording is on the FR review list (V2_PHASE_G_FR_EMAIL_REVIEW.md).
const COPY = { en: 'If the button does not work, copy this link:', fr: 'Si le bouton ne fonctionne pas, copiez ce lien :' };
function layout({ origin, heading, paras, cta, note, why, lang }) {
  const host = origin.replace(/^https?:\/\//, '');
  const p = paras.map(x => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55">${esc(x)}</p>`).join('');
  const button = cta ? `<p style="text-align:center;margin:6px 0 22px"><a href="${esc(cta.url)}" style="display:inline-block;background:${BRAND.blue};color:#fff;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:9px">${esc(cta.label)}</a></p><p style="margin:0 0 16px;font-size:12px;color:${BRAND.muted};word-break:break-all">${esc(COPY[lang] || COPY.en)} ${esc(cta.url)}</p>` : '';
  const small = note ? `<p style="margin:0;font-size:13px;color:${BRAND.muted};line-height:1.5">${esc(note)}</p>` : '';
  return `<!doctype html><html lang="${lang === 'fr' ? 'fr' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(heading)}</title></head><body style="margin:0;background:${BRAND.bg};font-family:Arial,Helvetica,sans-serif;color:#1a2b3c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden">
<tr><td style="background:${BRAND.navy};padding:22px 28px;color:#fff;font-size:20px;font-weight:800">SignedChange</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 14px;font-size:22px;color:${BRAND.navy}">${esc(heading)}</h1>${p}${button}${small}</td></tr>
<tr><td style="background:#f6f9fc;padding:14px 28px;font-size:12px;color:${BRAND.foot};text-align:center">SignedChange &middot; <a href="${esc(origin)}" style="color:${BRAND.foot}">${esc(host)}</a> &middot; ${esc(FOOT[lang] || FOOT.en)} <a href="mailto:${SUPPORT}" style="color:${BRAND.foot}">${SUPPORT}</a><br>${esc(why)}</td></tr>
</table></td></tr></table></body></html>`;
}
function textOf({ origin, heading, paras, cta, note, why, lang }) {
  return [heading, '', ...paras.flatMap(x => [x, '']), ...(cta ? [cta.label + ':', cta.url, ''] : []), ...(note ? [note, ''] : []), '--', 'SignedChange · ' + origin, (FOOT[lang] || FOOT.en) + ' ' + SUPPORT, why, ''].join('\n');
}

// Each definition: (data, origin) => { subject, heading, paras, cta?, note?, why } or { error }.
const T = {
  'account.verify': (d, o) => { const url = accountLink(o, 'verify', d.token); if (!url) return { error: 'bad-link' };
    return { subject: 'Confirm your SignedChange email', heading: 'Confirm your email', paras: ['Confirm this address to finish setting up your SignedChange account.'], cta: { label: 'Confirm email', url }, note: 'This link expires in 24 hours and works once. If you did not create an account, ignore this email.', why: 'You received this because this address was used to create a SignedChange account.' }; },
  'account.reset': (d, o) => { const url = accountLink(o, 'reset', d.token); if (!url) return { error: 'bad-link' };
    return { subject: 'Reset your SignedChange password', heading: 'Reset your password', paras: ['Someone asked to reset the password for this SignedChange account.'], cta: { label: 'Choose a new password', url }, note: 'This link expires in 1 hour and works once. Choosing a new password signs out other sessions. If you did not ask for this, ignore this email; your password is unchanged.', why: 'You received this because a password reset was requested for this address.' }; },
  'account.password-changed': (d, o) => ({ subject: 'Your SignedChange password was changed', heading: 'Password changed', paras: ['The password for your SignedChange account was just changed and other sessions were signed out.'], cta: { label: 'Open SignedChange', url: o + '/app.html' }, note: 'If you did not do this, reset your password now and reply to this email.', why: 'Security notice for your SignedChange account.' }),
  'invite.sign': (d, o) => { const url = signLink(o, d.docId, d.token); if (!url) return { error: 'bad-link' }; const who = plain(d.sender, 120) || 'Someone', title = plain(d.title, 80) || 'an agreement';
    return { subject: 'Please sign: ' + title, heading: 'You have a document to review and sign', paras: [who + ' asked you to review and sign "' + title + '" on SignedChange.', 'You do not need an account. The link opens only this agreement; it does not open the sender\'s account. The agreement text is on the page, not in this email.'], cta: { label: 'Review and sign', url }, note: 'This private link works for this agreement only and expires' + (d.expires ? ' on ' + plain(d.expires, 40) : ' in 14 days') + '. Do not forward it.', why: 'You received this because ' + who + ' entered this address as the other party.' }; },
  'invite.reminder': (d, o) => { const url = signLink(o, d.docId, d.token); if (!url) return { error: 'bad-link' }; const who = plain(d.sender, 120) || 'Someone', title = plain(d.title, 80) || 'an agreement';
    return { subject: 'Reminder: please sign ' + title, heading: 'A document is still waiting for you', paras: [who + ' is still waiting for your signature on "' + title + '".', 'No account is needed.'], cta: { label: 'Review and sign', url }, note: 'This private link expires' + (d.expires ? ' on ' + plain(d.expires, 40) : ' soon') + '. Do not forward it.', why: 'You received this because ' + who + ' sent you a signing link earlier.' }; },
  'doc.viewed': (d, o) => ({ subject: 'Opened: ' + (plain(d.title, 80) || 'your document'), heading: 'Your document was opened', paras: [(plain(d.recipient, 120) || 'The other party') + ' opened "' + (plain(d.title, 80) || 'your document') + '".'], cta: { label: 'Open SignedChange', url: o + '/app.html' }, why: 'You received this because you sent this document with SignedChange.' }),
  'doc.signed': (d, o) => ({ subject: 'Signed: ' + (plain(d.title, 80) || 'your document'), heading: 'Your document was signed', paras: [(plain(d.recipient, 120) || 'The other party') + ' signed "' + (plain(d.title, 80) || 'your document') + '".'], cta: { label: 'Open SignedChange', url: o + '/app.html' }, why: 'You received this because you sent this document with SignedChange.' }),
  'doc.declined': (d, o) => ({ subject: 'Declined: ' + (plain(d.title, 80) || 'your document'), heading: 'Your document was declined', paras: [(plain(d.recipient, 120) || 'The other party') + ' declined "' + (plain(d.title, 80) || 'your document') + '". You can send a revised version.'], cta: { label: 'Open SignedChange', url: o + '/app.html' }, why: 'You received this because you sent this document with SignedChange.' }),
  'doc.counterproposal': (d, o) => ({ subject: 'Change proposed: ' + (plain(d.title, 80) || 'your document'), heading: 'A change was proposed', paras: [(plain(d.recipient, 120) || 'The other party') + ' proposed a new version of "' + (plain(d.title, 80) || 'your document') + '". Review and approve it before they can sign.'], cta: { label: 'Review the change', url: o + '/app.html' }, why: 'You received this because you sent this document with SignedChange.' }),
  'doc.completed': (d, o) => { const url = viewLink(o, d.docId, d.viewKey); if (!url) return { error: 'bad-link' };
    return { subject: 'Completed: ' + (plain(d.title, 80) || 'your agreement'), heading: 'Agreement completed', paras: ['"' + (plain(d.title, 80) || 'The agreement') + '" has been signed by both parties.'], cta: { label: 'View the signed agreement', url }, note: 'Keep this link private. It opens a read-only copy.', why: 'You received this because you are a party to this agreement.' }; },
  'doc.cancelled': (d, o) => ({ subject: 'Cancelled: ' + (plain(d.title, 80) || 'a document'), heading: 'The sender cancelled this document', paras: [(plain(d.sender, 120) || 'The sender') + ' cancelled "' + (plain(d.title, 80) || 'a document') + '". The signing link no longer works. Nothing else is needed from you.'], why: 'You received this because you were invited to sign this document.' }),
  'doc.expiring': (d, o) => ({ subject: 'Expiring soon: ' + (plain(d.title, 80) || 'your document'), heading: 'A signing link expires soon', paras: ['The signing link for "' + (plain(d.title, 80) || 'your document') + '" expires' + (d.expires ? ' on ' + plain(d.expires, 40) : ' soon') + ' and it has not been signed yet.'], cta: { label: 'Open SignedChange', url: o + '/app.html' }, why: 'You received this because you sent this document with SignedChange.' }),
};
// French transactional templates (R6). Same ids, same link rules, same escaping. The agreement text
// is never put in mail in either language. A user-chosen language of "fr" selects these; anything
// else falls back to English.
const ON = (d, w) => d.expires ? ' le ' + plain(d.expires, 40) : w;
const T_FR = {
  'account.verify': (d, o) => { const url = accountLink(o, 'verify', d.token); if (!url) return { error: 'bad-link' };
    return { subject: 'Confirmez votre adresse e-mail SignedChange', heading: 'Confirmez votre adresse e-mail', paras: ['Confirmez cette adresse pour terminer la création de votre compte SignedChange.'], cta: { label: 'Confirmer l’adresse', url }, note: 'Ce lien expire dans 24 heures et ne fonctionne qu’une fois. Si vous n’avez pas créé de compte, ignorez cet e-mail.', why: 'Vous recevez ce message parce que cette adresse a servi à créer un compte SignedChange.' }; },
  'account.reset': (d, o) => { const url = accountLink(o, 'reset', d.token); if (!url) return { error: 'bad-link' };
    return { subject: 'Réinitialisez votre mot de passe SignedChange', heading: 'Réinitialisez votre mot de passe', paras: ['Quelqu’un a demandé la réinitialisation du mot de passe de ce compte SignedChange.'], cta: { label: 'Choisir un nouveau mot de passe', url }, note: 'Ce lien expire dans 1 heure et ne fonctionne qu’une fois. Choisir un nouveau mot de passe déconnecte les autres sessions. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail ; votre mot de passe reste inchangé.', why: 'Vous recevez ce message parce qu’une réinitialisation du mot de passe a été demandée pour cette adresse.' }; },
  'account.password-changed': (d, o) => ({ subject: 'Votre mot de passe SignedChange a été modifié', heading: 'Mot de passe modifié', paras: ['Le mot de passe de votre compte SignedChange vient d’être modifié et les autres sessions ont été déconnectées.'], cta: { label: 'Ouvrir SignedChange', url: o + '/app.html' }, note: 'Si vous n’êtes pas à l’origine de ce changement, réinitialisez votre mot de passe maintenant et répondez à cet e-mail.', why: 'Avis de sécurité pour votre compte SignedChange.' }),
  'invite.sign': (d, o) => { const url = signLink(o, d.docId, d.token); if (!url) return { error: 'bad-link' }; const who = plain(d.sender, 120) || 'Quelqu’un', title = plain(d.title, 80) || 'un accord';
    return { subject: 'À signer : ' + title, heading: 'Un document vous attend pour relecture et signature', paras: [who + ' vous demande de relire et de signer « ' + title + ' » sur SignedChange.', 'Aucun compte n’est nécessaire. Le lien n’ouvre que cet accord ; il n’ouvre pas le compte de l’expéditeur. Le texte de l’accord se trouve sur la page, pas dans cet e-mail.'], cta: { label: 'Relire et signer', url }, note: 'Ce lien privé ne fonctionne que pour cet accord et expire' + ON(d, ' dans 14 jours') + '. Ne le transférez pas.', why: 'Vous recevez ce message parce que ' + who + ' a indiqué cette adresse pour l’autre partie.' }; },
  'invite.reminder': (d, o) => { const url = signLink(o, d.docId, d.token); if (!url) return { error: 'bad-link' }; const who = plain(d.sender, 120) || 'Quelqu’un', title = plain(d.title, 80) || 'un accord';
    return { subject: 'Rappel : merci de signer ' + title, heading: 'Un document vous attend toujours', paras: [who + ' attend toujours votre signature sur « ' + title + ' ».', 'Aucun compte n’est nécessaire.'], cta: { label: 'Relire et signer', url }, note: 'Ce lien privé expire' + ON(d, ' bientôt') + '. Ne le transférez pas.', why: 'Vous recevez ce message parce que ' + who + ' vous a déjà envoyé un lien de signature.' }; },
  'doc.viewed': (d, o) => ({ subject: 'Ouvert : ' + (plain(d.title, 80) || 'votre document'), heading: 'Votre document a été ouvert', paras: [(plain(d.recipient, 120) || 'L’autre partie') + ' a ouvert « ' + (plain(d.title, 80) || 'votre document') + ' ».'], cta: { label: 'Ouvrir SignedChange', url: o + '/app.html' }, why: 'Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.' }),
  'doc.signed': (d, o) => ({ subject: 'Signé : ' + (plain(d.title, 80) || 'votre document'), heading: 'Votre document a été signé', paras: [(plain(d.recipient, 120) || 'L’autre partie') + ' a signé « ' + (plain(d.title, 80) || 'votre document') + ' ».'], cta: { label: 'Ouvrir SignedChange', url: o + '/app.html' }, why: 'Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.' }),
  'doc.declined': (d, o) => ({ subject: 'Refusé : ' + (plain(d.title, 80) || 'votre document'), heading: 'Votre document a été refusé', paras: [(plain(d.recipient, 120) || 'L’autre partie') + ' a refusé « ' + (plain(d.title, 80) || 'votre document') + ' ». Vous pouvez envoyer une version révisée.'], cta: { label: 'Ouvrir SignedChange', url: o + '/app.html' }, why: 'Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.' }),
  'doc.counterproposal': (d, o) => ({ subject: 'Modification proposée : ' + (plain(d.title, 80) || 'votre document'), heading: 'Une modification a été proposée', paras: [(plain(d.recipient, 120) || 'L’autre partie') + ' a proposé une nouvelle version de « ' + (plain(d.title, 80) || 'votre document') + ' ». Relisez-la et approuvez-la avant qu’elle puisse être signée.'], cta: { label: 'Relire la modification', url: o + '/app.html' }, why: 'Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.' }),
  'doc.completed': (d, o) => { const url = viewLink(o, d.docId, d.viewKey); if (!url) return { error: 'bad-link' };
    return { subject: 'Terminé : ' + (plain(d.title, 80) || 'votre accord'), heading: 'Accord terminé', paras: ['« ' + (plain(d.title, 80) || 'L’accord') + ' » a été signé par les deux parties.'], cta: { label: 'Voir l’accord signé', url }, note: 'Gardez ce lien privé. Il ouvre une copie en lecture seule.', why: 'Vous recevez ce message parce que vous êtes partie à cet accord.' }; },
  'doc.cancelled': (d, o) => ({ subject: 'Annulé : ' + (plain(d.title, 80) || 'un document'), heading: 'L’expéditeur a annulé ce document', paras: [(plain(d.sender, 120) || 'L’expéditeur') + ' a annulé « ' + (plain(d.title, 80) || 'un document') + ' ». Le lien de signature ne fonctionne plus. Vous n’avez rien d’autre à faire.'], why: 'Vous recevez ce message parce que vous avez été invité à signer ce document.' }),
  'doc.expiring': (d, o) => ({ subject: 'Expire bientôt : ' + (plain(d.title, 80) || 'votre document'), heading: 'Un lien de signature expire bientôt', paras: ['Le lien de signature de « ' + (plain(d.title, 80) || 'votre document') + ' » expire' + ON(d, ' bientôt') + ' et le document n’a pas encore été signé.'], cta: { label: 'Ouvrir SignedChange', url: o + '/app.html' }, why: 'Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.' }),
};
export const TEMPLATE_IDS = Object.freeze(Object.keys(T));
export const TEMPLATE_IDS_FR = Object.freeze(Object.keys(T_FR));
export const LANGS = Object.freeze(['en', 'fr']);

export function renderTemplate(id, data, env, opts = {}) {
  const lang = opts && opts.lang === 'fr' ? 'fr' : 'en';
  const def = (lang === 'fr' ? T_FR : T)[id];
  if (!def) return { ok: false, error: 'unknown-template' };
  const origin = mailOrigin(env);
  if (!origin) return { ok: false, error: 'no-origin' };
  const spec = def(data || {}, origin);
  if (spec.error) return { ok: false, error: spec.error };
  const view = { ...spec, origin, lang };
  return { ok: true, id, lang, subject: spec.subject, html: layout(view), text: textOf(view) };
}
