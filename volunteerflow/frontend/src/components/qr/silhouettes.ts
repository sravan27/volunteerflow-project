import type { Silhouette } from '@/lib/qrManager';

/**
 * Silhouette registry. Each entry defines:
 *
 *  - `mask`: the QR-bounding shape. The QR matrix is rendered inside the
 *    silhouette area (size×size) and clipped to this path. All paths use
 *    normalized 0..1 coords; the renderer scales them at draw time.
 *
 *  - `decoration` (optional): solid-fill shapes drawn on top of the masked
 *    QR — used for purely-cosmetic flourishes that should NOT contain QR
 *    modules (e.g. paw toes that float above the pad).
 *
 *  - `qrBounds` (optional): sub-rectangle of the silhouette bbox the QR
 *    should be rendered into. Defaults to the full bbox `{0,0,1,1}`.
 *    Used when the mask is smaller than the silhouette bbox (e.g. the
 *    paw pad sits in the bottom 65%, with toes occupying the top 35%).
 *    The QR is square — it fits the smaller of `w`/`h` and is centered
 *    inside `qrBounds`.
 *
 * Geometry constraint: the QR's three finder patterns (top-left, top-right,
 * bottom-left of the QR matrix) MUST land inside the `mask`, or the code
 * becomes unscannable. With `qrBounds`, the QR is positioned inside that
 * sub-rectangle, so the mask only needs to cover that sub-rectangle.
 */
export interface SilhouetteDef {
  mask: string;
  decoration?: string;
  qrBounds?: { x: number; y: number; w: number; h: number };
}

// Build a circular toe path in 0..1 coords (used by paw decoration)
function toe(cx: number, cy: number, r: number): string {
  return `M ${cx} ${cy} m ${-r} 0 a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0 Z`;
}

export const SILHOUETTES: Record<Exclude<Silhouette, 'none'>, SilhouetteDef> = {
  // Paw print: a rounded "pillow" pad in the bottom 66% (which holds the
  // QR), with four solid toes floating above as decoration. The QR is
  // constrained to fit entirely inside the pad via `qrBounds`.
  paw: {
    // Pad — wide rounded pillow. Top edge has a gentle peak in the middle.
    mask:
      'M 0.05 0.32 ' +
      'C 0.20 0.30, 0.35 0.28, 0.50 0.28 ' +
      'C 0.65 0.28, 0.80 0.30, 0.95 0.32 ' +
      'C 1.00 0.34, 1.00 0.42, 1.00 0.50 ' +
      'L 1.00 0.85 ' +
      'C 1.00 0.93, 0.95 1.00, 0.85 1.00 ' +
      'L 0.15 1.00 ' +
      'C 0.05 1.00, 0.00 0.93, 0.00 0.85 ' +
      'L 0.00 0.50 ' +
      'C 0.00 0.42, 0.00 0.34, 0.05 0.32 Z',
    // Four toes arranged in an arc above the pad. Outer toes sit lower and
    // angle outward; inner toes sit higher and closer to center.
    decoration: [
      toe(0.13, 0.18, 0.115), // outer-left
      toe(0.36, 0.09, 0.125), // inner-left
      toe(0.64, 0.09, 0.125), // inner-right
      toe(0.87, 0.18, 0.115), // outer-right
    ].join(' '),
    // QR fills the pad, with a small inset on all sides
    qrBounds: { x: 0.04, y: 0.36, w: 0.92, h: 0.60 },
  },

  // Heart: bilateral symmetric, with the pointed bottom centered.
  // Two top humps cover TL + TR finder patterns; bottom point clears BL finder
  // by widening the heart's bottom half.
  heart: {
    mask:
      'M 0.50 1.00 ' +
      'L 0.00 0.45 ' +
      'C 0.00 0.18, 0.13 0.00, 0.30 0.00 ' +
      'C 0.40 0.00, 0.46 0.06, 0.50 0.18 ' +
      'C 0.54 0.06, 0.60 0.00, 0.70 0.00 ' +
      'C 0.87 0.00, 1.00 0.18, 1.00 0.45 ' +
      'L 0.50 1.00 Z',
  },

  // Leaf: pointed oval tilted vertically, fat enough to keep finders inside
  leaf: {
    mask:
      'M 0.50 0.00 ' +
      'C 0.85 0.15, 1.00 0.40, 1.00 0.65 ' +
      'C 1.00 0.85, 0.85 1.00, 0.50 1.00 ' +
      'C 0.15 1.00, 0.00 0.85, 0.00 0.65 ' +
      'C 0.00 0.40, 0.15 0.15, 0.50 0.00 Z',
  },

  // Star: 5-point with concavities tuned so finder corners stay inside
  // (slightly chunky points instead of sharp ones).
  star: {
    mask:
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
  },

  // Shield: rounded-top, pointed-bottom — finder corners covered by
  // the top edge being mostly flat.
  shield: {
    mask:
      'M 0.10 0.00 ' +
      'L 0.90 0.00 ' +
      'C 0.95 0.00, 1.00 0.05, 1.00 0.15 ' +
      'L 1.00 0.55 ' +
      'C 1.00 0.80, 0.75 0.95, 0.50 1.00 ' +
      'C 0.25 0.95, 0.00 0.80, 0.00 0.55 ' +
      'L 0.00 0.15 ' +
      'C 0.00 0.05, 0.05 0.00, 0.10 0.00 Z',
  },
};

export const SILHOUETTE_LABELS: Record<Silhouette, string> = {
  none:   'None (rectangle)',
  paw:    'Paw print',
  heart:  'Heart',
  leaf:   'Leaf',
  star:   'Star',
  shield: 'Shield',
};
