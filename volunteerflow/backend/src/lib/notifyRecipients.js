'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_RECIPIENTS = 20;

/**
 * Normalize a raw notify-emails input into a clean list.
 * Trims, lowercases, dedupes, drops blanks, caps at 20.
 * Blank entries are ignored silently; non-blank non-email values set hadInvalid.
 *
 * @param {unknown} input
 * @returns {{ emails: string[], hadInvalid: boolean }}
 */
function normalizeNotifyEmails(input) {
  if (!Array.isArray(input)) return { emails: [], hadInvalid: false };
  const seen = new Set();
  const emails = [];
  let hadInvalid = false;
  for (const raw of input) {
    if (typeof raw !== 'string') { hadInvalid = true; continue; }
    const v = raw.trim().toLowerCase();
    if (!v) continue;
    if (!EMAIL_RE.test(v)) { hadInvalid = true; continue; }
    if (seen.has(v)) continue;
    seen.add(v);
    emails.push(v);
  }
  return { emails: emails.slice(0, MAX_RECIPIENTS), hadInvalid };
}

/**
 * Resolve who to notify: the form list if non-empty, else the org owner.
 *
 * @param {string[]} notifyEmails  already-normalized list
 * @param {string|null|undefined} ownerEmail
 * @returns {string[]}
 */
function resolveNotifyRecipients(notifyEmails, ownerEmail) {
  if (Array.isArray(notifyEmails) && notifyEmails.length) return notifyEmails;
  if (ownerEmail && typeof ownerEmail === 'string') return [ownerEmail];
  return [];
}

module.exports = { normalizeNotifyEmails, resolveNotifyRecipients, MAX_RECIPIENTS };
