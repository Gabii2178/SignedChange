// Notification event map: which lifecycle event produces which email template, for whom,
// and whether it should appear in the (designed, not yet built) in-app notification centre.
// "wired" = the event currently reaches the mail adapter in code on this branch (integration tree, t318u).
// Every template exists in English and French (email-templates.js T / T_FR); "lang" says how the language is chosen.
// Sending stays gated off: fake only on a local test host; real only with RESEND_API_KEY + MAIL_SEND_ENABLED="true".
// Sender identity for every event: SignedChange <support@signedchange.com> (reply-to support@signedchange.com).
// The forwarding destination of support@signedchange.com is configured outside this code and is not changed.
export const NOTIFICATION_EVENTS = Object.freeze({
  'account.registered':       { template: 'account.verify',          to: 'account',   inApp: false, wired: true,  lang: 'request body lang (app UI language)', owner: 'accounts.js register / login (unverified) -> deliver()' },
  'account.reset-requested':  { template: 'account.reset',           to: 'account',   inApp: false, wired: true,  lang: 'request body lang (app UI language)', owner: 'accounts.js forgot -> deliver()' },
  'account.password-changed': { template: 'account.password-changed', to: 'account',  inApp: true,  wired: false, owner: 'SC Gatekeeper (accounts.js)' },
  'doc.invite-sent':          { template: 'invite.sign',             to: 'recipient', inApp: true,  wired: true,  lang: 'agreement fields.lang', owner: 'mail.js deliverInvitation <- docs.js inviteDoc' },
  'doc.invite-reminder':      { template: 'invite.reminder',         to: 'recipient', inApp: false, wired: false, owner: 'needs a scheduled trigger' },
  'doc.viewed':               { template: 'doc.viewed',              to: 'owner',     inApp: true,  wired: false, owner: 'docs.js getForSigning' },
  'doc.signed':               { template: 'doc.signed',              to: 'owner (verified account email only)', inApp: true, wired: true, lang: 'agreement fields.lang', owner: 'docs.js signDoc -> notifyOwner -> mail.js deliverOwnerNotice' },
  'doc.declined':             { template: 'doc.declined',            to: 'owner (verified account email only)', inApp: true, wired: true, lang: 'agreement fields.lang', owner: 'docs.js declineDoc -> notifyOwner -> mail.js deliverOwnerNotice' },
  'doc.counterproposal':      { template: 'doc.counterproposal',     to: 'owner',     inApp: true,  wired: false, owner: 'docs.js counterDoc' },
  'doc.completed':            { template: 'doc.completed',           to: 'both',      inApp: true,  wired: false, owner: 'docs.js acceptDoc / signDoc' },
  'doc.cancelled':            { template: 'doc.cancelled',           to: 'recipient', inApp: true,  wired: false, owner: 'docs.js cancelDoc' },
  'doc.expiring':             { template: 'doc.expiring',            to: 'owner',     inApp: true,  wired: false, owner: 'needs a scheduled trigger' },
});
