import type { ResolvedQrStyle } from '@/lib/qrManager';

/**
 * Returns 'risky' when masking + logo overlay are likely to push the QR
 * past its error-correction budget. The renderer forces EC level 'H'
 * whenever a silhouette is set, but that's only ~30% recovery.
 */
export function scannabilityHint(style: ResolvedQrStyle): 'good' | 'risky' {
  const hasSilhouette = style.silhouette !== 'none';
  const hasLogo = !!style.logoSrc;

  // Logo too big regardless of silhouette
  if (hasLogo && style.logoSize > 0.25) return 'risky';

  // Silhouette + non-trivial logo eats too much area together
  if (hasSilhouette && hasLogo && style.logoSize > 0.20) return 'risky';

  return 'good';
}
