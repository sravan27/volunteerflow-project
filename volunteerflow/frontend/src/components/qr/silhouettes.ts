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

// Build an elliptical toe path in 0..1 coords (used by paw decoration)
function toe(cx: number, cy: number, rx: number, ry: number): string {
  return `M ${cx} ${cy} m ${-rx} 0 a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0 Z`;
}

export const SILHOUETTES: Record<Exclude<Silhouette, 'none'>, SilhouetteDef> = {
  // Paw print: a rounded teardrop "pad" plus four egg-shaped toes — all
  // five regions are part of the SAME mask, so the filler dots from
  // BrandedQrCode flow into the toes too (giving every toe its own
  // pseudo-QR pattern). The mask outline traces all 5 boundaries.
  // Geometry constraint: every toe must fit inside the 0..1 bbox or it
  // gets clipped by the SVG viewBox — keep `cy - ry >= 0`.
  paw: {
    mask: [
      // Pad — inverted-teardrop / oval with a flat bottom:
      //   • Pointed (rounded) peak at the top center (0.50, 0.40)
      //   • Sides bulge outward smoothly, reaching full width at y=0.75
      //   • Sides curve back inward to rounded BL/BR corners at y=1.00
      //   • Flat bottom edge from x=0.20 to x=0.80
      // The first control point on each top curve sits at the peak's y so
      // the curve leaves the apex nearly horizontal — gives a smooth peak
      // rather than a sharp angle. The shoulder reaches max width at
      // y=0.75 and then the BR/BL cubics pull the silhouette inward
      // toward the flat bottom, mimicking a real paw pad's barrel shape.
      'M 0.50 0.40 ' +
        'C 0.70 0.40, 1.00 0.55, 1.00 0.75 ' +
        'C 1.00 0.90, 0.92 1.00, 0.80 1.00 ' +
        'L 0.20 1.00 ' +
        'C 0.08 1.00, 0.00 0.90, 0.00 0.75 ' +
        'C 0.00 0.55, 0.30 0.40, 0.50 0.40 Z',
      // Four toes — tall egg shapes (ry > rx). Inner pair higher and
      // slightly wider; outer pair lower and slightly taller (mimicking
      // a real paw arch).
      toe(0.10, 0.34, 0.105, 0.165), // outer-left
      toe(0.32, 0.18, 0.120, 0.155), // inner-left
      toe(0.68, 0.18, 0.120, 0.155), // inner-right
      toe(0.90, 0.34, 0.105, 0.165), // outer-right
    ].join(' '),
    // QR fits inside the pad's wide lower section. Filler dots from
    // BrandedQrCode fill the rest of the silhouette (rounded pad edges +
    // the toes), mimicking continuous QR pattern across all 5 regions.
    qrBounds: { x: 0.04, y: 0.50, w: 0.92, h: 0.48 },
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
