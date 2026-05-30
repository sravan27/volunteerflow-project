'use strict';
const { resolveQrStyle, DEFAULT_STYLE, sanitizeShape } = require('../lib/resolveQrStyle');

describe('resolveQrStyle', () => {
  test('returns defaults when no template and no overrides', () => {
    const result = resolveQrStyle({}, null);
    expect(result.dotShape).toBe('square');
    expect(result.fgColor).toBe('#000000');
    expect(result.frame).toBe(false);
  });

  test('template overrides defaults', () => {
    const tpl = { dot_shape: 'paw', fg_color: '#ff0000', frame: true, frame_color: '#00ff00', caption: 'Scan me' };
    const result = resolveQrStyle({}, tpl);
    expect(result.dotShape).toBe('paw');
    expect(result.fgColor).toBe('#ff0000');
    expect(result.frame).toBe(true);
    expect(result.caption).toBe('Scan me');
  });

  test('per-QR override beats template', () => {
    const tpl = { dot_shape: 'paw', fg_color: '#ff0000' };
    const qr = { dot_shape: 'square', fg_color: '#0000ff' };
    const result = resolveQrStyle(qr, tpl);
    expect(result.dotShape).toBe('square');
    expect(result.fgColor).toBe('#0000ff');
  });

  test('null override field falls through to template', () => {
    const tpl = { dot_shape: 'paw', fg_color: '#ff0000' };
    const qr = { dot_shape: null, fg_color: '#0000ff' };
    const result = resolveQrStyle(qr, tpl);
    expect(result.dotShape).toBe('paw');
    expect(result.fgColor).toBe('#0000ff');
  });

  test('legacy style column maps to dotShape when dot_shape is null', () => {
    const qr = { style: 'dots', dot_shape: null };
    const result = resolveQrStyle(qr, null);
    expect(result.dotShape).toBe('dots');
  });

  test('logo_src=org resolves to org logo URL', () => {
    const tpl = { logo_src: 'org' };
    const result = resolveQrStyle({}, tpl, { orgLogoUrl: 'https://cdn/logo.png' });
    expect(result.logoSrc).toBe('https://cdn/logo.png');
  });

  test('logo_src=none yields empty logo regardless of org logo', () => {
    const tpl = { logo_src: 'none' };
    const result = resolveQrStyle({}, tpl, { orgLogoUrl: 'https://cdn/logo.png' });
    expect(result.logoSrc).toBe('');
  });

  test('per-QR frame=false overrides template frame=true', () => {
    const tpl = { frame: true, frame_color: '#ff0000' };
    const qr  = { frame: false };
    const result = resolveQrStyle(qr, tpl);
    expect(result.frame).toBe(false);
  });

  test('logo_src=custom uses logo_url and ignores org logo', () => {
    const tpl = { logo_src: 'custom', logo_url: 'https://cdn/custom.png' };
    const result = resolveQrStyle({}, tpl, { orgLogoUrl: 'https://cdn/org.png' });
    expect(result.logoSrc).toBe('https://cdn/custom.png');
  });

  test('returns silhouette=none by default', () => {
    const result = resolveQrStyle({}, null);
    expect(result.silhouette).toBe('none');
  });

  test('template silhouette overrides default', () => {
    const tpl = { silhouette: 'paw' };
    const result = resolveQrStyle({}, tpl);
    expect(result.silhouette).toBe('paw');
  });

  test('per-QR silhouette beats template silhouette', () => {
    const tpl = { silhouette: 'paw' };
    const qr  = { silhouette: 'heart' };
    const result = resolveQrStyle(qr, tpl);
    expect(result.silhouette).toBe('heart');
  });
});

describe('sanitizeShape', () => {
  test('returns a valid dot shape unchanged', () => {
    expect(sanitizeShape('rounded', 'dot')).toBe('rounded');
    expect(sanitizeShape('classy', 'dot')).toBe('classy');
  });
  test('returns a valid corner shape unchanged', () => {
    expect(sanitizeShape('leaf', 'corner')).toBe('leaf');
  });
  test('returns null for an invalid shape', () => {
    expect(sanitizeShape('paw', 'dot')).toBeNull();
    expect(sanitizeShape('classy', 'corner')).toBeNull();
    expect(sanitizeShape('', 'dot')).toBeNull();
    expect(sanitizeShape(undefined, 'corner')).toBeNull();
  });
});
