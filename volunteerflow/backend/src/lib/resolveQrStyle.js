'use strict';

const DEFAULT_STYLE = Object.freeze({
  dotShape: 'rounded',
  cornerShape: 'rounded',
  fgColor: '#1e3a5f',
  bgColor: '#ffffff',
  logoSrc: '',
  logoSize: 0.22,
  frame: false,
  frameColor: '#1e3a5f',
  caption: '',
  silhouette: 'none',
});

function pick(...vals) {
  for (const v of vals) {
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return undefined;
}

/**
 * Merge defaults → template → per-QR override.
 * @param {object} qr   Row from qr_codes (snake_case fields). May be {} for preview.
 * @param {object|null} template Row from qr_brand_templates (snake_case). null = no template.
 * @param {object} ctx  { orgLogoUrl?: string }
 * @returns {object} Resolved style in camelCase.
 */
function resolveQrStyle(qr = {}, template = null, ctx = {}) {
  const t = template || {};
  const orgLogo = ctx.orgLogoUrl || '';

  const dotShape    = pick(qr.dot_shape,    t.dot_shape,    qr.style,         DEFAULT_STYLE.dotShape);
  const cornerShape = pick(qr.corner_shape, t.corner_shape, DEFAULT_STYLE.cornerShape);
  const fgColor     = pick(qr.fg_color,     t.fg_color,     DEFAULT_STYLE.fgColor);
  const bgColor     = pick(qr.bg_color,     t.bg_color,     DEFAULT_STYLE.bgColor);

  const logoSrcChoice = pick(qr.logo_src, t.logo_src, 'org');
  const customLogoUrl = pick(qr.logo_url, t.logo_url, '');
  let logoSrc = '';
  if (logoSrcChoice === 'org')    logoSrc = orgLogo;
  if (logoSrcChoice === 'custom') logoSrc = customLogoUrl;
  // 'none' → '' (already)

  const logoSize = pick(qr.logo_size, t.logo_size, DEFAULT_STYLE.logoSize);

  // `frame` is a boolean and `false` is meaningful (= "explicitly off").
  // `pick()` treats falsy values as missing, so resolve booleans manually.
  const framePresent = qr.frame !== null && qr.frame !== undefined ? qr.frame
                     : (t.frame !== null && t.frame !== undefined ? t.frame
                     : DEFAULT_STYLE.frame);
  const frameColor = pick(qr.frame_color, t.frame_color, DEFAULT_STYLE.frameColor);
  const caption    = pick(qr.caption,     t.caption,     DEFAULT_STYLE.caption);
  const silhouette = pick(qr.silhouette,  t.silhouette,  DEFAULT_STYLE.silhouette);

  return {
    dotShape, cornerShape,
    fgColor, bgColor,
    logoSrc, logoSize,
    frame: !!framePresent,
    frameColor,
    caption: caption || '',
    silhouette,
  };
}

module.exports = { resolveQrStyle, DEFAULT_STYLE };
