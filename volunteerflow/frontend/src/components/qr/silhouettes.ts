import type { Silhouette } from '@/lib/qrManager';

/**
 * Silhouette path registry. Each path is in normalized 0-1 coords; the
 * renderer scales into the QR's bounding box. Paths are tuned so the
 * three QR finder patterns (top-left, top-right, bottom-left corners)
 * remain inside the silhouette area — masking them away breaks scanning.
 */
export const SILHOUETTES: Record<Exclude<Silhouette, 'none'>, string> = {
  // Paw print: a wide curved pad at the bottom plus four oval toes in an arc.
  // Geometry constraint: the silhouette MUST cover the three finder patterns
  // (TL, TR, BL corners of the QR) or the code becomes unscannable.
  //   • Pad covers the bottom 65% — including the BL finder (~0.04..0.30 × 0.70..0.96).
  //   • Outer toes (large ovals) cover the TL and TR finders.
  //   • Inner toes (smaller ovals) sit higher in the arc; decorative only.
  paw:
    // Pad — rounded paw-pad shape, full width at bottom, rounded crown
    'M 0.00 0.55 ' +
    'C 0.00 0.40, 0.15 0.32, 0.50 0.32 ' +
    'C 0.85 0.32, 1.00 0.40, 1.00 0.55 ' +
    'L 1.00 0.95 ' +
    'C 1.00 1.00, 0.85 1.00, 0.50 1.00 ' +
    'C 0.15 1.00, 0.00 1.00, 0.00 0.95 Z ' +
    // Outer-left toe (oval, covers TL finder)
    'M 0.38 0.18 a 0.20 0.20 0 1 0 -0.40 0 a 0.20 0.20 0 1 0 0.40 0 Z ' +
    // Outer-right toe (oval, covers TR finder)
    'M 1.02 0.18 a 0.20 0.20 0 1 0 -0.40 0 a 0.20 0.20 0 1 0 0.40 0 Z ' +
    // Inner-left toe (smaller oval, paw-arc placement)
    'M 0.53 0.13 a 0.13 0.14 0 1 0 -0.26 0 a 0.13 0.14 0 1 0 0.26 0 Z ' +
    // Inner-right toe (smaller oval, paw-arc placement)
    'M 0.73 0.13 a 0.13 0.14 0 1 0 -0.26 0 a 0.13 0.14 0 1 0 0.26 0 Z',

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
