import type { BrandTemplate, ResolvedQrStyle, DotShape, CornerShape } from '@/lib/qrManager';

export const CLIENT_DEFAULT_STYLE: ResolvedQrStyle = Object.freeze({
  dotShape: 'square',
  cornerShape: 'square',
  fgColor: '#000000',
  bgColor: '#ffffff',
  logoSrc: '',
  logoSize: 0.15,
  frame: false,
  frameColor: '#000000',
  caption: '',
  silhouette: 'none',
  silhouetteEmptyExtras: false,
}) as ResolvedQrStyle;

/**
 * Client-side preview-style resolver. Mirrors the server-side resolver in
 * `backend/src/lib/resolveQrStyle.js` but operates on the camelCase
 * Partial<BrandTemplate> shape used by the BrandingControls form.
 *
 * Used for live previews only — the server-resolved `qr.resolvedStyle`
 * is the source of truth for rendering saved QR codes.
 */
export function resolveQrStyleClient(
  draft: Partial<BrandTemplate>,
  orgLogoUrl = '',
): ResolvedQrStyle {
  const logoSrc =
    draft.logoSrc === 'custom' ? (draft.logoUrl || '')
    : draft.logoSrc === 'none' ? ''
    : orgLogoUrl;

  return {
    dotShape:    (draft.dotShape    || CLIENT_DEFAULT_STYLE.dotShape)    as DotShape,
    cornerShape: (draft.cornerShape || CLIENT_DEFAULT_STYLE.cornerShape) as CornerShape,
    fgColor:     draft.fgColor      || CLIENT_DEFAULT_STYLE.fgColor,
    bgColor:     draft.bgColor      || CLIENT_DEFAULT_STYLE.bgColor,
    logoSrc,
    logoSize:    draft.logoSize    ?? CLIENT_DEFAULT_STYLE.logoSize,
    frame:       draft.frame       ?? CLIENT_DEFAULT_STYLE.frame,
    frameColor:  draft.frameColor   || CLIENT_DEFAULT_STYLE.frameColor,
    caption:     draft.caption      || CLIENT_DEFAULT_STYLE.caption,
    silhouette:  draft.silhouette   || CLIENT_DEFAULT_STYLE.silhouette,
    silhouetteEmptyExtras: draft.silhouetteEmptyExtras ?? CLIENT_DEFAULT_STYLE.silhouetteEmptyExtras,
  };
}
