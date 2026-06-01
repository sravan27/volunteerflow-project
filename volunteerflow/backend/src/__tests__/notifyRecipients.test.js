'use strict';
const { normalizeNotifyEmails, resolveNotifyRecipients } = require('../lib/notifyRecipients');

describe('normalizeNotifyEmails', () => {
  test('returns empty + no invalid for empty/undefined input', () => {
    expect(normalizeNotifyEmails(undefined)).toEqual({ emails: [], hadInvalid: false });
    expect(normalizeNotifyEmails([])).toEqual({ emails: [], hadInvalid: false });
    expect(normalizeNotifyEmails('not-an-array')).toEqual({ emails: [], hadInvalid: false });
  });

  test('trims, lowercases, and dedupes valid emails', () => {
    const out = normalizeNotifyEmails(['  Admin@Example.com ', 'admin@example.com', 'b@x.org']);
    expect(out.emails).toEqual(['admin@example.com', 'b@x.org']);
    expect(out.hadInvalid).toBe(false);
  });

  test('drops blank entries without flagging invalid', () => {
    const out = normalizeNotifyEmails(['a@b.com', '   ', '']);
    expect(out.emails).toEqual(['a@b.com']);
    expect(out.hadInvalid).toBe(false);
  });

  test('flags hadInvalid when a non-blank value is not email-shaped', () => {
    const out = normalizeNotifyEmails(['a@b.com', 'nope']);
    expect(out.emails).toEqual(['a@b.com']);
    expect(out.hadInvalid).toBe(true);
  });

  test('ignores non-string entries as invalid', () => {
    const out = normalizeNotifyEmails(['a@b.com', 123, null]);
    expect(out.emails).toEqual(['a@b.com']);
    expect(out.hadInvalid).toBe(true);
  });

  test('caps the list at 20 entries', () => {
    const many = Array.from({ length: 25 }, (_, i) => `u${i}@x.com`);
    const out = normalizeNotifyEmails(many);
    expect(out.emails).toHaveLength(20);
  });
});

describe('resolveNotifyRecipients', () => {
  test('uses the form list when non-empty', () => {
    expect(resolveNotifyRecipients(['a@b.com', 'c@d.com'], 'owner@x.com'))
      .toEqual(['a@b.com', 'c@d.com']);
  });

  test('falls back to owner email when list empty', () => {
    expect(resolveNotifyRecipients([], 'owner@x.com')).toEqual(['owner@x.com']);
  });

  test('returns empty when list empty and no owner email', () => {
    expect(resolveNotifyRecipients([], '')).toEqual([]);
    expect(resolveNotifyRecipients([], null)).toEqual([]);
    expect(resolveNotifyRecipients([], undefined)).toEqual([]);
  });
});
