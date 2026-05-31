'use strict';
const { normalizeRedirectTarget } = require('../routes/qr');

describe('normalizeRedirectTarget', () => {
  test('keeps absolute http/https URLs unchanged', () => {
    expect(normalizeRedirectTarget('https://x.com')).toBe('https://x.com');
    expect(normalizeRedirectTarget('http://x.com/p?q=1')).toBe('http://x.com/p?q=1');
    expect(normalizeRedirectTarget('HTTPS://X.com')).toBe('HTTPS://X.com');
  });

  test('prepends https:// to schemeless destinations', () => {
    expect(normalizeRedirectTarget('mysite.com')).toBe('https://mysite.com');
    expect(normalizeRedirectTarget('www.x.com/path?q=1')).toBe('https://www.x.com/path?q=1');
    expect(normalizeRedirectTarget('example.com:8080/p')).toBe('https://example.com:8080/p');
  });

  test('trims surrounding whitespace before normalizing', () => {
    expect(normalizeRedirectTarget('  mysite.com  ')).toBe('https://mysite.com');
  });

  test('upgrades protocol-relative URLs to https', () => {
    expect(normalizeRedirectTarget('//cdn.x.com/a')).toBe('https://cdn.x.com/a');
  });

  test('keeps safe non-web schemes (mailto/tel/sms)', () => {
    expect(normalizeRedirectTarget('mailto:a@b.com')).toBe('mailto:a@b.com');
    expect(normalizeRedirectTarget('tel:+15551234567')).toBe('tel:+15551234567');
    expect(normalizeRedirectTarget('sms:+15551234567')).toBe('sms:+15551234567');
  });

  test('rejects dangerous schemes', () => {
    expect(normalizeRedirectTarget('javascript:alert(1)')).toBeNull();
    expect(normalizeRedirectTarget('data:text/html,<script>')).toBeNull();
    expect(normalizeRedirectTarget('vbscript:msgbox')).toBeNull();
    expect(normalizeRedirectTarget('file:///etc/passwd')).toBeNull();
  });

  test('rejects empty / non-string input', () => {
    expect(normalizeRedirectTarget('')).toBeNull();
    expect(normalizeRedirectTarget('   ')).toBeNull();
    expect(normalizeRedirectTarget(null)).toBeNull();
    expect(normalizeRedirectTarget(undefined)).toBeNull();
  });
});
