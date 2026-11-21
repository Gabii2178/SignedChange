// Invitation delivery. The live welcome mail in email.js uses Brevo and is not this path.
// Tests set MAIL_TRANSPORT to "fake". No network call is made in that mode.
// A real provider is not configured here and is not called.
const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[a-z]{2,24}$/i;
export function emailOk(value) {
  return EMAIL.test(String(value || '').trim());
}
export function invitationMessage({ title, sender, link }) {
  const name = String(title || 'an agreement').slice(0, 80);
  const who = String(sender || 'Someone').slice(0, 120);
  const url = String(link || '');
  return {
    subject: 'Please sign: ' + name,
    text: who + ' asked you to review and sign "' + name + '" on SignedChange.\n\nOpen this private link:\n' + url + '\n\nThe link is only for that agreement. It does not open their account. The agreement text is on the page, not in this message.\n',
  };
}
export async function deliverInvitation(env, message) {
  if (!env || env.MAIL_TRANSPORT !== 'fake') return { ok: false, transport: 'none', error: 'not-configured' };
  if (env.MAIL_FAIL === '1') return { ok: false, transport: 'fake', error: 'delivery-failed' };
  const record = { to: message.to, subject: message.subject, docId: message.docId, at: new Date().toISOString() };
  await env.PAYMENTS.put('mail:' + message.docId + ':' + message.eventId, JSON.stringify(record), { expirationTtl: 86400 });
  return { ok: true, transport: 'fake' };
}
