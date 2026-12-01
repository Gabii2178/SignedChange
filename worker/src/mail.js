// Invitation delivery through the single mail adapter (email-adapter.js) and branded templates.
// Same transports and rules as every other SignedChange email: fake only on a local test host,
// Resend only with RESEND_API_KEY and MAIL_SEND_ENABLED="true". The raw signing token is placed
// only in the link sent to the recipient; it is never stored in a mail record or returned.
import { sendMail, recipientOk } from './email-adapter.js';
import { renderTemplate, mailOrigin, signLink } from './email-templates.js';
export function emailOk(value) {
  return recipientOk(String(value || '').trim());
}
// Kept for callers/tests that want the plain message. Uses the invitation template wording.
export function invitationMessage({ title, sender, link }) {
  const name = String(title || 'an agreement').slice(0, 80);
  const who = String(sender || 'Someone').slice(0, 120);
  const url = String(link || '');
  return {
    subject: 'Please sign: ' + name,
    text: who + ' asked you to review and sign "' + name + '" on SignedChange.\n\nOpen this private link:\n' + url + '\n\nYou do not need an account. The link is only for that agreement. It does not open their account. The agreement text is on the page, not in this message.\n',
  };
}
export function invitationLink(env, docId, token) {
  return signLink(mailOrigin(env), docId, token);
}
// message: { to, docId, token, title, sender, expires, eventId }
export async function deliverInvitation(env, message, req) {
  const r = renderTemplate('invite.sign', { docId: message.docId, token: message.token, title: message.title, sender: message.sender, expires: message.expires }, env, { lang: message.lang === 'fr' ? 'fr' : 'en' });
  if (!r.ok) return { ok: false, transport: 'none', error: r.error };
  return sendMail(env, {
    to: message.to, subject: r.subject, html: r.html, text: r.text, kind: 'invite.sign',
    idempotencyKey: 'invite:' + message.docId + ':' + message.eventId + ':' + (message.tokenHash || ''),
    fakeKey: 'mail:' + message.docId + ':' + message.eventId,
    fakeRecord: { docId: message.docId, template: 'invite.sign' },
  }, { req });
}

// R6 status notifications to the agreement owner (doc.signed, doc.declined). Sent only to the owner
// account's VERIFIED email address; nothing is sent for bearer-key-only accounts. Same adapter and the
// same gate (fake only on a local test host; real only with RESEND_API_KEY and MAIL_SEND_ENABLED="true").
// One notice per agreement and event (idempotency key), so a double submit cannot send twice.
export const OWNER_EVENTS = Object.freeze(['doc.signed', 'doc.declined']);
export async function deliverOwnerNotice(env, { event, to, docId, title, recipient, lang }, req) {
  if (!OWNER_EVENTS.includes(event)) return { ok: false, transport: 'none', error: 'unknown-event' };
  const r = renderTemplate(event, { title, recipient }, env, { lang: lang === 'fr' ? 'fr' : 'en' });
  if (!r.ok) return { ok: false, transport: 'none', error: r.error };
  return sendMail(env, {
    to, subject: r.subject, html: r.html, text: r.text, kind: event,
    idempotencyKey: event + ':' + docId,
    fakeKey: 'mail:' + docId + ':' + event,
    fakeRecord: { docId, template: event, lang: r.lang },
  }, { req });
}
