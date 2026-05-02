import type { ResolvedQrStyle, DotShape } from '@/lib/qrManager';

const NOISY_SHAPES: DotShape[] = ['paw', 'heart', 'leaf'];

/**
 * Returns 'risky' when the combination of shape + logo is likely to
 * impair scanning. Used to surface a warning, not block save.
 */
export function scannabilityHint(style: ResolvedQrStyle): 'good' | 'risky' {
  const noisyShape = NOISY_SHAPES.includes(style.dotShape);
  const hasLogo = !!style.logoSrc;
  if (noisyShape && hasLogo && style.logoSize > 0.22) return 'risky';
  return 'good';
}
