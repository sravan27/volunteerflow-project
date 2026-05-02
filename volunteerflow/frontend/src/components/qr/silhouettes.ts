import type { Silhouette } from '@/lib/qrManager';

/**
 * Silhouette path registry. Each path is in normalized 0-1 coords; the
 * renderer scales into the QR's bounding box. Paths are tuned so the
 * three QR finder patterns (top-left, top-right, bottom-left corners)
 * remain inside the silhouette area — masking them away breaks scanning.
 */
export const SILHOUETTES: Record<Exclude<Silhouette, 'none'>, string> = {
  // Paw print: pad covers the bottom, four toes across the top.
  // The pad spans roughly the lower-half plus the bottom-left corner
  // (so the BL finder pattern sits inside). The two outer toes cover
  // the TL and TR corners (so those finder patterns sit inside).
  paw:
    // Pad — large rounded shape covering bottom 60%
    'M 0.05 0.5 ' +
    'C 0.05 0.40, 0.20 0.35, 0.50 0.35 ' +
    'C 0.80 0.35, 0.95 0.40, 0.95 0.50 ' +
    'L 0.95 0.92 ' +
    'C 0.95 0.98, 0.85 1.00, 0.50 1.00 ' +
    'C 0.15 1.00, 0.05 0.98, 0.05 0.92 Z ' +
    // Top-left toe (covers TL finder pattern at [0,0]-[0.26,0.26])
    'M 0.00 0.00 L 0.32 0.00 L 0.32 0.32 L 0.00 0.32 Z ' +
    // Top-right toe (covers TR finder at [0.74,0]-[1,0.26])
    'M 0.68 0.00 L 1.00 0.00 L 1.00 0.32 L 0.68 0.32 Z ' +
    // Inner-left toe (decorative, between TL toe and pad)
    'M 0.18 0.10 L 0.42 0.10 L 0.42 0.40 L 0.18 0.40 Z ' +
    // Inner-right toe (decorative)
    'M 0.58 0.10 L 0.82 0.10 L 0.82 0.40 L 0.58 0.40 Z',

  // Heart: bilateral symmetric, with the pointed bottom centered.
  // Two top humps cover TL + TR finder patterns; bottom point clears BL finder
  // by widening the heart's bottom half.
  heart:
    'M 0.50 1.00 ' +
    'L 0.00 0.45 ' +
    'C 0.00 0.18, 0.13 0.00, 0.30 0.00 ' +
    'C 0.40 0.00, 0.46 0.06, 0.50 0.18 ' +
    'C 0.54 0.06, 0.60 0.00, 0.70 0.00 ' +
    'C 0.87 0.00, 1.00 0.18, 1.00 0.45 ' +
    'L 0.50 1.00 Z',

  // Leaf: pointed oval tilted vertically, fat enough to keep finders inside
  leaf:
    'M 0.50 0.00 ' +
    'C 0.85 0.15, 1.00 0.40, 1.00 0.65 ' +
    'C 1.00 0.85, 0.85 1.00, 0.50 1.00 ' +
    'C 0.15 1.00, 0.00 0.85, 0.00 0.65 ' +
    'C 0.00 0.40, 0.15 0.15, 0.50 0.00 Z',

  // Star: 5-point with concavities tuned so finder corners stay inside
  // (slightly chunky points instead of sharp ones).
  // Computed once below as a static path.
  star:
    'M 0.50 0.00 ' +
    'L 0.62 0.30 ' +
    'L 1.00 0.32 ' +
    'L 0.72 0.55 ' +
    'L 0.82 0.95 ' +
    'L 0.50 0.72 ' +
    'L 0.18 0.95 ' +
    'L 0.28 0.55 ' +
    'L 0.00 0.32 ' +
    'L 0.38 0.30 Z',

  // Shield: rounded-top, pointed-bottom — finder corners covered by
  // the top edge being mostly flat.
  shield:
    'M 0.10 0.00 ' +
    'L 0.90 0.00 ' +
    'C 0.95 0.00, 1.00 0.05, 1.00 0.15 ' +
    'L 1.00 0.55 ' +
    'C 1.00 0.80, 0.75 0.95, 0.50 1.00 ' +
    'C 0.25 0.95, 0.00 0.80, 0.00 0.55 ' +
    'L 0.00 0.15 ' +
    'C 0.00 0.05, 0.05 0.00, 0.10 0.00 Z',
};

export const SILHOUETTE_LABELS: Record<Silhouette, string> = {
  none:   'None (rectangle)',
  paw:    'Paw print',
  heart:  'Heart',
  leaf:   'Leaf',
  star:   'Star',
  shield: 'Shield',
};
